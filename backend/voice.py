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
    if key == "WINDOWS":
        if os.name != "nt":
            return False
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                    r"SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_koKR_HeamiM"):
                return True
        except OSError:
            return False
    return (key == "DIARIZATION"
            and Path(os.environ.get("DIARIZATION_PYTHON", "")).is_file()
            and bool(os.environ.get("DIARIZATION_MODEL"))
            and Path(os.environ["DIARIZATION_MODEL"]).exists())


def run(key, data):
    diarize = key == "DIARIZATION"
    script = Path(__file__).with_name("diarization.py")
    with tempfile.TemporaryDirectory() as folder:
        output = Path(folder) / ("turns.json" if diarize else "voice.wav")
        if key == "WINDOWS":
            cmd = ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                   r"""
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new()
$message = [Console]::In.ReadToEnd()
$voice = New-Object -ComObject SAPI.SpVoice
$token = New-Object -ComObject SAPI.SpObjectToken
$token.SetId('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_koKR_HeamiM')
$voice.Voice = $token
$stream = New-Object -ComObject SAPI.SpFileStream
$stream.Open($env:ECHO_OUTPUT, 3)
try {
    $voice.AudioOutputStream = $stream
    [void]$voice.Speak($message, 16)
} finally { $stream.Close() }
"""]
        else:
            cmd = [os.environ[key + "_PYTHON"], str(script), str(output)]
        subprocess.run(
            cmd,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            input=data,
            timeout=900 if diarize else 120,
            check=True,
            env={
                **os.environ,
                "ECHO_OUTPUT": str(output),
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
