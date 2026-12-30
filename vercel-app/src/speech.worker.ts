import { pipeline, env } from "@huggingface/transformers";
env.allowLocalModels = false;
env.backends.onnx.wasm!.numThreads = 1;
env.backends.onnx.wasm!.wasmPaths = location.origin + "/";
let engine: any;
self.onmessage = async ({ data }) => {
  try {
    if (!engine)
      engine = await (pipeline as any)(
        "automatic-speech-recognition",
        "onnx-community/whisper-tiny",
        { device: "wasm", dtype: "q8" },
      );
    if (!data) {
      postMessage({ ready: true });
      return;
    }
    const r = await engine(data, {
      language: "korean",
      task: "transcribe",
      max_new_tokens: 140,
    });
    postMessage({ text: r.text.trim() });
  } catch (e) {
    postMessage({
      error:
        "Whisper 실행 실패. 모델 다운로드 연결을 확인하거나 직접 입력하세요.",
    });
  }
};
