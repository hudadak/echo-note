import asyncio, json
from pathlib import Path
from urllib.parse import urlsplit
from fastapi import (
    FastAPI,
    WebSocket,
    WebSocketDisconnect,
    HTTPException,
    Request,
    Response,
)
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from pydantic import ValidationError
import httpx
from . import audio, store, voice
from .diarization import assign
from .schema import Meeting, Setup, Agenda, Transcript, Strict, Text
from .analysis import analyze, refresh, normalize, HOST, MODEL, groups

app = FastAPI(docs_url=None, redoc_url=None)
hosts = ["127.0.0.1", "localhost", "testserver"]
app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)
peers = {}
jobs = {}
recorders = {}

base = "/api/meetings"
one = base + "/{id}"


def local(req):
    origin = req.headers.get("origin")
    return not origin or urlsplit(origin).netloc == req.headers.get("host")


@app.middleware("http")
async def guard(req: Request, next):
    if not local(req):
        return Response(status_code=403)
    res = await next(req)
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'"
    )
    res.headers["Cache-Control"] = (
        "no-store" if req.url.path.startswith("/api") else "private"
    )
    return res


@app.get("/api/health")
async def health():
    try:
        async with httpx.AsyncClient(trust_env=False, timeout=2) as c:
            models = (await c.get(HOST + "/api/tags")).json()["models"]
            available = any(x["name"].lower() == MODEL.lower() for x in models)
    except Exception:
        available = False
    return dict(
        ollama=available,
        whisper=(audio.path / "model.bin").is_file(),
        device=audio.device,
        loaded=audio.model is not None,
    )


async def emit(id, **data):
    for ws in list(peers.get(id, ())):
        try:
            await asyncio.wait_for(ws.send_json(data), 3)
        except (RuntimeError, TimeoutError, WebSocketDisconnect, OSError):
            peers[id].discard(ws)


async def commit(m):
    refresh(m)
    store.save(m)
    await emit(m.id, type="meeting_status", meeting=m.model_dump(mode="json"))
    return m


@app.post(base)
async def create(body: Setup):
    return await commit(
        Meeting(
            **body.model_dump(exclude={"agendas", "consent"}),
            agendas=[
                Agenda(id=f"agenda_{i:03}", title=t)
                for i, t in enumerate(dict.fromkeys(body.agendas), 1)
            ],
        )
    )


@app.get(base)
async def meetings():
    return [
        Meeting.model_validate_json(r[0]).model_dump(
            include={
                "id",
                "title",
                "status",
                "created_at",
                "participants",
                "agendas",
                "audio_ms",
            }
        )
        for r in store.query("SELECT body FROM meetings ORDER BY rowid DESC")
    ]


@app.get(one)
async def get(id: str):
    m = store.read(id)
    if not m:
        raise HTTPException(404, "회의를 찾을 수 없습니다.")
    return m


def launch(id):
    if id not in jobs or jobs[id].done():
        jobs[id] = asyncio.create_task(worker(id))


async def worker(id):
    try:
        await asyncio.sleep(0.5)
        while True:
            snap = await get(id)
            final = snap.status == "completed"
            if snap.mode == "silent" and not final:
                break
            if snap.final or not final and snap.cursor >= len(snap.transcripts):
                break
            if not snap.transcripts:
                break
            await emit(id, type="status", status="분석 중")
            try:
                result = await analyze(snap, final)
            except Exception as exc:
                now = await get(id)
                if now.status == "completed" and not final:
                    continue
                now.error = f"분석 실패 ({type(exc).__name__}) · Ollama, 모델 및 근거 형식을 확인하세요."
                await commit(now)
                break
            now = await get(id)
            if any(
                getattr(now, k) != getattr(snap, k)
                for k in ("agendas", "action_items", "decisions", "summary", "title")
            ):
                continue
            if not final and (now.status == "completed" or now.mode == "silent"):
                continue
            for k in (
                "agendas",
                "action_items",
                "decisions",
                "summary",
                "cursor",
                "final",
                "error",
            ):
                setattr(now, k, getattr(result, k))
            await commit(now)
    finally:
        jobs.pop(id, None)
        await emit(id, type="status", status="")


async def append(id, text, start, end, speaker="Unknown"):
    m = await get(id)
    if m.status == "completed":
        raise HTTPException(409, "종료된 회의입니다.")
    m.transcripts.append(
        Transcript(
            id=f"segment_{len(m.transcripts) + 1:03}",
            text=text,
            start_ms=start,
            end_ms=end,
            speaker=speaker,
        )
    )
    m.audio_ms = max(m.audio_ms, end)
    await commit(m)
    launch(id)
    return m


class Note(Strict):
    text: Text


@app.post(one + "/notes")
async def note(id: str, body: Note):
    m = await get(id)
    return await append(id, body.text, m.audio_ms, m.audio_ms, "직접 입력")


@app.post(one + "/retry")
async def retry(id: str):
    m = await get(id)
    if m.final or not m.transcripts:
        return m
    launch(id)
    return m


@app.get(one + "/guide")
async def guide(id: str):
    m = await get(id)
    if m.mode != "facilitator":
        raise HTTPException(409, "진행자 모드 전용입니다.")
    todo = [a for a in m.agendas if a.status != "RESOLVED"]
    todo.sort(key=lambda a: a.status != "IN_PROGRESS")
    return dict(
        text=f"안건 {len(m.agendas)}개 중 {len(m.agendas) - len(todo)}개 완료. "
        + (
            f"다음으로 “{todo[0].title}”의 결론을 확인해 주세요."
            if todo
            else "남은 안건이 없습니다."
        )
        + " "
        + " / ".join(x for x in m.suggestions if not x.startswith("안건 확인"))
    )


@app.get("/api/voice")
async def features():
    return {
        "melo": voice.configured("MELO"),
        "diarization": voice.configured("DIARIZATION"),
    }


@app.patch(one + "/transcripts/{segment}/speaker")
async def speaker(id: str, segment: str, body: Note):
    m = await get(id)
    row = next((r for r in m.transcripts if r.id == segment), None)
    if not row:
        raise HTTPException(404, "발언을 찾을 수 없습니다.")
    if len(body.text) > 50 or "\n" in body.text or "\r" in body.text:
        raise HTTPException(422, "이름은 한 줄, 50자 이내로 입력하세요.")
    row.speaker = body.text
    return await commit(m)


@app.post(one + "/tts")
async def speech(id: str, body: Note, approved: bool = False):
    m = await get(id)
    if (
        not approved
        or m.mode != "facilitator"
        or m.status not in ("paused", "ready")
        or recorders
    ):
        raise HTTPException(409, "녹음을 멈추고 진행자 모드에서 승인하세요.")
    if body.text != (await guide(id))["text"].strip():
        raise HTTPException(409, "최신 안내를 다시 확인하세요.")
    return Response(
        await voice.process("MELO", body.text.encode()), media_type="audio/wav"
    )


@app.post(one + "/diarize")
async def diarize(id: str, req: Request, approved: bool = False):
    m = await get(id)
    if not approved or m.status != "completed":
        raise HTTPException(409, "종료 후 화자 분리를 승인하세요.")
    size = m.audio_ms * 32
    if not 0 < size <= voice.limit or req.headers.get("content-length") != str(size):
        raise HTTPException(422, "회의 오디오 길이가 다르거나 30분을 초과했습니다.")
    turns = await voice.process("DIARIZATION", await req.body())
    m = await get(id)
    assign(m.transcripts, turns)
    return await commit(m)


@app.patch(one)
@app.patch(one + "/mode")
async def edit(id: str, body: dict):
    m = await get(id)
    if body.keys() - {"title", "mode", "participants"}:
        raise HTTPException(422, "허용되지 않는 필드")
    try:
        return await commit(Meeting(**{**m.model_dump(), **body}))
    except ValidationError:
        raise HTTPException(422, "입력값 확인 필요")


@app.patch(one + "/{group}/{item_id}")
async def update(id: str, group: str, item_id: str, body: dict):
    m = await get(id)
    field = group.replace("-", "_")
    if field not in [g[0] for g in groups.values()]:
        raise HTTPException(404)
    rows = getattr(m, field)
    row = next((x for x in rows if x.id == item_id), None)
    if not row:
        raise HTTPException(404)
    if {"id", "locked", "deadline"} & body.keys():
        raise HTTPException(422, "읽기 전용 필드")
    try:
        if "deadline_raw" in body:
            body["deadline"] = normalize(body["deadline_raw"])
        obj = type(row)(**{**row.model_dump(), **body, "locked": True})
        if set(obj.evidence_ids) - {t.id for t in m.transcripts}:
            raise ValueError()
    except (TypeError, ValueError):
        raise HTTPException(422, "근거 ID 또는 입력값을 확인하세요.")
    rows[rows.index(row)] = obj
    return await commit(m)


@app.get(one + "/export")
async def export(id: str, format: str = "json"):
    m = await get(id)
    md = format == "md"
    return Response(
        store.markdown(m) if md else m.model_dump_json(indent=2),
        media_type="text/markdown" if md else "application/json",
        headers={
            "Content-Disposition": f'attachment; filename="meeting-{id}.{"md" if md else "json"}"'
        },
    )


@app.post(one + "/start")
async def start(id: str):
    m = await get(id)
    if m.status == "completed" or id in recorders:
        raise HTTPException(409, "종료 또는 녹음 중입니다.")
    try:
        await asyncio.to_thread(audio.load)
    except Exception as e:
        raise HTTPException(
            503,
            f"Whisper 초기화 실패 ({type(e).__name__}) · 모델 경로와 CUDA를 확인하세요.",
        )
    m = await get(id)
    if m.status == "completed":
        raise HTTPException(409)
    m.status = "live"
    return await commit(m)


@app.post(one + "/stop")
async def stop(id: str):
    if id in recorders:
        raise HTTPException(409, "녹음 창에서 종료하세요.")
    m = await get(id)
    m.status = "completed"
    await commit(m)
    launch(id)
    return m


async def transcribe(id, q):
    while (chunk := await q.get()) is not None:
        start, end, x = chunk
        await emit(id, type="voice", status="전사 중")
        try:
            text = await asyncio.to_thread(audio.recognize, x)
            if text:
                await append(id, text, start, end)
        except Exception as e:
            await emit(
                id,
                type="error",
                message=f"전사 실패 ({type(e).__name__}) · {start // 1000}초 구간을 직접 입력하세요.",
            )
        finally:
            await emit(id, type="voice", status="")


@app.websocket("/ws/meetings/{id}")
async def stream(ws: WebSocket, id: str):
    if not local(ws) or not store.read(id):
        await ws.close(code=1008)
        return
    await ws.accept()
    peers.setdefault(id, set()).add(ws)
    m = await get(id)
    await ws.send_json(dict(type="meeting_status", meeting=m.model_dump(mode="json")))
    if id in jobs:
        await ws.send_json(dict(type="status", status="분석 중"))
    v = None
    q = asyncio.Queue(15)

    async def drain(finish=False):
        nonlocal v
        if v:
            if chunk := v.flush():
                await q.put(chunk)
            await q.put(None)
            await task
            m = await get(id)
            m.audio_ms = v.ms
            m.status = "completed" if finish else "paused"
            v = None
            recorders.pop(id, None)
            await commit(m)
            if finish:
                launch(id)

    try:
        while True:
            packet = await ws.receive()
            if packet["type"] == "websocket.disconnect":
                break
            data = packet.get("bytes")
            if data is not None:
                if not v or len(data) != 1024:
                    raise ValueError()
                if chunk := v.feed(data):
                    await q.put(chunk)
                continue
            cmd = json.loads(packet["text"])["type"]
            if cmd == "resume":
                m = await get(id)
                if id in recorders or m.status != "live" or audio.model is None:
                    raise ValueError()
                v = audio.Splitter(m.audio_ms)
                recorders[id] = ws
                task = asyncio.create_task(transcribe(id, q))
                await ws.send_json(dict(type="voice", status=""))
            elif cmd in ("pause", "stop") and v:
                await drain(cmd == "stop")
            else:
                raise ValueError()
    except (WebSocketDisconnect, ValueError, KeyError, TypeError):
        try:
            await ws.close(code=1008)
        except RuntimeError:
            pass
    finally:
        peers[id].discard(ws)
        await drain()


dist = Path(__file__).resolve().parents[1] / "frontend/dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
