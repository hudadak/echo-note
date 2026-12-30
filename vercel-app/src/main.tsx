import { api, LocalStream, download } from "./browser";
import { GuideVoice } from "./Voice";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  AudioLines,
  CalendarDays,
  Check,
  ChevronRight,
  Circle,
  CircleCheck,
  ClipboardList,
  Download,
  FileText,
  History,
  Info,
  ListChecks,
  LockKeyhole,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
  X,
  ArrowRight,
  PanelLeft,
} from "lucide-react";
import "@fontsource-variable/noto-sans-kr";
import "./style.css";
import { microphone } from "./audio";
import type { Meeting, Info as Meta, Mode, Row } from "./types";

const names: Record<string, string> = {
  NOT_DISCUSSED: "미논의",
  IN_PROGRESS: "논의 중",
  RESOLVED: "완료",
  ready: "준비",
  paused: "일시정지",
  live: "진행 중",
  completed: "회의 종료",
  confirmed: "확정",
  proposed: "제안",
  superseded: "이전 결정",
  conflict: "충돌",
  pending: "예정",
  done: "완료",
  task: "업무",
  status: "상태",
  assignee: "담당자",
  deadline_raw: "기한",
  title: "안건",
  topic: "주제",
  value: "결정 내용",
  text: "요약",
};
const modes = [
  {
    id: "silent",
    title: "기록 모드",
    icon: FileText,
    desc: "대화를 기록하고 핵심 내용을 요약해요.",
  },
  {
    id: "assistant",
    title: "어시스턴트",
    icon: Sparkles,
    desc: "결정과 업무를 정리하고 누락된 정보를 알려줘요.",
  },
  {
    id: "facilitator",
    title: "진행자",
    icon: Radio,
    desc: "대화가 멈추면 빠진 담당자나 기한을 음성으로 물어봐요.",
  },
] as const;
const base = "/api/meetings";
const fmt = (d: string) =>
  new Date(d).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
function duration(ms: number) {
  return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
function Wave() {
  return (
    <svg
      className="wave"
      viewBox="0 0 360 100"
      preserveAspectRatio="none"
      aria-hidden
    >
      {Array.from({ length: 42 }, (_, i) => (
        <path
          key={i}
          fill="none"
          stroke={i < 21 ? "#86f4dd" : "#65c2ff"}
          strokeOpacity=".57"
          strokeWidth=".65"
          d={`M0 57 Q60 ${40 + i} 116 55 C190 ${5 + i * 3},210 ${-70 + i * 5},266 50 S334 ${95 - i * 4},380 ${27 + i}`}
        />
      ))}
    </svg>
  );
}
function Setup({ open }: { open: (id: string) => void }) {
  const [title, setTitle] = useState(""),
    [people, setPeople] = useState<string[]>([]),
    [person, setPerson] = useState(""),
    [agenda, setAgenda] = useState([""]),
    [mode, setMode] = useState<Mode>("assistant"),
    [consent, agree] = useState(false),
    [busy, setBusy] = useState(false),
    [err, error] = useState("");
  const values = () =>
    Array.from(
      new Set([
        ...people,
        ...person
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
      ]),
    );
  function add() {
    setPeople(values());
    setPerson("");
  }
  async function create() {
    setBusy(true);
    try {
      open(
        (
          await api(base, {
            title,
            participants: values(),
            agendas: agenda.map((t) => t.trim()).filter(Boolean),
            mode,
            consent,
          })
        ).id,
      );
    } catch (e) {
      error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="heading">
        <h1>새 회의</h1>
        <span>
          <CalendarDays />
          {new Date().toLocaleDateString("ko-KR", {
            year: "numeric",
            month: "long",
            day: "numeric",
            weekday: "short",
          })}
        </span>
      </div>
      <div className="columns">
        <div className="stack">
          <section>
            <h2>
              <ClipboardList />
              회의 정보
            </h2>
            <label>
              회의 제목 <em>*</em>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="회의 제목을 입력하세요"
                maxLength={160}
              />
            </label>
            <label>
              참여자 <small>{people.length}명</small>
            </label>
            <div className="line">
              <Users />
              <input
                aria-label="참여자"
                placeholder="이름 입력 후 Enter"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
                }}
              />
              <button onClick={add} disabled={!person.trim()}>
                추가
              </button>
            </div>
            {!!people.length && (
              <div className="tags">
                {people.map((p) => (
                  <button
                    key={p}
                    onClick={() => setPeople(people.filter((x) => x !== p))}
                  >
                    {p}
                    <X />
                  </button>
                ))}
              </div>
            )}
          </section>
          <section>
            <h2>
              <ListChecks />
              회의 안건 <small>{agenda.filter((a) => a.trim()).length}개</small>
            </h2>
            {agenda.map((a, i) => (
              <div className="agenda" key={i}>
                <b>{String(i + 1).padStart(2, "0")}</b>
                <input
                  value={a}
                  placeholder="논의할 안건을 입력하세요"
                  onChange={(e) =>
                    setAgenda(
                      agenda.map((x, j) => (j === i ? e.target.value : x)),
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      setAgenda([...agenda, ""]);
                      setTimeout(() =>
                        document
                          .querySelector<HTMLInputElement>(
                            ".agenda:last-of-type input",
                          )
                          ?.focus(),
                      );
                    }
                  }}
                />
                <button
                  title="안건 삭제"
                  onClick={() => setAgenda(agenda.filter((_, j) => i !== j))}
                >
                  <X />
                </button>
              </div>
            ))}
            <button
              className="dashed"
              onClick={() => setAgenda([...agenda, ""])}
            >
              <Plus />
              안건 추가
            </button>
          </section>
        </div>
        <div className="stack">
          <section className="modes">
            <div className="banner">
              <Wave />
              <h2>
                <AudioLines />
                AI 참여 모드
              </h2>
            </div>
            <div className="choices">
              {modes.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={mode === m.id ? "chosen" : ""}
                >
                  <i>
                    <m.icon />
                  </i>
                  <div>
                    <strong>{m.title}</strong>
                    <p>{m.desc}</p>
                  </div>
                  {mode === m.id ? (
                    <CircleCheck className="tick" />
                  ) : (
                    <Circle />
                  )}
                </button>
              ))}
            </div>
          </section>
          <div className="consent">
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              모든 참여자가 녹음 및 AI 분석에 동의했습니다.
            </label>
            <button
              className="primary wide"
              disabled={busy || !title.trim() || !consent}
              onClick={create}
            >
              <Mic />
              회의 시작
              <ArrowRight />
            </button>
            <p>
              <LockKeyhole />첫 녹음 시 Whisper Tiny를 내려받습니다. 음성은
              브라우저에서 처리하고 기록은 이 기기에 저장합니다. 업무 및 결정은
              키워드로 추출하므로 확인해 주세요.
            </p>
            {err && <aside>{err}</aside>}
          </div>
        </div>
      </div>
    </>
  );
}
function HistoryPage({
  list,
  open,
}: {
  list: Meta[];
  open: (id: string) => void;
}) {
  const [q, search] = useState("");
  const rows = list.filter((m) =>
    m.title.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <div className="heading">
        <h1>회의 기록</h1>
        <button className="primary" onClick={() => open("")}>
          <Plus />새 회의
        </button>
      </div>
      <section>
        <div className="line">
          <Search />
          <input
            placeholder="회의 제목 검색"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        {rows.map((m) => (
          <button className="record" key={m.id} onClick={() => open(m.id)}>
            <FileText />
            <strong>{m.title}</strong>
            <span>{names[m.status]}</span>
            <span>
              {fmt(m.created_at)} · {duration(m.audio_ms)}
            </span>
            <ChevronRight />
          </button>
        ))}
        {!rows.length && (
          <p className="empty">
            {q ? "검색 결과가 없습니다." : "저장된 회의가 없습니다."}
          </p>
        )}
      </section>
    </>
  );
}
function Item({
  row,
  group,
  save,
}: {
  row: Row;
  group: string;
  save: (v: object) => Promise<void>;
}) {
  const [editing, edit] = useState(false),
    [err, error] = useState("");
  const status = "status" in row ? row.status : "";
  const choices =
    group === "agendas"
      ? ["NOT_DISCUSSED", "IN_PROGRESS", "RESOLVED"]
      : group === "action-items"
        ? ["pending", "done"]
        : ["proposed", "confirmed", "superseded", "conflict"];
  const content =
    "task" in row
      ? row.task
      : "title" in row
        ? row.title
        : "topic" in row
          ? row.topic + " · " + row.value
          : row.text;
  function jump(id: string) {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.animate(
      [{ background: "#b4f1df" }, { background: "transparent" }],
      2000,
    );
  }
  if (editing)
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(e.currentTarget));
          try {
            await save({
              ...body,
              assignee: undefined,
              deadline_raw: undefined,
              ...("task" in row
                ? {
                    assignee: body.assignee || null,
                    deadline_raw: body.deadline_raw || null,
                  }
                : {}),
              evidence_ids: String(body.evidence_ids)
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            });
            edit(false);
          } catch (e) {
            error((e as Error).message);
          }
        }}
      >
        {Object.entries(row)
          .filter(([k]) => names[k])
          .map(([k, v]) => (
            <label key={k}>
              {names[k]}
              {k === "status" ? (
                <select name={k} defaultValue={String(v)}>
                  {choices.map((c) => (
                    <option key={c} value={c}>
                      {names[c]}
                    </option>
                  ))}
                </select>
              ) : (
                <input name={k} defaultValue={String(v ?? "")} />
              )}
            </label>
          ))}
        <label>
          근거 ID (쉼표 구분)
          <input
            name="evidence_ids"
            defaultValue={row.evidence_ids.join(", ")}
          />
        </label>
        <p>저장하면 AI 자동 변경이 잠깁니다.</p>
        {err && <aside>{err}</aside>}
        <button className="primary">저장</button>{" "}
        <button type="button" onClick={() => edit(false)}>
          취소
        </button>
      </form>
    );
  return (
    <div className="item">
      <div className="row">
        <button
          className="plain"
          onClick={() =>
            row.evidence_ids.length ? jump(row.evidence_ids[0]) : edit(true)
          }
        >
          {content}
        </button>
        {row.locked && <LockKeyhole />}
        {status && <small className={status}>{names[status]}</small>}
        <button title="수정" onClick={() => edit(true)}>
          <Pencil />
        </button>
      </div>
      {"task" in row && (
        <p>
          {row.assignee || "담당자 미정"} · {row.deadline_raw || "기한 미정"}
        </p>
      )}
      {row.evidence_ids.map((id) => (
        <button key={id} className="source" onClick={() => jump(id)}>
          ↗ {id}
        </button>
      ))}
    </div>
  );
}
function Workspace({ id, block }: { id: string; block: (v: boolean) => void }) {
  const path = base + "/" + id;
  const [device, choose] = useState("");
  const [inputs, list] = useState<MediaDeviceInfo[]>([]);
  const [autoOn, enableAuto] = useState(true);
  const [notice, announce] = useState({
    playing: false,
    text: "",
    source: "",
    hint: "",
  });
  const stream = () => socket.current as unknown as LocalStream;
  const [speaking, say] = useState(false);
  const [options, configure] = useState({ melo: false, diarization: false });
  const [keep, retain] = useState(false);
  const frames = useRef<ArrayBuffer[]>([]);
  const [separating, separate] = useState(false);
  useEffect(() => {
    const refresh = () =>
      navigator.mediaDevices
        ?.enumerateDevices()
        .then((ds) =>
          list(ds.filter((d) => d.kind === "audioinput" && d.deviceId)),
        )
        .catch(() => {});
    refresh();
    window.speechSynthesis?.getVoices();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    api("/api/voice")
      .then(configure)
      .catch(() => {});
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
      frames.current = [];
    };
  }, [id]);
  async function split() {
    separate(true);
    error("");
    try {
      const r = await fetch(path + "/diarize?approved=true", {
        method: "POST",
        body: new Blob(frames.current),
      });
      if (!r.ok) throw Error((await r.json()).detail);
      frames.current = [];
      retain(false);
    } catch (e) {
      error((e as Error).message);
    } finally {
      separate(false);
    }
  }
  const [m, set] = useState<Meeting>(),
    [err, error] = useState(""),
    [work, status] = useState(""),
    [stt, voice] = useState(""),
    [online, connect] = useState(false),
    [recording, record] = useState(""),
    [busy, wait] = useState(false),
    [note, write] = useState(""),
    [guide, show] = useState(""),
    [level, meter] = useState(0);
  const socket = useRef<WebSocket | null>(null),
    mic = useRef<Awaited<ReturnType<typeof microphone>> | null>(null),
    tail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ws = new LocalStream(id) as unknown as WebSocket;
    socket.current = ws;
    ws.onopen = () => connect(true);
    ws.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.meeting) {
        set(data.meeting);
        if (["paused", "completed"].includes(data.meeting.status)) wait(false);
      }
      if (data.type === "auto") {
        mic.current?.mute(data.playing);
        announce(data);
      }
      if (data.type === "status") status(data.status);
      if (data.type === "voice") voice(data.status);
      if (data.type === "error") error(data.message);
    };
    ws.onclose = () => {
      connect(false);
      mic.current?.close();
      mic.current = null;
      record("");
      wait(false);
      error("연결이 끊겼습니다. 새로고침해 주세요.");
    };
    return () => {
      ws.onclose = null;
      mic.current?.close();
      ws.close();
    };
  }, [id]);
  useEffect(() => {
    block(!!recording || busy);
    return () => block(false);
  }, [recording, busy]);
  useEffect(() => {
    if (m?.status === "live" && tail.current?.parentElement) {
      const el = tail.current.parentElement;
      el.scrollTop = el.scrollHeight;
    }
  }, [m?.transcripts.length]);
  async function start() {
    stream().auto.stop();
    wait(true);
    error("");
    try {
      let discard = false;
      mic.current = await microphone(
        socket.current!,
        () => api(path + "/start", {}),
        () => {
          error("마이크 또는 네트워크 연결을 확인하세요.");
          void stop("pause");
        },
        meter,
        device,
        (data) => {
          if (!keep || !frames.current) return;
          if (frames.current.length >= 56250) {
            frames.current = [];
            retain(false);
            error("30분을 초과해 화자 분리용 임시 음성을 비웠습니다.");
            discard = true;
            return;
          }
          if (!discard) frames.current.push(data);
        },
      );
      navigator.mediaDevices
        .enumerateDevices()
        .then((ds) =>
          list(ds.filter((d) => d.kind === "audioinput" && d.deviceId)),
        )
        .catch(() => {});
      record(mic.current.name || "기본 마이크");
    } catch (e) {
      error("마이크 연결 실패 · " + (e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function stop(cmd: string) {
    if (!mic.current && cmd === "pause") return;
    wait(true);
    try {
      if (mic.current) {
        const active = mic.current;
        mic.current = null;
        record("");
        await active.stop(cmd);
      } else {
        await api(path + "/stop", {});
        wait(false);
      }
    } catch (e) {
      error((e as Error).message);
      wait(false);
    }
  }
  if (!m) return <aside>{err || "회의를 여는 중…"}</aside>;
  const done = m.status === "completed";
  const groups: [string, string, Row[]][] = [
    ["요약", "summary", m.summary],
    ["회의 안건", "agendas", m.agendas],
    [
      "결정 사항",
      "decisions",
      m.decisions.filter((d) => d.status !== "superseded"),
    ],
    [
      "이전 결정",
      "decisions",
      m.decisions.filter((d) => d.status === "superseded"),
    ],
    [
      "담당자별 업무",
      "action-items",
      [...m.action_items].sort((a, b) =>
        (a.assignee || "").localeCompare(b.assignee || ""),
      ),
    ],
  ];
  return (
    <>
      <div className="heading">
        <div>
          <p>
            {done ? "회의록" : names[m.status]} · {fmt(m.created_at)} ·{" "}
            {m.participants.join(", ") || "참여자 미등록"}
          </p>
          <h1>{m.title}</h1>
        </div>
        {done ? (
          <div className="row">
            {["md", "json"].map((f) => (
              <a
                key={f}
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  download(m, f);
                }}
              >
                <Download />
                {f.toUpperCase()}
              </a>
            ))}
          </div>
        ) : (
          <select
            aria-label="AI 참여 모드"
            disabled={speaking}
            value={m.mode}
            onChange={(e) => {
              show("");
              api(path + "/mode", { mode: e.target.value }, "PATCH").catch(
                (e) => error(e.message),
              );
            }}
          >
            {modes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {!done && m.mode === "facilitator" && (
        <section className="auto-note">
          <div>
            <strong>진행자 · 자동 음성 안내</strong>
            <label>
              <input
                type="checkbox"
                checked={autoOn}
                onChange={(e) => {
                  const on = e.target.checked;
                  enableAuto(on);
                  stream().auto.enabled = on;
                  if (!on) stream().auto.stop();
                }}
              />{" "}
              자동 개입
            </label>
            {notice.playing && (
              <button onClick={() => stream().auto.stop()}>음성 중지</button>
            )}
          </div>
          <div aria-live="polite">
            {notice.text ||
              (autoOn
                ? "대화가 잠시 멈추면 담당자·기한 또는 미결 안건을 확인합니다."
                : "자동 안내가 꺼져 있습니다.")}
          </div>
          {notice.source && <small>근거 · {notice.source}</small>}
          {notice.playing && recording && (
            <small>
              안내 중에는 마이크 입력이 멈춥니다. 안내가 끝나면 자동으로 다시
              듣습니다.
            </small>
          )}
          {notice.hint && <small>{notice.hint}</small>}
        </section>
      )}
      {!done && !recording && (
        <div className="voicebox">
          <select
            aria-label="입력 장치"
            disabled={busy}
            value={device}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">기본 마이크</option>
            {inputs.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || "마이크 " + (i + 1)}
              </option>
            ))}
          </select>
          {options.diarization && m.status === "ready" && (
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={keep}
                onChange={(e) => retain(e.target.checked)}
              />{" "}
              참가자 동의 후 화자 분리용 음성을 이 탭에 임시 보관 (최대 30분)
            </label>
          )}
        </div>
      )}
      {done && keep && (
        <div className="voicebox">
          <button disabled={separating} onClick={split}>
            {separating ? "화자 분리 중…" : "자동 화자 분리 실행"}
          </button>
          <button
            disabled={separating}
            onClick={() => {
              frames.current = [];
              retain(false);
            }}
          >
            임시 음성 삭제
          </button>
        </div>
      )}
      {!done && (
        <div className="controls">
          {recording ? (
            <>
              <Mic />
              <div className="device" title={recording}>
                {notice.playing ? "음성 안내 중" : "듣는 중"} · {recording}
              </div>
              <meter value={level} max={100} />
            </>
          ) : (
            <>
              <MicOff />
              {busy ? "음성 모델 및 녹음 처리 중…" : "마이크 연결 안 됨"}
            </>
          )}
          <span>{stt}</span>
          <button
            className="primary"
            disabled={!online || busy || speaking}
            onClick={() => (recording ? stop("pause") : start())}
          >
            {recording ? (
              <>
                <Pause />
                일시정지
              </>
            ) : (
              <>
                <Play />
                {m.status === "paused" ? "녹음 재개" : "녹음 시작"}
              </>
            )}
          </button>
          <button
            disabled={busy || !online || speaking}
            onClick={() => stop("stop")}
          >
            <Square />
            회의 종료
          </button>
        </div>
      )}
      {err && <aside>{err}</aside>}
      {(m.error || (done && m.transcripts.length > 0 && !m.final && !work)) && (
        <aside>
          {m.error || "최종 분석 대기 중입니다."}{" "}
          <button
            disabled={!!work}
            onClick={() =>
              api(path + "/retry", {}).catch((e) => error(e.message))
            }
          >
            다시 분석
          </button>
        </aside>
      )}
      <div className="columns live">
        <section className="transcript">
          <h2>
            <MessageSquareText />
            대화 기록 <small>{m.transcripts.length}</small>
          </h2>
          <div className="scroll">
            {!m.transcripts.length && (
              <div className="empty">
                <AudioLines size={40} />
                <p>
                  {done
                    ? "기록된 발언이 없습니다."
                    : "녹음을 시작하거나 발언을 직접 입력하세요."}
                </p>
              </div>
            )}
            {m.transcripts.map((t) => (
              <article key={t.id} id={t.id}>
                <p>
                  <button
                    className="speaker-edit"
                    title="화자 이름 수정"
                    onClick={() => {
                      const name = prompt(
                        "이 발언의 화자 이름",
                        t.speaker === "Unknown" ? "" : t.speaker,
                      );
                      if (name?.trim())
                        api(
                          path + "/transcripts/" + t.id + "/speaker",
                          { text: name.trim() },
                          "PATCH",
                        ).catch((e) => error(e.message));
                    }}
                  >
                    {t.speaker === "Unknown" ? "화자 지정" : t.speaker} ✎
                  </button>
                  　{duration(t.start_ms)} – {duration(t.end_ms)}　{t.id}
                </p>
                {t.text}
              </article>
            ))}
            <div ref={tail} />
          </div>
          {!done && (
            <form
              className="line"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api(path + "/notes", { text: note });
                  write("");
                } catch (e) {
                  error((e as Error).message);
                }
              }}
            >
              <input
                value={note}
                placeholder="발언 직접 입력"
                onChange={(e) => write(e.target.value)}
              />
              <button disabled={!note.trim() || !online}>입력</button>
            </form>
          )}
        </section>
        <section className="analysis">
          <h2>
            <Sparkles />
            회의 분석{" "}
            <small>
              {work ||
                (m.final
                  ? "규칙 기반 정리 완료"
                  : m.transcripts.length
                    ? m.cursor + "/" + m.transcripts.length + "건 반영"
                    : "발언 대기")}
            </small>
          </h2>
          {m.transcripts.length > 0 && (
            <p className="mt-3">
              키워드로 추출한 내용입니다. 근거 ID를 눌러 원문과 대조하세요.
            </p>
          )}
          {!done && m.mode === "facilitator" && (
            <div>
              <button
                onClick={() =>
                  api(path + "/guide")
                    .then((r) => show(r.text))
                    .catch((e) => error(e.message))
                }
              >
                진행 상황 안내
              </button>
              {guide && (
                <GuideVoice
                  text={guide}
                  path={path}
                  melo={options.melo}
                  disabled={
                    busy ||
                    notice.playing ||
                    !!recording ||
                    m.status === "live" ||
                    !online
                  }
                  report={error}
                  active={say}
                />
              )}
            </div>
          )}
          {(done || m.mode !== "silent") && !!m.suggestions.length && (
            <div className="suggest">
              <strong>확인 필요</strong>
              {m.suggestions.map((s, i) => (
                <div key={i}>{s}</div>
              ))}
            </div>
          )}
          {groups.map(([label, g, rows]) =>
            !rows.length && label === "이전 결정" ? null : (
              <div key={label}>
                <h3>{label}</h3>
                {!rows.length && <p>기록된 내용이 없습니다.</p>}
                {rows.map((row) => (
                  <Item
                    key={row.id}
                    group={g}
                    row={row}
                    save={(body) =>
                      api(path + "/" + g + "/" + row.id, body, "PATCH")
                    }
                  />
                ))}
              </div>
            ),
          )}
        </section>
      </div>
    </>
  );
}
function App() {
  const [page, go] = useState(location.hash.slice(1)),
    [list, items] = useState<Meta[]>([]),
    [health, update] = useState<{
      ollama: boolean;
      whisper: boolean;
      device: string;
    }>(),
    [busy, block] = useState(false),
    [err, error] = useState("");
  function open(id: string) {
    if (!busy) {
      location.hash = id;
      go(id);
    }
  }
  useEffect(() => {
    const hash = () => {
      if (busy) location.hash = page;
      else go(location.hash.slice(1));
    };
    const guard = (e: BeforeUnloadEvent) => {
      if (busy) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("hashchange", hash);
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("beforeunload", guard);
    };
  }, [busy, page]);
  useEffect(() => {
    const reload = () => {
      api(base)
        .then((d) => {
          items(d);
          error("");
        })
        .catch(() => error("브라우저 저장 공간을 확인하세요."));
      api("/api/health")
        .then(update)
        .catch(() => update(undefined));
    };
    reload();
    const t = setInterval(reload, 15000);
    return () => clearInterval(t);
  }, [page]);
  return (
    <div className="shell">
      <nav>
        <div className="logo">
          <i>
            <AudioLines />
          </i>
          Echo Note
        </div>
        <button
          disabled={busy}
          className={!page ? "selected" : ""}
          onClick={() => open("")}
        >
          <Plus />새 회의
        </button>
        <button
          disabled={busy}
          className={page === "history" ? "selected" : ""}
          onClick={() => open("history")}
        >
          <History />
          회의 기록
        </button>
        {!!list.length && (
          <div className="recent">
            <p>최근 회의</p>
            {list.slice(0, 5).map((m) => (
              <button disabled={busy} key={m.id} onClick={() => open(m.id)}>
                <FileText />
                <span>{m.title}</span>
              </button>
            ))}
          </div>
        )}
        <footer>
          <strong>
            <Monitor />
            브라우저 처리
          </strong>
          {["Whisper Tiny", "규칙 기반 정리"].map((s, i) => {
            const ok = i ? health?.ollama : health?.whisper;
            return (
              <div key={s}>
                {s}
                <span className={ok ? "ok" : ""}>
                  {ok ? <Check /> : <Info />}
                  {!health
                    ? "확인 중"
                    : ok
                      ? i
                        ? "사용 가능"
                        : "지원"
                      : "확인 필요"}
                </span>
              </div>
            );
          })}
        </footer>
      </nav>
      <main>
        <header>
          <PanelLeft />내 워크스페이스 <ChevronRight />
          {!page ? "새 회의" : page === "history" ? "회의 기록" : "회의실"}
          <span>
            <ShieldCheck />
            기기 내 처리
          </span>
        </header>
        <div className="view">
          {err && <aside>{err}</aside>}
          {!page ? (
            <Setup open={open} />
          ) : page === "history" ? (
            <HistoryPage list={list} open={open} />
          ) : (
            <Workspace key={page} id={page} block={block} />
          )}
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
