import { Facilitator } from "./facilitator";
import type { Meeting, Transcript } from "./types";
const uid = () => crypto.randomUUID(),
  prefix = "echonote-v1:";
const read = (id: string): Meeting =>
  JSON.parse(localStorage.getItem(prefix + id) || "null");
const feeds = new Map<string, LocalStream>();
function save(m: Meeting) {
  localStorage.setItem(prefix + m.id, JSON.stringify(m));
  feeds.get(m.id)?.emit({ meeting: m });
  return m;
}
function refresh(m: Meeting) {
  m.suggestions = m.action_items
    .filter((a) => a.status !== "done" && (!a.assignee || !a.deadline_raw))
    .map(
      (a) =>
        a.task +
        " — " +
        [!a.assignee ? "담당자" : "", !a.deadline_raw ? "기한" : ""]
          .filter(Boolean)
          .join(" 및 ") +
        " 확인 필요",
    );
}
function processRows(m: Meeting) {
  if (m.mode === "silent" && m.status !== "completed") return;
  for (const t of m.transcripts.slice(m.cursor)) {
    const text = t.text,
      evidence_ids = [t.id],
      base = { evidence_ids, locked: false };
    const decision = /결정|확정|합의|하기로|변경/.test(text);
    const deadline =
      text
        .match(
          /(?:오늘|내일|모레|[월화수목금토일]요일)?\s*(?:오전|오후)?\s*\d{1,2}(?:시(?:\s*\d+분)?|:\d\d)|(?:오늘|내일|모레|[월화수목금토일]요일)(?=까지)/,
        )?.[0]
        ?.trim() || null;
    const task =
      /담당|맡|까지|제작|준비|완성|작성|구현|제출|검토하|개발하|정리하|수정하|배포하/.test(
        text,
      ) && !/마무리|회의를? 끝|종료하|다음 안건|넘어가|여기까지/.test(text);
    if (decision)
      m.decisions.push({
        ...base,
        id: uid(),
        topic: "논의 내용",
        value: text,
        status: "confirmed",
      });
    const owner = m.participants.find((p) => p && text.includes(p)) || null;
    const prev = m.action_items.at(-1);
    const following =
      prev &&
      !prev.locked &&
      prev.status === "pending" &&
      prev.evidence_ids.includes(
        m.transcripts[m.transcripts.indexOf(t) - 1]?.id,
      ) &&
      !/제작|준비|작성|구현|개발|제출/.test(text) &&
      ((!prev.assignee && owner && /담당|맡|할게/.test(text)) ||
        (!prev.deadline_raw && deadline && /마감|기한|까지/.test(text)));
    if (following && prev) {
      prev.assignee ||= owner;
      prev.deadline_raw ||= deadline;
      prev.evidence_ids.push(t.id);
    } else if (task)
      m.action_items.push({
        ...base,
        id: uid(),
        task: text,
        assignee: owner,
        deadline: null,
        deadline_raw: deadline,
        status: "pending",
      });
    for (const a of m.agendas)
      if (
        !a.locked &&
        a.title.split(/\s+/).some((k) => k.length >= 2 && text.includes(k))
      ) {
        if (decision) a.status = "RESOLVED";
        else if (a.status !== "RESOLVED") a.status = "IN_PROGRESS";
        a.evidence_ids.push(t.id);
      }
    if (decision || task || m.summary.length === 0)
      m.summary.push({ ...base, id: uid(), text });
  }
  m.cursor = m.transcripts.length;
  refresh(m);
}
function append(
  m: Meeting,
  text: string,
  start: number,
  end: number,
  speaker = "Unknown",
) {
  if (!text.trim()) return;
  const t: Transcript = {
    id: "segment_" + String(m.transcripts.length + 1).padStart(3, "0"),
    speaker,
    text,
    start_ms: start,
    end_ms: end,
  };
  m.transcripts.push(t);
  m.audio_ms = Math.max(m.audio_ms, end);
  processRows(m);
  save(m);
  feeds.get(m.id)?.auto.schedule(t.id);
}
export async function api(
  path: string,
  b?: any,
  method?: string,
): Promise<any> {
  if (path === "/api/voice") return { melo: false, diarization: false };
  if (path === "/api/health")
    return {
      whisper: !!window.Worker && !!navigator.mediaDevices,
      ollama: true,
    };
  const [, , , id, op, row] = path.split("/");
  if (!id) {
    if (!b)
      return Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => read(k.slice(prefix.length)))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (!b.consent) throw Error("참가자 동의가 필요합니다.");
    return save({
      ...b,
      id: uid(),
      created_at: new Date().toISOString(),
      status: "ready",
      transcripts: [],
      audio_ms: 0,
      agendas: b.agendas.map((title: string) => ({
        title,
        id: uid(),
        evidence_ids: [],
        locked: false,
        status: "NOT_DISCUSSED",
      })),
      summary: [],
      decisions: [],
      action_items: [],
      suggestions: [],
      final: false,
      error: "",
      cursor: 0,
    });
  }
  const m = read(id);
  if (!m) throw Error("이 브라우저에는 해당 회의가 없습니다.");
  if (op === "guide")
    return {
      text:
        m.suggestions[0] ||
        m.agendas
          .filter((a) => a.status !== "RESOLVED")
          .map((a) => a.title + " 안건을 확인해 주세요.")[0] ||
        "남은 안건이 없습니다.",
    };
  if (op === "notes") {
    append(m, b.text, m.audio_ms, m.audio_ms, "직접 입력");
    return m;
  }
  if (op === "mode" || op === "stop") feeds.get(id)?.auto.stop();
  if (op === "mode") m.mode = b.mode;
  if (op === "start") {
    await feeds.get(id)?.prepare();
    return;
  }
  if (op === "stop") {
    m.status = "completed";
    m.final = true;
  }
  if (method === "PATCH" && row) {
    const target = (m as any)[op.replace("-", "_")].find(
      (r: any) => r.id === row,
    );
    if (op === "transcripts") target.speaker = b.text;
    else Object.assign(target, b, { locked: true });
  }
  processRows(m);
  refresh(m);
  return save(m);
}
export function download(m: Meeting, format: string) {
  const md = [
    "# " + m.title,
    ...m.summary.map((s) => "- " + s.text),
    "## 결정 사항",
    ...m.decisions.map((d) => "- " + d.value),
    "## 업무",
    ...m.action_items.map(
      (a) =>
        "- " +
        [a.task, a.assignee || "담당 미정", a.deadline_raw || "기한 미정"].join(
          " · ",
        ),
    ),
    "## 발언",
    ...m.transcripts.map((t) => t.speaker + " · " + t.text),
  ].join("\n\n");
  const url = URL.createObjectURL(
    new Blob([format === "md" ? md : JSON.stringify(m, null, 2)], {
      type: "text/plain;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "EchoNote-" + m.id + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export class LocalStream {
  readyState = 1;
  bufferedAmount = 0;
  onopen: any;
  onmessage: any;
  onclose: any;
  worker?: Worker;
  frames: Float32Array[] = [];
  silence = 0;
  voiced = 0;
  ms = 0;
  queue: Promise<any> = Promise.resolve();
  ready = false;
  pending = 0;
  stopping = false;
  lastSound = 0;
  auto = new Facilitator(
    () => read(this.id),
    () =>
      !this.stopping &&
      !this.pending &&
      !this.voiced &&
      Date.now() - this.lastSound > 1400,
    (o) => this.emit(o),
  );
  constructor(public id: string) {
    feeds.set(id, this);
    queueMicrotask(() => {
      if (this.readyState !== 1) return;
      this.onopen?.();
      const m = read(id);
      if (!m) {
        this.emit({
          type: "error",
          message: "이 브라우저에서 새 회의를 만들어 주세요.",
        });
        return;
      }
      if (m.status === "live") m.status = "paused";
      this.ms = m.audio_ms;
      this.emit({ meeting: m });
    });
  }
  emit(o: any) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
  request(x: Float32Array | null) {
    return new Promise<any>((resolve, reject) => {
      const w = this.worker!;
      w.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data);
      w.onerror = () => reject(Error("음성 모델을 불러올 수 없습니다."));
      w.postMessage(x);
    });
  }
  async prepare() {
    if (!this.ready) {
      this.emit({
        type: "voice",
        status: "첫 실행 시 음성 모델을 다운로드합니다…",
      });
      this.worker?.terminate();
      this.worker = new Worker(new URL("./speech.worker.ts", import.meta.url), {
        type: "module",
      });
      try {
        await this.request(null);
        this.ready = true;
      } finally {
        this.emit({ type: "voice", status: "" });
      }
    }
  }
  flush() {
    const frames = this.frames,
      end = this.ms,
      start = end - 32 * frames.length,
      voiced = this.voiced;
    this.frames = [];
    this.voiced = this.silence = 0;
    if (voiced < 5) return;
    const x = new Float32Array(frames.length * 512);
    frames.forEach((f, i) => x.set(f, i * 512));
    this.pending++;
    this.queue = this.queue
      .then(async () => {
        this.emit({ type: "voice", status: "전사 중" });
        const r = await this.request(x);
        append(read(this.id), r.text, start, end);
      })
      .catch((e) => this.emit({ type: "error", message: e.message }))
      .finally(() => {
        this.pending--;
        this.emit({ type: "voice", status: "" });
      });
  }
  send(data: any) {
    if (typeof data === "string") {
      const { type } = JSON.parse(data);
      if (type === "resume") {
        this.stopping = false;
        const m = read(this.id);
        m.status = "live";
        save(m);
        return;
      }
      this.stopping = true;
      this.auto.stop();
      this.flush();
      this.queue = this.queue.then(() => {
        const m = read(this.id);
        m.audio_ms = this.ms;
        m.status = type === "pause" ? "paused" : "completed";
        m.final = m.status === "completed";
        processRows(m);
        save(m);
      });
      return;
    }
    if (this.auto.muted) return;
    const x = Float32Array.from(new Int16Array(data), (n) => n / 32768);
    this.ms += 32;
    const volume = Math.sqrt(x.reduce((a, b) => a + b * b, 0) / 512);
    this.frames.push(x);
    if (volume > 0.009) {
      this.lastSound = Date.now();
      this.voiced++;
      this.silence = 0;
    } else this.silence++;
    if (!this.voiced && this.frames.length > 6) this.frames.shift();
    if (this.frames.length >= 460 || (this.voiced && this.silence >= 18))
      this.flush();
  }
  close() {
    this.auto.stop();
    this.readyState = 3;
    this.worker?.terminate();
    if (feeds.get(this.id) === this) feeds.delete(this.id);
  }
}
