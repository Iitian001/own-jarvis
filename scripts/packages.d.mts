type Talk = { say?: (s: string) => void; wait?: number; idle?: number; tries?: number; show?: (d: Buffer) => void };
export function lacking(root: string, lock?: unknown): string;
export function heal(root: string): void;
export function bring(root: string, files: Record<string, string | undefined>, o?: Talk): Promise<string>;
export function swap(root: string): () => void;
export function tidy(root: string): void;
export function complete(root: string, o?: Talk & { close?: () => void | Promise<void> }): Promise<string>;
export function renew(root: string, o?: Talk & { close?: () => void | Promise<void> }): Promise<{ changed: boolean; no: string }>;
