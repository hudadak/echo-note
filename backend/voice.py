import asyncio
import json
import os
import subprocess
import tempfile
from pathlib import Path
from fastapi import HTTPException

limit = 30 * 60 * 32000
lock = asyncio.Lock()


def configured(key):
    return Path(os.environ.get(key + "_PYTHON", "")).is_file() and (
        key != "DIARIZATION"
        or Path(os.environ.get("DIARIZATION_MODEL", "")).exists()
        and bool(os.environ.get("DIARIZATION_MODEL"))
    )


def run(key, data):
    diarize = key == "DIARIZATION"
    script = Path(__file__).with_name("diarization.py" if diarize else "tts.py")
    with tempfile.TemporaryDirectory() as folder:
        output = Path(folder) / ("turns.json" if diarize else "voice.wav")
        subprocess.run(
            [os.environ[key + "_PYTHON"], str(script), str(output)],
            input=data,
            timeout=900 if diarize else 120,
            check=True,
            env={
                **os.environ,
                "HF_HUB_OFFLINE": "1",
                "TRANSFORMERS_OFFLINE": "1",
                "PYANNOTE_METRICS_ENABLED": "0",
            },
        )
        return (
            json.loads(output.read_text(encoding="utf8"))
            if diarize
            else output.read_bytes()
        )


async def process(key, data):
    if not configured(key):
        raise HTTPException(503, "선택 모델 경로를 확인하세요.")
    if lock.locked():
        raise HTTPException(409, "다른 음성 작업이 진행 중입니다.")
    async with lock:
        try:
            return await asyncio.to_thread(run, key, data)
        except (OSError, ValueError, subprocess.SubprocessError):
            raise HTTPException(
                503, "음성 모델 실행 실패. 로컬 모델과 전용 환경을 확인하세요."
            )
