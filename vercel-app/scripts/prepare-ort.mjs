import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
for (const name of ["ort-wasm-simd-threaded", "ort-wasm-simd-threaded.jsep"]) {
  for (const ext of ["mjs", "wasm"]) {
    const file = name + "." + ext;
    await copyFile(
      fileURLToPath(new URL("node_modules/onnxruntime-web/dist/" + file, root)),
      fileURLToPath(new URL("public/" + file, root)),
    );
  }
}
