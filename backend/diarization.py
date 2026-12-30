"""음성 시간과 가장 많이 겹치는 익명 화자만 배정한다."""

import json
import os
import sys


def acoustic_turns(rows, pcm, count):
    """Optional CPU baseline for clean, turn-taking speech. Abstain on ambiguous clips."""
    import numpy as np

    samples = np.frombuffer(pcm, "<i2").astype(np.float32) / 32768
    hz = np.linspace(0, 8000, 257)
    edges = 700 * (np.geomspace(1 + 90 / 700, 1 + 6000 / 700, 28) - 1)
    bands = np.array([np.maximum(0, np.minimum((hz - l) / (c - l), (r - hz) / (r - c)))
                      for l, c, r in zip(edges, edges[1:], edges[2:])])
    dct = np.cos(np.pi / 26 * np.outer(np.arange(1, 14), np.arange(26) + .5))
    clips, vectors = [], []
    for row in rows:
        x = samples[row.start_ms * 16:row.end_ms * 16]
        if len(x) < 16000 or row.speaker != "Unknown":
            continue
        frames = np.lib.stride_tricks.sliding_window_view(x, 400)[::160]
        energy = (frames ** 2).mean(1)
        frames = frames[energy > max(1e-6, np.percentile(energy, 90) * .05)]
        if len(frames) < 60:
            continue
        power = abs(np.fft.rfft(frames * np.hanning(400), n=512)) ** 2
        features = np.log(1e-8 + power @ bands.T) @ dct.T
        vectors.append(np.r_[features.mean(0), features.std(0)])
        clips.append(row)
    if len(clips) < count * 2:
        return []
    x = np.array(vectors)
    centers = [x[0]]
    for _ in range(count - 1):
        distances = np.linalg.norm(x[:, None] - centers, axis=2)
        centers.append(x[distances.min(1).argmax()])
    for _ in range(15):
        distances = np.linalg.norm(x[:, None] - centers, axis=2)
        labels = distances.argmin(1)
        if len(set(labels)) < count:
            return []
        centers = [x[labels == i].mean(0) for i in range(count)]
    turns = []
    for row, label, dist in zip(clips, labels, distances):
        if dist[label] < .75 * np.sort(dist)[1] and (labels == label).sum() >= 2:
            turns.append((row.start_ms, row.end_ms, f"화자 {label + 1}"))
    return turns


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
