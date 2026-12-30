export async function microphone(
  socket: WebSocket,
  start: () => Promise<void>,
  lost: () => void,
  level: (n: number) => void,
  deviceId: string,
  onFrame: (data: ArrayBuffer) => void,
) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  let stream: MediaStream | undefined;
  let stopped = false;
  const close = () => {
    stopped = true;
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close();
    level(0);
  };
  try {
    await ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: true,
      },
    });
    const track = stream.getAudioTracks()[0];
    await ctx.audioWorklet.addModule("/pcm.js");
    const node = new AudioWorkletNode(ctx, "pcm", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    await start();
    if (socket.readyState !== 1 || track.readyState !== "live")
      throw Error("마이크 또는 서버 연결 끊김");
    socket.send(JSON.stringify({ type: "resume" }));
    track.onended = lost;
    let finish: (() => void) | undefined;
    node.port.onmessage = ({ data }) => {
      if (data === null) {
        finish?.();
        return;
      }
      if (stopped) return;
      if (socket.readyState !== 1 || socket.bufferedAmount > 512000) {
        lost();
        return;
      }
      socket.send(data);
      onFrame(data);
      let max = 0;
      for (const x of new Int16Array(data)) max = Math.max(max, Math.abs(x));
      level(Math.min(100, max / 100));
    };
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
    return {
      name: track.label,
      mute: (muted:boolean)=>{track.enabled=!muted},
      close,
      stop: async (type: string) => {
        await new Promise<void>((resolve) => {
          finish = resolve;
          node.port.postMessage("flush");
          setTimeout(resolve, 500);
        });
        close();
        if (socket.readyState === 1) socket.send(JSON.stringify({ type }));
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}
