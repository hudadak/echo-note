import os, tempfile, unittest, asyncio
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
from .main import app
from .analysis import apply, refresh, analyze
from .schema import Meeting, Op, Agenda, Transcript, Result


class Core(unittest.TestCase):
    def setUp(self):
        self.m = Meeting(
            mode="assistant",
            title="검토",
            participants=["민지"],
            agendas=[Agenda(id="a", title="기술")],
        )
        self.quotes = {
            "s1": "React가 어떨까요?",
            "s2": "React로 결정합니다.",
            "s3": "Vue로 변경하기로 확정합니다.",
            "s4": "민지가 오늘 5시까지 자료를 만들자.",
        }

    def op(self, kind, s, target=None, **fields):
        apply(
            self.m,
            Op(kind=kind, target_id=target, changes=fields, evidence_ids=[s]),
            self.quotes,
        )

    def test_mixed_fields(self):
        self.op(
            "action", "s4", task="자료", topic="업무", value="자료", assignee="민지"
        )
        self.assertEqual(self.m.action_items[0].assignee, "민지")
        self.assertNotIn("topic", self.m.action_items[0].model_dump())
        with self.assertRaises(ValueError):
            self.op("action", "s4", task="자료", unknown_field="x")

    def test_task(self):
        self.op("action", "s1", task="자료", assignee="영수", deadline_raw="토요일")
        a = self.m.action_items[0]
        self.assertIsNone(a.assignee)
        self.assertIsNone(a.deadline_raw)
        refresh(self.m)
        self.assertEqual(len(self.m.suggestions), 3)
        self.op("action", "s4", a.id, assignee="민지", deadline_raw="오늘 5시까지")
        self.op("action", "s4", task="자료")
        (a,) = self.m.action_items
        self.assertEqual(
            (a.assignee, a.deadline_raw, a.deadline), ("민지", "오늘 5시까지", None)
        )
        self.assertEqual(a.evidence_ids, ["s1", "s4"])

    def test_decision(self):
        for s, v in [("s1", "React"), ("s2", "React"), ("s3", "Vue")]:
            self.op("decision", s, topic="기술", value=v, status="confirmed")
            if s == "s1":
                self.assertEqual(self.m.decisions[0].status, "proposed")
        self.assertEqual(
            [x.status for x in self.m.decisions], ["superseded", "confirmed"]
        )
        self.quotes["s5"] = "React로 다시 확정합니다."
        self.op("decision", "s5", topic="기술", value="React", status="confirmed")
        refresh(self.m)
        self.assertIn("결정 충돌 · 기술", self.m.suggestions)

    def test_agenda(self):
        self.op("agenda", "s1", "a", status="RESOLVED")
        self.assertEqual(self.m.agendas[0].status, "IN_PROGRESS")
        self.op("agenda", "s2", "a", status="RESOLVED")
        self.assertEqual(self.m.agendas[0].status, "RESOLVED")
        with self.assertRaises(ValueError):
            self.op("summary", "missing", text="내용")
        with self.assertRaises(ValueError):
            Result.model_validate_json('{"operations":[{"kind":"other"}]}')

    def test_retry(self):
        import httpx

        self.m.transcripts = [
            Transcript(id="s1", start_ms=1, end_ms=100, text=self.quotes["s1"])
        ]

        def reply(content):
            return httpx.Response(
                200,
                request=httpx.Request("POST", "http://127.0.0.1"),
                json={"message": {"content": content}},
            )

        with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock:
            mock.side_effect = [
                reply("bad"),
                reply(
                    '{"summary":{"text":"기술 제안","evidence_ids":["s1"]},"operations":[]}'
                ),
            ]
            self.assertTrue(asyncio.run(analyze(self.m, True)).final)
            self.assertEqual(mock.await_count, 2)

    def test_summary_repair(self):
        import httpx

        self.m.transcripts = [
            Transcript(id="s4", start_ms=0, end_ms=10, text=self.quotes["s4"])
        ]

        def reply(content):
            return httpx.Response(
                200,
                request=httpx.Request("POST", "http://127.0.0.1"),
                json={"message": {"content": content}},
            )

        action = '{"operations":[{"kind":"action","changes":{"task":"자료","assignee":"민지"},"evidence_ids":["s4"]}]}'
        with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock:
            mock.side_effect = [
                reply(action),
                reply('{"text":"자료 제작 논의","evidence_ids":["s4"]}'),
            ]
            result = asyncio.run(analyze(self.m, True))
            self.assertIn(
                "summary", mock.await_args_list[0].kwargs["json"]["format"]["required"]
            )
            self.assertNotIn(
                "operations",
                mock.await_args_list[1].kwargs["json"]["format"]["properties"],
            )
            self.assertEqual(result.summary[0].evidence_ids, ["s4"])
            self.assertEqual(result.action_items[0].assignee, "민지")
            self.assertEqual(self.m.action_items, [])
            self.assertTrue(result.final)
            self.assertEqual(result.cursor, 1)
            defs = mock.await_args_list[0].kwargs["json"]["format"]["$defs"]
            decision = defs["DecisionUpdate"]["properties"]
            self.assertEqual(decision["target_id"]["enum"], [None])
            self.assertEqual(decision["evidence_ids"]["items"]["enum"], ["s4"])
            self.assertEqual(defs["AgendaUpdate"]["properties"]["target_id"]["enum"], ["a"])

    def test_reject_unsupported_summary(self):
        import httpx

        self.m.transcripts = [
            Transcript(id="s4", start_ms=0, end_ms=10, text=self.quotes["s4"])
        ]

        def reply(content):
            return httpx.Response(
                200,
                request=httpx.Request("POST", "http://127.0.0.1"),
                json={"message": {"content": content}},
            )

        with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock:
            mock.side_effect = [
                reply(
                    '{"summary":{"text":"  ","evidence_ids":["s4"]},"operations":[]}'
                ),
                reply('{"text":"내용","evidence_ids":["s4","missing"]}'),
            ]
            with self.assertRaises(ValueError):
                asyncio.run(analyze(self.m, False))
            self.assertEqual(self.m.cursor, 0)
            self.assertEqual(self.m.summary, [])
            self.assertFalse(self.m.final)
            self.assertEqual(mock.await_count, 2)

    def test_api(self):
        with (
            tempfile.TemporaryDirectory() as d,
            patch.dict(os.environ, MEETING_DB=d + "/test.sqlite"),
            TestClient(app) as c,
        ):
            path = "/api/meetings"
            self.assertEqual(
                c.post(path, json={"title": "검토", "consent": False}).status_code, 422
            )
            self.assertEqual(
                c.get(path, headers={"origin": "https://external.invalid"}).status_code,
                403,
            )
            m = c.post(
                path, json={"title": "검토", "consent": True, "agendas": ["기술"]}
            ).json()
            url = path + "/" + m["id"]
            with c.websocket_connect("/ws/meetings/" + m["id"]) as ws:
                self.assertEqual(ws.receive_json()["meeting"]["mode"], "assistant")
                c.patch(url + "/mode", json={"mode": "facilitator"})
                self.assertEqual(ws.receive_json()["meeting"]["mode"], "facilitator")
                self.assertIn("기술", c.get(url + "/guide").json()["text"])
                self.assertEqual(
                    c.patch(
                        url + "/agendas/agenda_001", json={"evidence_ids": ["bad"]}
                    ).status_code,
                    422,
                )
                self.assertTrue(
                    c.patch(
                        url + "/agendas/agenda_001", json={"status": "RESOLVED"}
                    ).json()["agendas"][0]["locked"]
                )
            self.assertEqual(c.post(url + "/stop").json()["status"], "completed")
            self.assertIn("RESOLVED", c.get(url + "/export?format=md").text)
            self.assertEqual(c.get(url + "/export").json()["id"], m["id"])


class AudioContract(unittest.TestCase):
    def test_silence(self):
        from .audio import Splitter

        v = Splitter(320)
        for _ in range(50):
            self.assertIsNone(v.feed(bytes(1024)))
        self.assertIsNone(v.flush())
        self.assertEqual(v.ms, 1920)
        with self.assertRaises(ValueError):
            v.feed(bytes(100))

    def test_normalize(self):
        from .analysis import normalize

        self.assertEqual(normalize("2026-12-30 17:00까지"), "2026-12-30T17:00:00")
        self.assertIsNone(normalize("오후 5시까지"))
        self.assertIsNone(normalize("2026-02-30 17:00"))


class QueueTest(unittest.IsolatedAsyncioTestCase):
    async def test_new_speech_while_analyzing(self):
        from . import main, store

        started = asyncio.Event()
        resume = asyncio.Event()
        batches = []

        async def observe(m, final):
            batches.append(([t.id for t in m.transcripts[m.cursor :]], final))
            if len(batches) == 1:
                started.set()
                await resume.wait()
            copy = m.model_copy(deep=True)
            copy.cursor = len(copy.transcripts)
            copy.final = final
            return copy

        with (
            tempfile.TemporaryDirectory() as d,
            patch.dict(os.environ, MEETING_DB=d + "/test.sqlite"),
            patch.object(main, "analyze", side_effect=observe),
        ):
            m = Meeting(mode="assistant", title="큐 검사", agendas=[], participants=[])
            store.save(m)
            await main.append(m.id, "일", 0, 100)
            await asyncio.wait_for(started.wait(), 3)
            await main.append(m.id, "이", 100, 200)
            await main.append(m.id, "삼", 200, 300)
            resume.set()
            await asyncio.wait_for(main.jobs[m.id], 3)
            self.assertEqual(
                batches,
                [(["segment_001"], False), (["segment_002", "segment_003"], False)],
            )
            self.assertEqual(store.read(m.id).cursor, 3)
            await main.stop(m.id)
            await asyncio.wait_for(main.jobs[m.id], 3)
            self.assertTrue(store.read(m.id).final)
