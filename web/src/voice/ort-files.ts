/** Where the engine that runs the small speech models is: next to the page itself. */
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
export const ORT = { mjs, wasm };
