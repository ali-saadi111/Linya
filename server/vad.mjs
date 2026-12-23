// Tells speech from silence and noise, 32 ms at a time. Silero VAD (MIT), running on this server's processor.
import * as ort from "onnxruntime-web/wasm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const dist = dirname(createRequire(import.meta.url).resolve("onnxruntime-web/wasm"));
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = pathToFileURL(dist + "/").href;
ort.env.wasm.wasmBinary = readFileSync(join(dist, "ort-wasm-simd-threaded.wasm"));
ort.env.logLevel = "error";
const model = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "silero_vad.onnx"));
let session;
export const loadVad = () => (session ??= ort.InferenceSession.create(model, { executionProviders: ["wasm"] }));

export const FRAME = 512; // samples at 16 kHz
const RATE = new ort.Tensor("int64", BigInt64Array.from([16000n]), []);

export class Vad {
  state = new ort.Tensor("float32", new Float32Array(256), [2, 1, 128]);
  tail = new Float32Array(64);
  /** How likely it is that this frame holds a voice, 0 to 1. */
  async hear(frame) {
    const input = new Float32Array(64 + FRAME);
    input.set(this.tail);
    for (let i = 0; i < FRAME; i++) input[64 + i] = frame[i] / 32768;
    this.tail = input.slice(-64);
    const out = await (await loadVad()).run({ input: new ort.Tensor("float32", input, [1, 64 + FRAME]), state: this.state, sr: RATE });
    this.state = out.stateN;
    return out.output.data[0];
  }
}
