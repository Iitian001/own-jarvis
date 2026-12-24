import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VERSION = '0.1.0';
export const ROOT = path.resolve(import.meta.dirname, '../..');
export const DEFAULT_PORT = 47800;

export type Config = {
  port: number; /** true when JARVIS_PORT was given: then never move to another port */ fixedPort: boolean;
  dataDir: string; dbFile: string; artifactsDir: string; modelsDir: string; logsDir: string; webDist: string;
  dev: boolean; openBrowser: boolean; platform: NodeJS.Platform;
};

export function defaultDataDir(): string {
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Jarvis');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Jarvis');
  return path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local', 'share'), 'jarvis');
}

export function loadConfig(over: Partial<Config> = {}): Config {
  const envPort = Number(process.env.JARVIS_PORT);
  const dataDir = path.resolve(over.dataDir ?? process.env.JARVIS_DATA ?? defaultDataDir());
  const c: Config = {
    port: Number.isInteger(envPort) && process.env.JARVIS_PORT ? envPort : DEFAULT_PORT,
    fixedPort: !!process.env.JARVIS_PORT,
    dataDir,
    dbFile: path.join(dataDir, 'jarvis.sqlite'),
    artifactsDir: path.join(dataDir, 'artifacts'),
    modelsDir: path.resolve(process.env.JARVIS_MODELS ?? path.join(dataDir, 'models')),
    logsDir: path.join(dataDir, 'logs'),
    webDist: path.resolve(process.env.JARVIS_WEB_DIST ?? path.join(ROOT, 'web', 'dist')),
    dev: process.env.JARVIS_DEV === '1',
    openBrowser: process.env.JARVIS_NO_BROWSER !== '1',
    platform: process.platform,
    ...over,
  };
  for (const d of [c.dataDir, c.artifactsDir, c.modelsDir, c.logsDir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  return c;
}
