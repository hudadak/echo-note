import unittest
from .analysis import reconcile, refresh, validate_summary
from .schema import Agenda, Meeting, Transcript, ExtractedSummary, Op


class Facilitator(unittest.TestCase):
    def setUp(self):
        self.m = Meeting(title="회의", mode="assistant", participants=["유나", "우진"],
                         agendas=[Agenda(id="a", title="서버 언어")])

    def add(self, text, operations=()):
        n = len(self.m.transcripts)
        row = Transcript(id=str(n), text=text, start_ms=n, end_ms=n+1)
        self.m.transcripts.append(row)
        reconcile(self.m, operations, [row], {t.id:t.text for t in self.m.transcripts})
        refresh(self.m)

    def test_replacement(self):
        self.add("서버 언어는 Kotlin으로 결정했습니다.")
        self.add("기존 Kotlin 결정은 취소하고 Rust로 변경하는 것으로 확정합니다.")
        self.assertEqual([(r.value, r.status) for r in self.m.decisions],
                         [("Kotlin","superseded"), ("Rust","confirmed")])

    def test_deadline_history(self):
        self.add("기획 문서는 오전 9시까지 만들어야 해.")
        self.add("제가 기획 문서를 맡겠습니다.")
        self.add("기한은 오전 10시 30분으로 바꾸자.")
        a, = self.m.action_items
        self.assertIsNone(a.assignee)
        self.assertEqual(a.deadline_raw, "오전 9시")
        self.assertEqual(a.proposed_deadline, "오전 10시 30분")
        with self.assertRaises(ValueError):
            validate_summary(ExtractedSummary(text="기한이 변경되었다.", evidence_ids=["2"]),
                             self.m, {"2":self.m.transcripts[-1].text})
        self.add("네, 그렇게 하죠.")
        a, = self.m.action_items
        self.assertEqual(a.deadline_raw, "오전 10시 30분")
        self.assertEqual(a.deadline_history[0].evidence_ids, ["2", "3"])
        self.assertIsNone(a.proposed_deadline)

    def test_target_reuse(self):
        self.add("유나는 디자인을 담당해 주세요.")
        self.add("우진은 배포를 담당해 주세요.", [Op(kind="action", target_id="action_001",
                 changes={"task":"배포","assignee":"우진"}, evidence_ids=["1"])])
        self.assertEqual([(a.task,a.assignee) for a in self.m.action_items],
                         [("디자인","유나"),("배포","우진")])

    def test_invented_date(self):
        with self.assertRaises(ValueError):
            validate_summary(ExtractedSummary(text="2027-01-15에 배포", evidence_ids=["1"]),
                             self.m, {"1":"배포는 추후 논의"})

    def test_unrelated_resolution(self):
        self.add("제품 색상은 파랑으로 확정합니다.", [Op(kind="agenda", target_id="a",
                 changes={"status":"RESOLVED"}, evidence_ids=["0"])])
        self.assertEqual(self.m.agendas[0].status, "NOT_DISCUSSED")
