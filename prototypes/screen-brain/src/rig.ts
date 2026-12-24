import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module"; import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import path from "node:path";
import { Hands } from "./hands.ts"; import { Eyes } from "./eyes.ts"; import { World } from "./world.ts"; import { demo } from "../app/server.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
export async function rig(n = 91, fps = 30) {
  const D = `:${n}`, size: [number, number] = [1920, 1080]; const kids: ChildProcess[] = [];
  const go = (c: string, a: string[], e = {}) => { const p = spawn(c, a, { stdio: "ignore", env: { ...process.env, DISPLAY: D, ...e } }); kids.push(p); return p; };
  go(new URL("../py/vdisp", import.meta.url).pathname, [D, "-screen", "0", "1920x1080x24", "-ac", "-noreset"]); await new Promise((r) => setTimeout(r, 700)); go("openbox", []); await new Promise((r) => setTimeout(r, 400));
  const app = await demo();
  const ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), "sb-")), { headless: false, viewport: null, env: { ...process.env, DISPLAY: D }, args: ["--window-position=0,0", "--window-size=1920,1080", "--no-first-run"], ignoreDefaultArgs: ["--enable-automation"], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } } : {}) });
  const page = ctx.pages()[0]; await page.goto(app.url + "/");
  const hands = await Hands.open(D); const eyes = await new Eyes(size, fps).open(D); const world = new World(page, hands);
  return { D, app, ctx, page, hands, eyes, world, go, async close() { hands.close(); eyes.close(); await ctx.close(); app.close(); for (const k of kids.reverse()) k.kill(); } };
}
