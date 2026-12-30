import type { Meeting } from "./types";

export function question(m: Meeting, id: string) {
  const t = m.transcripts.find((t) => t.id === id);
  if (!t || /[?？]$|누가|언제까지|취소|하지 않|필요 없/.test(t.text.trim()))
    return;
  const a = m.action_items.find(
    (a) => a.evidence_ids.includes(id) && a.status !== "done",
  );
  if (a) {
    const missing =
      !a.assignee && !a.deadline_raw
        ? "담당자와 마감 기한을 정해 주세요."
        : !a.assignee
          ? "누가 맡을까요?"
          : !a.deadline_raw
            ? "언제까지 마칠까요?"
            : "";
    if (!missing) return;
    const topic =
      m.agendas.find((g) => a.task.includes(g.title))?.title ||
      a.task.match(
        /(발표\s*자료|보고서|기획서|회의록|시연|테스트|디자인|프론트엔드|백엔드)/,
      )?.[0];
    const intro =
      topic && topic.length <= 30
        ? topic + " 관련해서, "
        : "방금 말씀하신 업무는 ";
    return {
      key: "task:" + a.task.replace(/[\s.,!?。]/g, ""),
      text: intro + missing,
      source: a.task,
    };
  }
  if (/마무리|회의를? 끝|종료하|다음 안건|넘어가/.test(t.text)) {
    const pending =
      m.agendas.find((a) => a.status === "IN_PROGRESS") ||
      m.agendas.find((a) => a.status === "NOT_DISCUSSED");
    if (pending)
      return {
        key: "agenda:" + pending.id,
        text:
          "아직 결론이 없는 안건이 있습니다. " +
          pending.title.slice(0, 48) +
          ", 어떻게 정리할까요?",
        source: t.text,
      };
  }
}

export class Facilitator {
  enabled = true;
  private waiting = "";
  private expires = 0;
  private timer = 0;
  private timeout = 0;
  private restart = 0;
  private last = 0;
  private spoken = new Set<string>();
  private utterance?: SpeechSynthesisUtterance;
  muted = false;
  constructor(
    private meeting: () => Meeting,
    private quiet: () => boolean,
    private notify: (event: any) => void,
  ) {}
  schedule(id: string) {
    if (!this.enabled || this.meeting()?.mode !== "facilitator") return;
    const latest = this.meeting();
    if (!question(latest, id) && this.waiting && question(latest, this.waiting))
      return;
    this.waiting = id;
    this.expires = Date.now() + 20000;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.check(), 1600);
  }
  private check() {
    const m = this.meeting();
    if (
      !this.waiting ||
      !this.enabled ||
      !m ||
      m.mode !== "facilitator" ||
      !["ready", "live"].includes(m.status) ||
      Date.now() > this.expires
    )
      return;
    const q = question(m, this.waiting);
    if (!q || this.spoken.has(q.key)) return;
    if (
      this.muted ||
      window.speechSynthesis?.speaking ||
      !this.quiet() ||
      Date.now() - this.last < 12000
    ) {
      this.timer = window.setTimeout(() => this.check(), 300);
      return;
    }
    this.waiting = "";
    this.last = Date.now();
    this.spoken.add(q.key);
    const synth = window.speechSynthesis;
    const voice = synth
      ?.getVoices()
      .find((v) => v.localService && /^ko/i.test(v.lang));
    const show = (playing: boolean, hint = "") =>
      this.notify({
        type: "auto",
        playing,
        text: q.text,
        source: q.source,
        hint,
      });
    if (!voice) {
      show(false, "기기에 한국어 음성이 없어 글로 안내합니다.");
      return;
    }
    try {
      const u = (this.utterance = new SpeechSynthesisUtterance(q.text));
      u.voice = voice;
      u.lang = voice.lang;
      this.muted = true;
      show(true);
      const finish = (hint = "") => {
        if (this.utterance !== u) return;
        this.utterance = undefined;
        window.clearTimeout(this.timeout);
        this.restart = window.setTimeout(() => {
          this.muted = false;
          show(false, hint);
        }, 400);
      };
      u.onend = () => finish();
      u.onerror = () =>
        finish("음성 출력이 차단됐습니다. 브라우저의 소리 설정을 확인하세요.");
      this.timeout = window.setTimeout(() => {
        finish("음성 안내 시간을 초과했습니다.");
        synth.cancel();
      }, 16000);
      synth.speak(u);
    } catch {
      this.stop();
      show(false, "음성을 재생할 수 없어 글로 안내합니다.");
    }
  }
  stop() {
    this.waiting = "";
    window.clearTimeout(this.timer);
    window.clearTimeout(this.timeout);
    window.clearTimeout(this.restart);
    if (this.utterance) {
      this.utterance = undefined;
      window.speechSynthesis.cancel();
    }
    this.muted = false;
    this.notify({
      type: "auto",
      playing: false,
      text: "",
      source: "",
      hint: "",
    });
  }
}
