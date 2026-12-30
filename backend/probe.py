"""Local end-to-end smoke check. No microphone or external services."""

import asyncio, json, sys, time
from pathlib import Path
import numpy as np
import httpx, websockets
from faster_whisper.audio import decode_audio


async def run(path):
    # Run against an already-started instance. Audio is never stored by the server.
    x = decode_audio(path)
    pcm = (
        np.pad(x, (0, 16000 + (-(len(x) + 16000)) % 512)).clip(-1, 1) * 32767
    ).astype("<i2")
    async with httpx.AsyncClient(
        base_url="http://127.0.0.1:8000/api/meetings/", trust_env=False, timeout=240
    ) as client:
        r = await client.post(
            "http://127.0.0.1:8000/api/meetings",
            json={"title": "로컬 음성 시험", "consent": True},
        )
        r.raise_for_status()
        id = r.json()["id"]
        print("meeting", id, "seconds", len(x) / 16000, flush=True)
        async with websockets.connect(
            "ws://127.0.0.1:8000/ws/meetings/" + id, proxy=None, ping_timeout=120
        ) as ws:
            (await client.post(id + "/start")).raise_for_status()
            await ws.send('{"type":"resume"}')
            start = time.monotonic()

            async def send():
                for frame in pcm.reshape(-1, 512):
                    await ws.send(frame.tobytes())
                    await asyncio.sleep(0.032)
                await ws.send('{"type":"stop"}')

            sender = asyncio.create_task(send())
            n = 0
            while True:
                packet = json.loads(await asyncio.wait_for(ws.recv(), 600))
                if packet["type"] == "error":
                    raise RuntimeError(packet["message"])
                if "meeting" not in packet:
                    continue
                m = packet["meeting"]
                for t in m["transcripts"][n:]:
                    print(
                        t["id"],
                        "latency vs audio clock",
                        round(time.monotonic() - start - t["end_ms"] / 1000, 2),
                        "s",
                        flush=True,
                    )
                    n += 1
                if m["error"]:
                    raise RuntimeError(m["error"])
                if m["status"] == "completed" and not n:
                    raise RuntimeError("음성 미검출")
                if m["final"]:
                    print(
                        "final",
                        round(time.monotonic() - start, 2),
                        "s",
                        len(m["summary"]),
                        "summaries",
                    )
                    break
            await sender


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "--consent":
        sys.exit("python -m backend.probe --consent <동의받은 로컬 파일>")
    asyncio.run(run(str(Path(sys.argv[2]).resolve(strict=True))))
