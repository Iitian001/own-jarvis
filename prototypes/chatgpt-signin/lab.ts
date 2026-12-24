import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
export const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CLIENT = { name: "jarvis_local", title: "Jarvis", version: "0.1.0" };
mkdirSync(`${LAB}/tmp`, { recursive: true }); mkdirSync(`${LAB}/workspace`, { recursive: true });
/** Container only: the lab sits in /tmp, which Codex refuses for helper aliases, so TMPDIR moves; plus the proxy CA. */
export const labEnv = (): NodeJS.ProcessEnv => ({
  TMPDIR: `${LAB}/tmp`,
  ...(process.env.HTTPS_PROXY ? { CODEX_CA_CERTIFICATE: "/root/.ccr/ca-bundle.crt" } : {}),
  NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost",
});
export const home = (n: string) => { const p = `${LAB}/homes/${n}`; mkdirSync(p, { recursive: true }); return p; };
