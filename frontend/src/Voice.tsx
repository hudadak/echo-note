import { useEffect, useRef, useState } from "react";

export function GuideVoice({
  text,
  path,
  melo,
  disabled,
  report,
  active,
}: {
  text: string;
  path: string;
  melo: boolean;
  disabled: boolean;
  report: (s: string) => void;
  active: (v: boolean) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const current = useRef<AbortController | null>(null);
  function cancel() {
    current.current?.abort();
    current.current = null;
    setPlaying(false);
    active(false);
  }
  useEffect(() => () => cancel(), [text, path, disabled]);
  async function play() {
    const controller = new AbortController();
    const signal = controller.signal;
    current.current = controller;
    active(true);
    setPlaying(true);
    report("");
    try {
      if (melo) {
        const ctx = new AudioContext();
        signal.onabort = () => {
          void ctx.close();
        };
        await ctx.resume();
        const r = await fetch(path + "/tts?approved=true", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (!r.ok) throw Error((await r.json()).detail);
        const buffer = await ctx.decodeAudioData(await r.arrayBuffer());
        if (signal.aborted) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.onended = () => {
          if (!signal.aborted) cancel();
        };
        src.start();
      } else {
        const synth = window.speechSynthesis;
        const voice = synth
          ?.getVoices()
          .find((v) => v.localService && /^ko/i.test(v.lang));
        if (!voice)
          throw Error(
            "로컬 한국어 음성이 없습니다. Windows 한국어 음성 또는 MeloTTS를 준비하세요.",
          );
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        signal.onabort = () => synth.cancel();
        u.onend = () => {
          if (!signal.aborted) cancel();
        };
        u.onerror = () => {
          if (!signal.aborted) {
            cancel();
            report("음성 재생 실패");
          }
        };
        synth.speak(u);
      }
    } catch (e) {
      if (!signal.aborted) {
        cancel();
        report((e as Error).message);
      }
    }
  }
  return (
    <div className="voicebox">
      <p>{text}</p>
      <button disabled={disabled && !playing} onClick={playing ? cancel : play}>
        {playing
          ? "음성 중지"
          : disabled
            ? "녹음을 일시정지한 뒤 재생하세요"
            : "승인하고 읽기"}
      </button>
      <small>{melo ? "MeloTTS" : "기기 내 한국어 음성"}</small>
    </div>
  );
}
