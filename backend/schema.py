from typing import Literal, Annotated
from datetime import datetime
from uuid import uuid4
from pydantic import BaseModel, ConfigDict, StringConstraints, Field

Text = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]
Mode = Literal["silent", "assistant", "facilitator"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", validate_assignment=True)


class Setup(Strict):
    title: Text
    participants: list[Text] = []
    agendas: list[Text] = []
    mode: Mode = "assistant"
    consent: Literal[True]


class Transcript(Strict):
    id: str
    speaker: str = "Unknown"
    start_ms: int
    end_ms: int
    text: Text


class Evidence(Strict):
    id: str
    evidence_ids: list[str] = []
    locked: bool = False


class Agenda(Evidence):
    title: Text
    status: Literal["NOT_DISCUSSED", "IN_PROGRESS", "RESOLVED"] = "NOT_DISCUSSED"


class DeadlineChange(Strict):
    previous: Text
    current: Text
    evidence_ids: list[str]


class Action(Evidence):
    task: Text
    assignee: Text | None = None
    deadline_raw: Text | None = None
    deadline: str | None = None
    deadline_history: list[DeadlineChange] = []
    proposed_deadline: Text | None = None
    proposal_ids: list[str] = []
    status: Literal["pending", "done"] = "pending"


class Decision(Evidence):
    topic: Text
    value: Text
    status: Literal["proposed", "confirmed", "superseded", "conflict"]


class Summary(Evidence):
    text: Text


class Meeting(Strict):
    id: str = Field(default_factory=lambda: uuid4().hex)
    created_at: datetime = Field(default_factory=lambda: datetime.now().astimezone())
    title: Text
    participants: list[Text]
    mode: Mode
    status: Literal["ready", "live", "paused", "completed"] = "ready"
    transcripts: list[Transcript] = []
    agendas: list[Agenda]
    action_items: list[Action] = []
    decisions: list[Decision] = []
    summary: list[Summary] = []
    suggestions: list[str] = []
    cursor: int = 0
    audio_ms: int = 0
    error: str = ""
    final: bool = False
    reviewed: bool = False


class Changes(Strict):
    text: Text | None = None
    status: Text | None = None
    task: Text | None = None
    assignee: Text | None = None
    deadline_raw: Text | None = None
    topic: Text | None = None
    value: Text | None = None


class Op(Strict):
    kind: Literal["agenda", "action", "decision", "summary"]
    target_id: str | None = None
    changes: Changes
    evidence_ids: list[str] = Field(min_length=1)


class ExtractedSummary(Strict):
    text: Text
    evidence_ids: list[str] = Field(min_length=1)


class DecisionFields(Strict):
    topic: Text
    value: Text
    status: Literal["proposed", "confirmed"]


class ActionFields(Strict):
    task: Text
    assignee: Text | None
    deadline_raw: Text | None
    status: Literal["pending", "done"]


class AgendaFields(Strict):
    status: Literal["IN_PROGRESS", "RESOLVED"]


class DecisionUpdate(Op):
    kind: Literal["decision"]
    changes: DecisionFields


class ActionUpdate(Op):
    kind: Literal["action"]
    changes: ActionFields


class AgendaUpdate(Op):
    kind: Literal["agenda"]
    target_id: Text
    changes: AgendaFields


class Updates(Strict):
    operations: list[Op]


class Result(Strict):
    operations: list[DecisionUpdate | ActionUpdate | AgendaUpdate]
    summary: ExtractedSummary
