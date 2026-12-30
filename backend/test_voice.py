import os
import tempfile
import unittest
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
from .main import app
from . import audio, store


class Voice(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.dict(os.environ, MEETING_DB=temp.name + "/test.sqlite"))
        self.enterContext(patch("backend.main.launch"))
        self.c = self.enterContext(TestClient(app))
        self.id = self.c.post(
            "/api/meetings", json=dict(title="개발", consent=True, mode="facilitator")
        ).json()["id"]
        self.p = "/api/meetings/" + self.id

    def test_guide(self):
        payload = {"text": self.c.get(self.p + "/guide").json()["text"].strip()}
        self.assertEqual(self.c.post(self.p + "/tts", json=payload).status_code, 409)
        with patch("backend.voice.process", new=AsyncMock(return_value=b"RIFF")):
            self.assertEqual(
                self.c.post(self.p + "/tts?approved=true", json=payload).content,
                b"RIFF",
            )
            self.c.patch(self.p + "/mode", json={"mode": "silent"})
            self.assertEqual(
                self.c.post(self.p + "/tts?approved=true", json=payload).status_code,
                409,
            )

    def test_stream(self):
        with (
            patch.object(audio, "threshold", -1),
            patch.object(audio, "load"),
            patch.object(audio, "model", object()),
            patch.object(audio, "recognize", return_value="확정"),
            self.c.websocket_connect("/ws/meetings/" + self.id) as ws,
        ):
            ws.receive_json()
            for action in ("pause", "stop"):
                self.assertEqual(self.c.post(self.p + "/start").status_code, 200)
                ws.send_json({"type": "resume"})
                for _ in range(10):
                    ws.send_bytes(bytes(1024))
                ws.send_json({"type": action})
                while True:
                    snapshot = ws.receive_json().get("meeting", {})
                    if snapshot.get("status") in ("paused", "completed"):
                        break
            self.assertEqual(snapshot["audio_ms"], 640)
            self.assertEqual([t["start_ms"] for t in snapshot["transcripts"]], [0, 320])
        url = self.p + "/transcripts/segment_001/speaker"
        self.assertEqual(self.c.patch(url, json={"text": "다혜"}).status_code, 200)
        self.assertEqual(
            self.c.post(self.p + "/diarize?approved=true", content=b"x").status_code,
            422,
        )
        with patch(
            "backend.voice.process",
            new=AsyncMock(return_value=[(0, 640, "SPEAKER_01")]),
        ):
            r = self.c.post(self.p + "/diarize?approved=true", content=bytes(640 * 32))
            self.assertEqual(
                [t["speaker"] for t in r.json()["transcripts"]], ["다혜", "SPEAKER_01"]
            )
        self.assertIn("다혜", self.c.get(self.p + "/export?format=md").text)

    def test_digital_silence(self):
        with patch.object(audio, "load", side_effect=AssertionError):
            self.assertEqual(audio.recognize([0.0] * 16000), "")
            self.assertEqual(audio.recognize([]), "")

    def test_manual(self):
        self.c.post(self.p + "/notes", json={"text": "결정 사항"})
        url = self.p + "/transcripts/segment_001/speaker"
        self.assertEqual(self.c.patch(url, json={"text": " "}).status_code, 422)
        self.c.patch(url, json={"text": "팀원 1"})
        self.assertEqual(store.read(self.id).transcripts[0].speaker, "팀원 1")

    def test_review_and_mapping(self):
        self.assertEqual(self.c.post(self.p + "/review").status_code, 409)
        for line in ("일정 회의", "내용 확인"):
            self.c.post(self.p + "/notes", json={"text":line})
        m = store.read(self.id)
        for t in m.transcripts:
            t.speaker = "화자 1"
        m.status = "completed"
        m.final = True
        store.save(m)
        self.assertTrue(self.c.post(self.p + "/review").json()["reviewed"])
        r = self.c.patch(self.p + "/transcripts/segment_001/speaker?group=true",
                         json={"text":"참여자 가"})
        self.assertFalse(r.json()["reviewed"])
        self.assertEqual([t["speaker"] for t in r.json()["transcripts"]], ["참여자 가"] * 2)
        self.assertIn("사용자 검토 전", self.c.get(self.p + "/export?format=md").text)

    def test_empty_question_sources(self):
        response = self.c.post(self.p + "/ask", json={"text":"무엇을 결정했나요?"})
        self.assertEqual(response.json(), {"ids":[]})
