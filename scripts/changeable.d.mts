export type Area = { path: string; kind: 'page' | 'words' | 'prompt' | 'tool'; what: string; keep?: [string, string][] };
export const AREAS: Area[];
export const NEW_TESTS: string;
export function plainPath(rel: string): boolean;
export function areaOf(rel: string): Area | undefined;
export function changeable(rel: string, exists: boolean): boolean;
export function kept(rel: string, text: string): string[] | undefined;
export function pieceProblem(rel: string, was: string, now: string): string | undefined;
