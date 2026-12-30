"""Run locally before a demo. Report runtimes, never print meeting data."""

import ctypes, platform, subprocess, asyncio, time
from dotenv import load_dotenv

load_dotenv()
import ctranslate2, httpx
import numpy as np
from . import audio
from .analysis import HOST, MODEL, analyze
from .schema import Meeting, Transcript, Agenda


async def main():
    print("CTranslate2 CUDA devices", ctranslate2.get_cuda_device_count())
    if audio.device == "cuda":
        if platform.system() == "Windows":
            for dll in ["cublas64_12.dll", "cublasLt64_12.dll", "cudnn64_9.dll"]:
                try:
                    ctypes.WinDLL(dll)
                except OSError:
                    print("check PATH:", dll)
                else:
                    print("OK", dll)
        subprocess.run(["nvidia-smi"], check=False)
    print("Silero silence:", audio.Splitter().feed(bytes(1024)) is None)
    print("loading", audio.path, audio.device, audio.compute, flush=True)
    audio.load()
    # Force lazy CUDA libraries to load.
    audio.recognize(np.full(16000, 0.001, np.float32))
    print("Whisper inference returned")
    with httpx.Client(trust_env=False) as client:
        tags = client.get(HOST + "/api/tags").json()["models"]
        if MODEL.lower() not in [x["name"].lower() for x in tags]:
            raise RuntimeError("ollama pull " + MODEL)
    sample = Meeting(
        title="설치 점검",
        mode="assistant",
        participants=["지민"],
        agendas=[Agenda(id="agenda_001", title="프레임워크")],
        transcripts=[
            Transcript(
                id="segment_001",
                start_ms=0,
                end_ms=0,
                text="프론트엔드 프레임워크는 React로 확정했습니다. 지민이 오늘 오후 5시까지 발표 자료를 제작하기로 했습니다.",
            )
        ],
    )
    now = time.monotonic()
    result = await analyze(sample, True)
    print("Ollama validated response", round(time.monotonic() - now, 2), "s")
    checks = {
        "summary": any(s.text.strip() and s.evidence_ids == ["segment_001"]
                       for s in result.summary),
        "decision": any("react" in d.value.casefold() and d.status == "confirmed"
                        and "segment_001" in d.evidence_ids for d in result.decisions),
        "action": any(
            "발표자료" in a.task.replace(" ", "") and a.assignee == "지민"
            and (a.deadline_raw or "").removesuffix("까지") == "오늘 오후 5시"
            and a.deadline is None and "segment_001" in a.evidence_ids
            for a in result.action_items
        ),
    }
    print("Sample checks", checks)
    if not all(checks.values()):
        raise ValueError("진단 예문 추출 실패: " + ", ".join(k for k, ok in checks.items() if not ok))
    if audio.device == "cuda":
        subprocess.run(["nvidia-smi"], check=False)


if __name__ == "__main__":
    asyncio.run(main())
