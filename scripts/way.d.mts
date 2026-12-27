export type Proxy = { url: string; no: string[] };
export function readProxy(text: string): Proxy | null;
export function systemProxy(env?: NodeJS.ProcessEnv, ask?: () => string): Proxy | null;
export function wayEnv(p?: Proxy | null): Record<string, string>;
export function serverWay(p?: Proxy | null): Record<string, string>;
/** '' = it can be reached, else one sentence. */
export function reach(url: string, p?: Proxy | null): Promise<string>;
export function netWords(e: unknown): string | undefined;
