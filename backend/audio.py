import os, time, logging
from threading import Lock
from collections import deque
from pathlib import Path
import sys

if os.name == "nt":
    # CTranslate2 loads CUDA DLLs dynamically from the process PATH.
    vendor = Path(sys.prefix) / "Lib/site-packages/nvidia"
    folders = [str(d) for d in vendor.glob("*/bin") if d.is_dir()]
    if folders:
        os.environ["PATH"] = os.pathsep.join(folders + [os.environ.get("PATH", "")])
import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
from faster_whisper import WhisperModel
from faster_whisper.vad import get_vad_model

path = Path(os.getenv("WHISPER_PATH", "models/turbo"))
if (
    str(path).replace(chr(92), "/") == "models/turbo"
    and not (path / "model.bin").exists()
):
    cache = (
        Path.home()
        / ".cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots"
    )
    for candidate in sorted(cache.glob("*")):
        if all(
            (candidate / f).is_file()
            for f in ("model.bin", "tokenizer.json", "config.json")
        ):
            path = candidate
            break
device = os.getenv("STT_DEVICE", "cuda")
compute = os.getenv("STT_COMPUTE", "int8_float16")
threshold = float(os.getenv("VAD_THRESHOLD", "0.5"))
lock = Lock()
model = None


def load():
    global model
    with lock:
        if model is None:
            if not (path / "model.bin").is_file():
                raise FileNotFoundError("WHISPER_PATH")
            model = WhisperModel(
                str(path.resolve()),
                device=device,
                compute_type=compute,
                local_files_only=True,
                cpu_threads=3 if device == "cpu" else 0,
            )
        get_vad_model()


def recognize(samples, language="ko"):
    samples = np.asarray(samples, dtype=np.float32)
    if not samples.size or np.max(np.abs(samples)) < 1.0 / 32768:
        return ""
    load()
    with lock:
        start = time.monotonic()
        segments, _ = model.transcribe(
            samples,
            language=language,
            beam_size=1,
            condition_on_previous_text=False,
            temperature=0.0,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        elapsed = time.monotonic() - start
        logging.getLogger("uvicorn.error").info(
            "STT %.2f s, RTF %.3f", elapsed, elapsed * 16000 / len(samples)
        )
        return text


class Splitter:
    # faster-whisper 1.2.1 packaged Silero v6. Keep recurrent state per stream.
    def __init__(self, ms=0):
        self.ms = ms
        self.session = get_vad_model().session
        self.reset()

    def reset(self):
        self.h = np.zeros((1, 1, 128), np.float32)
        self.c = self.h.copy()
        self.context = np.zeros(64, np.float32)
        self.lead = deque(maxlen=7)
        self.frames = []
        self.quiet = self.voiced = 0

    def feed(self, data):
        x = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768
        if len(x) != 512:
            raise ValueError("512 samples required")
        self.ms += 32
        out, self.h, self.c = self.session.run(
            None, {"input": np.r_[self.context, x][None, :], "h": self.h, "c": self.c}
        )
        self.context = x[-64:]
        if out.item() >= threshold:
            self.quiet = 0
            self.voiced += 1
            if not self.frames:
                self.frames.extend(self.lead)
        elif not self.frames:
            self.lead.append(x)
            return
        else:
            self.quiet += 1
        self.frames.append(x)
        if self.quiet >= 16 or len(self.frames) >= 469:
            return self.flush()

    def flush(self):
        chunk = None
        if self.voiced >= 4:
            chunk = (
                self.ms - 32 * len(self.frames),
                self.ms,
                np.concatenate(self.frames),
            )
        self.reset()
        return chunk
