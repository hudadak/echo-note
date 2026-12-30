/// <reference types="vite/client" />
import {useState} from "react";
import {AudioLines, Download, Plus} from "lucide-react";
import type {Info} from "./types";

export const browserOnly = import.meta.env.MODE === "pages";
const prefix="echo-note.v1.";
type Local = Info & {notes:string; decisions:string; tasks:string; summary:string};
function read(id:string):Local|null {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  return JSON.parse(localStorage.getItem(prefix+id) || "null");
}
export function saved():Local[]{
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
    .map(k=>read(k.slice(prefix.length))).filter((m):m is Local=>!!m)
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
export function createLocal(title:string,participants:string[],topics:string[]){
  const id=crypto.randomUUID();
  const m:Local={id,title,participants,created_at:new Date().toISOString(),status:"live",
    audio_ms:0,notes:"",decisions:"",tasks:"",summary:"",
    agendas:topics.map((title,i)=>({title,id:String(i),locked:false,evidence_ids:[],status:"NOT_DISCUSSED"}))};
  localStorage.setItem(prefix+id,JSON.stringify(m));
  return id;
}
export function LocalAI(){
  return <section className="modes">
    <div className="banner"><h2><AudioLines/>Echo Note 웹 버전</h2></div>
    <div className="stack" style={{padding:24}}>
      <p>안건을 정하고 결정 사항과 업무를 직접 기록하세요. 회의록은 이 브라우저에 저장되며 Markdown과 JSON으로 내보낼 수 있습니다.</p>
      <strong>실시간 자막과 AI 분석이 필요하신가요?</strong>
      <p>Whisper와 Qwen은 내 PC에서 실행됩니다. Echo Note 서버를 실행한 컴퓨터에서 아래 링크를 여세요. 웹 버전의 기록은 자동 전송되지 않습니다.</p>
      <a className="primary" rel="noreferrer" href="http://127.0.0.1:8002/">로컬 AI 회의실 열기 ↗</a>
      <a rel="noreferrer" href="https://github.com/hudadak/echo-note/tree/feature/llm-agent#readme">설치 및 실행 안내 ↗</a>
    </div>
  </section>
}
const fields={notes:"회의 메모",decisions:"결정 사항",tasks:"업무 · 담당자 · 기한",summary:"회의 요약"};
export function BrowserMeeting({id,open}:{id:string;open:(id:string)=>void}){
  const [m,set]=useState(()=>read(id));
  const [err,fail]=useState(false);
  if(!m)return <button onClick={()=>open("history")}>이 브라우저의 회의 기록 열기</button>;
  const meeting=m;
  function update(change:Partial<Local>){
    const next={...meeting,...change};
    set(next);
    try{localStorage.setItem(prefix+id,JSON.stringify(next));fail(false)}catch{fail(true)}
  }
  const done=m.status==="completed";
  const labels={NOT_DISCUSSED:"미논의",IN_PROGRESS:"논의 중",RESOLVED:"완료"};
  const keys=Object.keys(fields) as (keyof typeof fields)[];
  function download(format:string){
    const md=["# "+meeting.title,meeting.created_at,meeting.participants.join(", "),"## 안건",
      ...meeting.agendas.map(a=>"- "+a.title+" · "+labels[a.status]),
      ...keys.map(k=>"## "+fields[k]+"\n\n"+meeting[k])].join("\n\n");
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([format==="md"?md:JSON.stringify(meeting,null,2)],{type:"application/octet-stream"}));
    a.download="Echo-Note-"+id+"."+format;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  return <>
    <div className="heading"><div><p>{done?"회의 종료":"직접 기록 중"} · {m.participants.join(", ")}</p><h1>{m.title}</h1></div>
      <div className="row">{["md","json"].map(f=><button key={f} onClick={()=>download(f)}><Download/>{f.toUpperCase()}</button>)}
      <button className="primary" onClick={()=>update({status:done?"live":"completed"})}>{done?"다시 열기":"회의 종료"}</button></div>
    </div>
    <p role="status">{err?"저장에 실패했습니다. 파일로 내보내세요.":"이 브라우저에 자동 저장됨"}</p>
    <div className="columns" style={{marginTop:16}}>
      <section><h2>회의록</h2>{keys.map(k=><label key={k}>{fields[k]}
        <textarea rows={k==="notes"?7:3} style={{width:"100%",border:"1px solid #cbd9da",borderRadius:10,padding:12,marginTop:8,fontWeight:400}}
          value={m[k]} onChange={e=>update({[k]:e.target.value})}/>
      </label>)}</section>
      <section><h2>안건 진행 {m.agendas.filter(a=>a.status==="RESOLVED").length}/{m.agendas.length}</h2>
      {m.agendas.map((a,i)=><label key={a.id}>{a.title}
        <select value={a.status} onChange={e=>update({agendas:m.agendas.map((r,j)=>i===j?{...r,status:e.target.value as typeof a.status}:r)})}>
          {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>)}
      <form className="line" onSubmit={e=>{e.preventDefault();const title=String(new FormData(e.currentTarget).get("topic")).trim();
        if(title){update({agendas:[...m.agendas,{id:crypto.randomUUID(),title,status:"NOT_DISCUSSED",locked:false,evidence_ids:[]}]});e.currentTarget.reset();}}}>
        <input name="topic" placeholder="안건 추가" required/><button aria-label="안건 추가"><Plus/></button>
      </form>
      <button style={{marginTop:24}} onClick={()=>{if(confirm("이 브라우저에서 회의록을 삭제할까요?")){localStorage.removeItem(prefix+id);open("history");}}}>회의록 삭제</button>
      </section>
    </div>
  </>
}
