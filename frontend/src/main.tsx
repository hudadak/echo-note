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
import { audioInput, type FilePlayback } from "./audio";
import { Questions, Speaker, VoiceGuide } from "./MeetingTools";
import { browserOnly, BrowserMeeting, createLocal, saved, LocalAI } from "./pages";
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
    desc: "요청하면 진행 상황과 다음 안건을 안내해요.",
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
async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const r = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok)
    throw Error(
      typeof d.detail === "string" ? d.detail : "입력값을 확인하세요.",
    );
  return d;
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
      if (browserOnly) {
        open(createLocal(title.trim(), values(), agenda.map(t=>t.trim()).filter(Boolean)));
        return;
      }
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
          {browserOnly ? <LocalAI/> : <section className="modes">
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
          </section>}
          <div className="consent">
            <label>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => agree(e.target.checked)}
              />
              {browserOnly ? "이 브라우저에 회의록을 저장합니다." : "모든 참여자가 녹음 및 AI 분석에 동의했습니다."}
            </label>
            <button
              className="primary wide"
              disabled={busy || !title.trim() || !consent}
              onClick={create}
            >
              {browserOnly ? <FileText/> : <Mic />}
              회의 시작
              <ArrowRight />
            </button>
            <p>
              <LockKeyhole />
              {browserOnly ? "브라우저 데이터를 지우기 전에 파일로 내보내세요." : "원음은 저장하지 않습니다. 회의록은 이 기기에 저장되며 앱 내 삭제는 지원하지 않습니다."}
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
      {"task" in row && row.deadline_history?.map((h,i)=>
        <p key={i}>기한 변경 · {h.previous} → {h.current}</p>)}
      {"task" in row && row.proposed_deadline && <p>변경 제안 · {row.proposed_deadline} (미확정)</p>}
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
    mic = useRef<Awaited<ReturnType<typeof audioInput>> | null>(null),
    tail = useRef<HTMLDivElement>(null);
  const [playback, choose] = useState<FilePlayback | null>(null);
  const [elapsed, progress] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const [devices, listDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, selectDevice] = useState("");
  const [features, feature] = useState({windows:false,diarization:false});
  const [reading, read] = useState(false);
  const [notify, alerts] = useState(true);
  const [retain, keep] = useState(false);
  const [count, speakers] = useState(2);
  const frames = useRef<ArrayBuffer[]>([]);
  const [grouping, group] = useState(false);
  useEffect(()=>{
    api("/api/voice").then(feature).catch(()=>{});
    const media=navigator.mediaDevices;
    const scan=()=>media?.enumerateDevices().then(ds=>listDevices(ds.filter(d=>d.kind==="audioinput"))).catch(()=>{});
    scan();
    media?.addEventListener("devicechange",scan);
    return ()=>media?.removeEventListener("devicechange",scan);
  },[recording]);
  async function labelAudio(){
    group(true); error("");
    try {
      const r=await fetch(path+"/diarize?approved=true&speakers="+count,{
        method:"POST",body:new Blob(frames.current)
      });
      if(!r.ok) throw Error((await r.json()).detail);
      frames.current=[];keep(false);
    }catch(e){error((e as Error).message);}
    finally{group(false);}
  }
  useEffect(() => {
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/ws/meetings/" +
        id,
    );
    socket.current = ws;
    ws.onopen = () => connect(true);
    ws.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.meeting) {
        set(data.meeting);
        if (["paused", "completed"].includes(data.meeting.status)) wait(false);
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
    wait(true);
    error("");
    try {
      let collecting = retain;
      mic.current = await audioInput(
        socket.current!,
        () => api(path + "/start", {}),
        () => {
          error("입력 장치 또는 서버 연결을 확인하세요.");
          void stop("pause");
        },
        meter,
        playback,
        progress,
        () => void stop("stop"),
        device,
        data=>{
          if(!collecting) return;
          if(frames.current.length>=56250){
            collecting=false;
            frames.current=[];
            keep(false);
            error("화자 구분용 30분 한도 초과 · 직접 지정하세요.");
            return;
          }
          frames.current.push(data);
        },
      );
      record(mic.current.name || "기본 마이크");
    } catch (e) {
      const cause = (e as Error).name;
      error(playback ? "파일 재생 실패 · " + (e as Error).message :
        cause==="NotAllowedError" ? "브라우저에서 마이크 권한을 허용하세요." :
        cause==="NotFoundError" ? "마이크가 없습니다. 음성 파일 또는 직접 입력을 사용하세요." :
        "마이크 연결 실패 · "+(e as Error).message);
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
            {done ? (m.final ? "최종 회의록" : "회의록 초안") : names[m.status]} · {fmt(m.created_at)} ·{" "}
            {m.participants.join(", ") || "참여자 미등록"}
          </p>
          <h1>{m.title}</h1>
        </div>
        {done ? (
          <div className="row">
            {m.final && (m.reviewed ? <small>검토 완료</small> :
              <button className="primary" disabled={!online || grouping}
                onClick={()=>api(path+"/review",{}).catch(e=>error(e.message))}>검토 완료로 표시</button>)}
            {["md", "json"].map((f) => (
              <a key={f} href={path + "/export?format=" + f}>
                <Download />
                {!m.final && "초안 "}{f.toUpperCase()}
              </a>
            ))}
          </div>
        ) : (
          <select
            aria-label="AI 참여 모드"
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
      {!done && (
        <div className="controls">
          {!recording && (
            <>
              <input hidden type="file" accept="audio/*,.mp3,.wav,.m4a" ref={picker}
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    choose({file, offset: 0});
                    progress(0);
                    error("");
                  }
                  e.target.value = "";
                }} />
              <button disabled={busy} onClick={() => playback ? choose(null) : picker.current?.click()}>
                {playback ? "마이크로 전환" : "음성 파일 선택"}
              </button>
              {!playback && devices.length>0 && <select aria-label="마이크 장치" disabled={busy} value={device} onChange={e=>selectDevice(e.target.value)}>
                <option value="">기본 마이크</option>
                {devices.filter(d=>d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label || "입력 장치 "+(i+1)}</option>)}
              </select>}
            </>
          )}
          {recording ? (
            <>
              <Mic />
              <div className="device" title={recording}>
                {playback ? "재생 중" : "듣는 중"} · {recording}
              </div>
              <meter value={level} max={100} />
            </>
          ) : (
            <>
              <MicOff />
              <div className="device" title={playback?.file.name}>
                {busy ? "음성 처리 중…" : playback?.file.name ?? (devices.length?"마이크 대기":"입력 장치 미확인")}
              </div>
            </>
          )}
          {playback?.buffer && <small>{duration(elapsed * 1000)} / {duration(playback.buffer.duration * 1000)}</small>}
          <span>{stt}</span>
          <button
            className="primary"
            disabled={!online || busy || (reading && !recording)}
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
                {playback ? (elapsed ? "이어 재생" : "재생 및 분석") : m.status === "paused" ? "녹음 재개" : "녹음 시작"}
              </>
            )}
          </button>
          <button disabled={busy || !online} onClick={() => stop("stop")}>
            <Square />
            회의 종료
          </button>
        </div>
      )}
      {!done && !recording && !busy && m.audio_ms===0 && <label className="option-line">
        <input type="checkbox" checked={retain} onChange={e=>{keep(e.target.checked);frames.current=[];}}/>
        화자 구분용 음성 임시 보관에 동의합니다 (이 화면의 메모리에서만 최대 30분)
      </label>}
      {done && retain && frames.current.length>0 && <div className="controls">
        <select aria-label="화자 수" value={count} onChange={e=>speakers(Number(e.target.value))}>
          {features.diarization && <option value={0}>로컬 pyannote</option>}
          {[2,3,4,5,6].map(n=><option key={n} value={n}>화자 {n}명</option>)}
        </select>
        <button disabled={grouping} onClick={labelAudio}>{grouping?"화자 구분 중…":"승인하고 화자 구분"}</button>
        <button disabled={grouping} onClick={()=>{frames.current=[];keep(false);}}>임시 음성 비우기</button>
        <p>실험 기능 · 음색에 따른 추정입니다. 발언에서 이름을 직접 확인하세요.</p>
      </div>}
      {!done && playback && <p role="status">파일이 끝나면 회의가 자동 종료됩니다. 일시정지한 뒤 이 화면에서 이어 재생할 수 있습니다.</p>}
      {err && <aside role="alert">{err}</aside>}
      {done && work && !m.final && (
        <aside role="status">마지막 발언까지 검토하고 있습니다. 최종 분석 완료 후 내려받으세요.</aside>
      )}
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
                  {duration(t.start_ms)} – {duration(t.end_ms)}{" · "}
                  {t.id}
                </p>
                <Speaker row={t} path={path} names={m.participants}/>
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
                  ? "최종 분석 완료"
                  : m.transcripts.length
                    ? m.cursor + "/" + m.transcripts.length + "건 반영"
                    : "발언 대기")}
            </small>
          </h2>
          {m.transcripts.length > 0 && (
            <p className="mt-3">AI가 발언을 잘못 해석할 수 있습니다. 근거 ID를 눌러 원문과 대조하세요.</p>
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
              <VoiceGuide m={m} path={path} enabled={features.windows}
                playback={!!playback && !!recording}
                disabled={busy || !online || (!playback && (!!recording || m.status==="live"))} active={read}/>
              {guide}
            </div>
          )}
          {!!m.transcripts.length && <Questions path={path} rows={m.transcripts}/>}
          {!done && m.mode!=="silent" && <label className="option-line">
            <input type="checkbox" checked={notify} onChange={e=>alerts(e.target.checked)}/> 확인 제안 표시
          </label>}
          {(done || (notify && m.mode !== "silent")) && !!m.suggestions.length && (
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
      if(browserOnly) {
        try {items(saved());} catch {error("브라우저 저장소를 확인하세요.");}
        return;
      }
      api(base)
        .then((d) => {
          items(d);
          error("");
        })
        .catch(() => error("서버 연결을 확인하세요."));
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
            로컬 AI 상태
          </strong>
          {browserOnly ? <a href="http://127.0.0.1:8002/" rel="noreferrer">내 PC에서 AI 열기 ↗</a> : ["Whisper", "Ollama"].map((s, i) => {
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
                        ? "모델 설치됨"
                        : "파일 확인"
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
            {browserOnly ? "브라우저 저장" : "로컬 전용"}
          </span>
        </header>
        <div className="view">
          {err && <aside>{err}</aside>}
          {!page ? (
            <Setup open={open} />
          ) : page === "history" ? (
            <HistoryPage list={list} open={open} />
          ) : browserOnly ? (
            <BrowserMeeting key={page} id={page} open={open}/>
          ) : (
            <Workspace key={page} id={page} block={block} />
          )}
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
