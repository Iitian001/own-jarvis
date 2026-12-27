import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readJpeg } from '../../server/blender/jpeg.ts';

/** 32 by 16 dots: left red (224 16 16), right blue (16 64 224). */
const PIC = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAQCAwMDAgQDAwMEBAQEBQkGBQUFBQsICAYJDQsNDQ0LDAwOEBQRDg8TDwwMEhgSExUWFxcXDhEZGxkWGhQWFxb/2wBDAQQEBAUFBQoGBgoWDwwPFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhb/wAARCAAQACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxuiiivzk/tAy6KKK/vY/zlP/Z', 'base64');
const parts = (b: Buffer): { head: { m: number; b: Buffer }[]; rest: Buffer } => { const head = []; let p = 2; while (b[p + 1] !== 0xda) { const n = 2 + b.readUInt16BE(p + 2); head.push({ m: b[p + 1]!, b: b.subarray(p, p + n) }); p += n; } return { head, rest: b.subarray(p) }; };
const at = (b: Uint8Array, x: number): number[] => { const p = readJpeg(b); assert.deepEqual([p.w, p.h], [32, 16]); const i = (8 * p.w + x) * 3; return [...p.d.subarray(i, i + 3)]; };
const near = (a: number[], b: number[]): void => assert.ok(a.every((v, i) => Math.abs(v - b[i]!) < 12), `${a} is not ${b}`);

test('a picture is read whatever the order of its parts: the Windows helper says the size first and gives the tables after it', () => {
  const { head, rest } = parts(PIC), sof = head.find((x) => x.m === 0xc0)!, tables = head.filter((x) => x.m === 0xdb), other = head.filter((x) => x.m !== 0xc0 && x.m !== 0xdb); assert.ok(sof && tables.length);
  for (const order of [[...tables, sof], [sof, ...tables]]) { const b = Buffer.concat([PIC.subarray(0, 2), ...[...order, ...other].map((x) => x.b), rest]); near(at(b, 4), [224, 16, 16]); near(at(b, 27), [16, 64, 224]); }
});
test('a picture without its tables is refused, not guessed', () => { const { head, rest } = parts(PIC); assert.throws(() => readJpeg(Buffer.concat([PIC.subarray(0, 2), ...head.filter((x) => x.m !== 0xdb).map((x) => x.b), rest])), /something is missing/); });
