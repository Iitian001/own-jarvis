/**
 * By hand, Linux with PulseAudio only: a virtual room where Jarvis's speaker leaks into the microphone at the given volume, to test real echo cancelling.
 * Usage: bash tests/voice/room.sh 60%   then   node --import tsx tests/voice/room.ts <folder with weather.wav and stop.wav> [noaec]
 */
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { voiceRig, type Hook } from './rig.ts';
const [folder, mode] = process.argv.slice(2), { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_DIR ?? '/opt/node22/lib/node_modules/playwright') as typeof import('playwright-core');
const r = await voiceRig('', (t) => (/weather/i.test(t) ? 'Of course. It is eleven degrees and overcast in Edinburgh, with a light wind from the west. I would take a coat, sir. Rain is likely after four, and it should clear by the evening.' : 'Certainly.'), {}, undefined, () => chromium.launch({ headless: true, ignoreDefaultArgs: ['--mute-audio'], args: ['--use-fake-ui-for-media-stream', '--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--disable-features=AudioServiceSandbox'] }));
if (mode === 'noaec') await r.page.evaluate(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = () => g({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); });
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), say = async (f: string) => { await r.page.evaluate((f) => { (window as never as Hook).ev.push({ t: performance.now(), what: `OWNER SAYS ${f}` }); }, f); await new Promise((ok) => execFile('paplay', ['--device=room', path.join(folder!, f + '.wav')], ok)); };
await r.start(); await wait(3000); await say('weather'); await wait(16_000); await say('weather'); await wait(2500); await say('stop'); await wait(5000); process.env.VOICE_LOG = '1'; await r.read(); await r.close(); process.exit(0);
