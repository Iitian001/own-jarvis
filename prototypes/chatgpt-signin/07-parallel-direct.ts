import { FakeResponses } from "./fake-responses.js"; import { runTurn } from "./responses.js";
const f = await new FakeResponses().start(); const t = Date.now();
const r = await Promise.all(Array.from({ length: 100 }, () => runTurn({ baseUrl: f.url, token: async () => "t", model: "m", instructions: "x", input: [{ role: "user", content: [{ type: "input_text", text: "[slow 40]" }] }] })));
console.log("100 direct streams:", Date.now() - t, "ms, ok", r.filter((x) => x.endsWith("tick39 ")).length, "peak", f.peak, "rss MB", Math.round(process.memoryUsage().rss / 1e6)); await f.stop();
