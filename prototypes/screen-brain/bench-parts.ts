import { rig } from "./src/rig.ts"; import { execFileSync } from "node:child_process"; import { readFileSync, writeFileSync } from "node:fs"; import { loadavg } from "node:os";
const r = await rig(93); const st = (a: number[]) => { a.sort((x, y) => x - y); return { n: a.length, p50: +a[a.length >> 1].toFixed(2), p95: +a[Math.min(a.length - 1, Math.floor(a.length * .95))].toFixed(2) }; };
const rep = async (n: number, f: (i: number) => Promise<any>) => { const a: number[] = []; for (let i = 0; i < n; i++) { const t = performance.now(); await f(i); a.push(performance.now() - t); } return st(a); };
const out: any = { load: loadavg() }; const w = (ms: number) => new Promise((s) => setTimeout(s, ms));
await r.page.goto(r.app.url + "/checkout?n=x&qty=1"); await w(500); const o = await r.world.look(); const f = o.els.find((e) => e.name === "Street address")!; const cx = Math.round(f.rect.x + 60), cy = Math.round(f.rect.y + 20);
out.frame_age_ms = st(await (async () => { const a: number[] = []; for (let i = 0; i < 200; i++) { await w(7); a.push(performance.now() - r.eyes.latest!.t); } return a; })());
out.jpeg_kb = Math.round(r.eyes.latest!.jpeg.length / 1024);
out.read_page_and_window = await rep(100, () => r.world.look()); out.hit_test = await rep(100, () => r.world.hit(cx, cy));
out.persistent_move = await rep(200, (i) => r.hands.do("move", { x: cx + (i % 2) * 5, y: cy })); out.persistent_click = await rep(100, () => r.hands.do("click", { x: cx, y: cy }));
out.xdotool_process_move = await rep(50, async (i) => execFileSync("xdotool", ["mousemove", String(cx + (i % 2) * 5), String(cy)], { env: { ...process.env, DISPLAY: r.D } }));
await r.hands.do("resume");
out.one_shot_ffmpeg_screenshot = await rep(8, async () => execFileSync("ffmpeg", ["-loglevel", "error", "-f", "x11grab", "-video_size", "1920x1080", "-i", r.D, "-frames:v", "1", "-vf", "scale=1280:-2", "-f", "mjpeg", "-"]));
out.playwright_screenshot = await rep(15, () => r.page.screenshot({ type: "jpeg", quality: 70 }));
out.overlay_ring = await rep(100, (i) => r.hands.do("ring", { x: 300 + i, y: 300, w: 200, h: 40 })); await r.hands.do("unring");
await r.hands.do("click", { x: cx, y: cy }); out.type_40_chars = await rep(10, () => r.hands.do("type", { text: "The quick brown fox jumps over lazy dogs" }));
// key press -> pixel change seen by the loop, and page paint -> seen
await r.page.evaluate(() => { document.body.innerHTML = ""; let k = 0; addEventListener("mousedown", () => { document.body.style.background = k++ % 2 ? "#fff" : "#000"; }); }); await w(400);
const lat: number[] = []; for (let i = 0; i < 60; i++) { const t = performance.now(); const p = new Promise<number>((res) => { const h = (g: any) => { if (g.diff > 5000) { r.eyes.off("gray", h); res(g.t); } }; r.eyes.on("gray", h); }); await r.hands.do("click", { x: 900, y: 700 }); lat.push((await p) - t); await w(60 + Math.random() * 40); }
out.click_to_change_seen = st(lat); out.settle_on_still_screen = await rep(20, () => r.eyes.settle(2, 1500));
// cost of continuous capture
const pid = (r.eyes as any).p.pid; const cpu = () => { const s = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" "); return (+s[11] + +s[12]) * 10; }; const c0 = cpu(), t0 = performance.now(), s0 = r.eyes.latest!.seq, n0 = process.cpuUsage(); await w(4000);
out.capture = { fps: +((r.eyes.latest!.seq - s0) / ((performance.now() - t0) / 1000)).toFixed(1), ffmpeg_core_pct: +((cpu() - c0) / (performance.now() - t0) * 100).toFixed(0), node_core_pct: +(process.cpuUsage(n0).user / 1000 / (performance.now() - t0) * 100).toFixed(0) };
out.load_end = loadavg(); writeFileSync("out/parts.json", JSON.stringify(out, null, 1)); for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v)); await r.close(); process.exit(0);
