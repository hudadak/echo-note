import { useEffect, useRef, useState } from "react";
import type { Meeting, Transcript } from "./types";

export function Speaker({row, path, names}: {row: Transcript; path: string; names: string[]}) {
  const [editing, edit] = useState(false);
  const [error, fail] = useState("");
  if (!editing) return <button className="speaker" title="화자 지정" onClick={() => edit(true)}>
    {row.speaker === "Unknown" ? "화자 지정" : row.speaker}
  </button>;
  return <form className="line" onSubmit={async e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = data.get("speaker");
    try {
      const r = await fetch(path + "/transcripts/" + row.id + "/speaker?group="+data.has("group"), {
        method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({text})
      });
      if (!r.ok) throw Error();
      edit(false);
    } catch { fail("화자 저장 실패"); }
  }}>
    <input aria-label="화자 이름" list={"names-"+row.id} name="speaker" required maxLength={50}
      defaultValue={row.speaker === "Unknown" ? "" : row.speaker} />
    <datalist id={"names-"+row.id}>{[...names,"Unknown"].map(n=><option key={n} value={n}/>)}</datalist>
    {/^(화자 |SPEAKER_)/.test(row.speaker) && <label className="option-line">
      <input type="checkbox" name="group"/> 같은 라벨 전체
    </label>}
    <button>저장</button><button type="button" onClick={()=>edit(false)}>취소</button>{error}
  </form>;
}

export function Questions({path, rows}: {path: string; rows: Transcript[]}) {
  const [ids, set] = useState<string[]>([]);
  const [message, report] = useState("");
  const [busy, wait] = useState(false);
  return <details className="meeting-tools">
    <summary>회의에 질문하기 · 근거 원문</summary>
    <form className="line" onSubmit={async e=>{
      e.preventDefault();
      const text = new FormData(e.currentTarget).get("question");
      wait(true); set([]); report("로컬 AI가 근거를 찾고 있습니다.");
      try {
        const r = await fetch(path+"/ask",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({text})});
        const result = await r.json();
        if (!r.ok) throw Error(typeof result.detail==="string"? result.detail:"질문을 확인하세요.");
        set(result.ids);
        report(result.ids.length ? "관련 발언을 눌러 원문을 확인하세요." : "관련 발언을 찾지 못했습니다.");
      } catch (e) {report((e as Error).message);}
      finally {wait(false);}
    }}>
      <input required maxLength={500} name="question" aria-label="회의 질문" placeholder="담당자는 누구인가요?" />
      <button disabled={busy}>질문</button>
    </form>
    <p role="status">{message}</p>
    {ids.map(id=><button className="quote" key={id} onClick={()=>document.getElementById(id)?.scrollIntoView({block:"center"})}>
      {id} · {rows.find(t=>t.id===id)?.text}
    </button>)}
  </details>;
}

export function VoiceGuide({m,path,enabled,disabled,active,playback}: {
  m: Meeting; path: string; enabled: boolean; disabled: boolean; active:(v:boolean)=>void; playback:boolean;
}) {
  const [auto, toggle] = useState(false);
  const [agreed, consent] = useState(false);
  const [status, report] = useState("");
  const [playing, set] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const current = useRef<AbortController | null>(null);
  const last = useRef("");
  function stop(){
    current.current?.abort();
    current.current=null;
    if(audio.current) void audio.current.close();
    audio.current=null;
    set(false); active(false);
  }
  useEffect(()=>()=>stop(),[path,disabled,agreed]);
  async function speak(){
    if(disabled || current.current || !agreed) return;
    const c=new AbortController();
    current.current=c;
    set(true); active(true); report("음성 준비 중…");
    try {
      const ctx=audio.current ?? new AudioContext();
      audio.current=ctx;
      await ctx.resume();
      const g=await fetch(path+"/guide",{signal:c.signal});
      if(!g.ok) throw Error("진행 상황을 확인하세요.");
      const text=(await g.json()).text.trim();
      const r=await fetch(path+"/tts?approved=true&playback="+playback,{method:"POST",signal:c.signal,
        headers:{"Content-Type":"application/json"},body:JSON.stringify({text})});
      if(!r.ok) throw Error((await r.json()).detail);
      const buffer=await ctx.decodeAudioData(await r.arrayBuffer());
      if(c.signal.aborted) return;
      const src=ctx.createBufferSource();
      src.buffer=buffer;
      src.connect(ctx.destination);
      src.onended=()=>{if(!c.signal.aborted){report("");stop();}};
      src.start(); report(text);
    } catch(e){if(!c.signal.aborted){report((e as Error).message);stop();}}
  }
  const important=m.suggestions.filter(s=>!s.startsWith("안건 확인")).join("|");
  useEffect(()=>{
    if(auto && agreed && !disabled && important && important!==last.current && !playing) {
      last.current=important;
      void speak();
    }
    if(!important) last.current="";
  },[auto,agreed,disabled,important,playing]);
  if(!enabled) return <p>로컬 한국어 음성을 사용할 수 없습니다.</p>;
  return <div className="meeting-tools">
    <label><input type="checkbox" checked={agreed} onChange={e=>{
      consent(e.target.checked);
      if(!e.target.checked){toggle(false);stop();report("");}
    }}/> 참여자 동의 후 음성 안내 허용</label>
    {agreed && <>
      <label><input type="checkbox" checked={auto} onChange={e=>{
        toggle(e.target.checked);
        if(!e.target.checked){stop();report("");}
      }}/> 새 누락·충돌 자동 안내 (마이크 사용 시 일시정지 후)</label>
      {playing ? <button onClick={()=>{toggle(false);stop();report("");}}>음성 즉시 중지</button>
        : <button disabled={disabled} onClick={speak}>{disabled?"일시정지 후 안내 가능":"승인하고 읽기"}</button>}
    </>}
    <p role="status">{status}</p>
  </div>;
}
