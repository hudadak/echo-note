"""음성 시간과 가장 많이 겹치는 익명 화자만 배정한다."""

import json
import os
import sys


def assign(rows, turns):
    for row in rows:
        if row.speaker != "Unknown" or row.start_ms >= row.end_ms:
            continue
        scores = {}
        for start, end, label in turns:
            overlap = min(row.end_ms, end) - max(row.start_ms, start)
            if overlap > 0:
                scores[label] = scores.get(label, 0) + overlap
        if scores:
            row.speaker = max(scores, key=scores.get)


if __name__ == "__main__":
    import torch
    from pyannote.audio import Pipeline

    samples = torch.frombuffer(bytearray(sys.stdin.buffer.read()), dtype=torch.int16)
    model = Pipeline.from_pretrained(os.environ["DIARIZATION_MODEL"])
    result = model(
        {"waveform": samples.float().unsqueeze(0) / 32768, "sample_rate": 16000}
    )
    turns = [
        (round(s.start * 1000), round(s.end * 1000), label)
        for s, _, label in result.speaker_diarization.itertracks(yield_label=True)
    ]
    with open(sys.argv[1], "w", encoding="utf8") as f:
        json.dump(turns, f)
