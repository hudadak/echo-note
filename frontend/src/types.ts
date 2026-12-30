export type Mode = "silent" | "assistant" | "facilitator";
export type Transcript = {
  id: string;
  speaker: string;
  start_ms: number;
  end_ms: number;
  text: string;
};
type Base = { id: string; evidence_ids: string[]; locked: boolean };
export type Agenda = Base & {
  title: string;
  status: "NOT_DISCUSSED" | "IN_PROGRESS" | "RESOLVED";
};
export type Decision = Base & {
  topic: string;
  value: string;
  status: "proposed" | "confirmed" | "superseded" | "conflict";
};
export type Action = Base & {
  task: string;
  assignee: string | null;
  deadline_raw: string | null;
  deadline: string | null;
  deadline_history: { previous: string; current: string; evidence_ids: string[] }[];
  proposed_deadline: string | null;
  status: "pending" | "done";
};
export type Summary = Base & { text: string };
export type Row = Agenda | Decision | Action | Summary;
export type Info = {
  id: string;
  title: string;
  participants: string[];
  created_at: string;
  agendas: Agenda[];
  status: "ready" | "live" | "paused" | "completed";
  audio_ms: number;
};
export type Meeting = Info & {
  transcripts: Transcript[];
  mode: Mode;
  action_items: Action[];
  decisions: Decision[];
  summary: Summary[];
  suggestions: string[];
  final: boolean;
  reviewed: boolean;
  error: string;
  cursor: number;
};
