"""별도 환경에서 한국어 안내 음성을 합성한다."""

import sys
from melo.api import TTS

if __name__ == "__main__":
    text = sys.stdin.buffer.read().decode("utf-8")
    engine = TTS(language="KR", device="cpu")
    engine.tts_to_file(text, engine.hps.data.spk2id["KR"], sys.argv[1])
