export type FilePlayback = {
  file: File;
  buffer?: AudioBuffer;
  offset: number;
};

export async function audioInput(
  socket: WebSocket,
  start: () => Promise<void>,
  lost: () => void,
  level: (n: number) => void,
  playback: FilePlayback | null,
  progress: (seconds: number) => void,
  ended: () => void,
  deviceId: string,
  collect: (data: ArrayBuffer) => void,
) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  let stream: MediaStream | undefined;
  let stopped = false;
  let source: AudioBufferSourceNode | undefined;
  let started = 0;
  let timer: number | undefined;
  const position = () => Math.min(playback!.buffer!.duration,
    playback!.offset + ctx.currentTime - started);
  const close = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (source) source.onended = null;
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close();
    level(0);
  };
  try {
    await ctx.resume();
    if (playback) {
      playback.buffer ??= await ctx.decodeAudioData(await playback.file.arrayBuffer());
      source = ctx.createBufferSource();
      source.buffer = playback.buffer;
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true,
          ...(deviceId && {deviceId: {exact: deviceId}}) },
      });
    }
    const track = stream?.getAudioTracks()[0];
    await ctx.audioWorklet.addModule("/pcm.js");
    const node = new AudioWorkletNode(ctx, "pcm", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    await start();
    if (socket.readyState !== 1 || (!source && track?.readyState !== "live"))
      throw Error("마이크 또는 서버 연결 끊김");
    socket.send(JSON.stringify({ type: "resume" }));
    if (track) track.onended = lost;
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
      collect(data);
      let max = 0;
      for (const x of new Int16Array(data)) max = Math.max(max, Math.abs(x));
      level(Math.min(100, max / 100));
    };
    if (source && playback) {
      source.connect(node).connect(ctx.destination);
      source.connect(ctx.destination);
      source.onended = ended;
      started = ctx.currentTime;
      source.start(started, playback.offset);
      timer = window.setInterval(() => progress(position()), 250);
    } else {
      ctx.createMediaStreamSource(stream!).connect(node).connect(ctx.destination);
    }
    return {
      name: playback?.file.name ?? track!.label,
      close,
      stop: async (type: string) => {
        if (source && playback) {
          source.onended = null;
          clearInterval(timer);
          playback.offset = position();
          progress(playback.offset);
          source.stop();
        }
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
