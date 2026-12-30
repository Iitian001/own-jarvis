import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { Busy, findProgram, forgetProgram } from '../../server/video/ffmpeg.ts';
import { dir, program } from './helpers.ts';

test('a computer too busy to start ffmpeg is not one without ffmpeg', { skip: program ? false : 'there is no ffmpeg here' }, async () => {
  const none = path.join(dir, 'none'), signal = new AbortController().signal;
  try {
    forgetProgram(); await assert.rejects(findProgram(none, signal, undefined, [1, 1]), (e: unknown) => e instanceof Busy && /Nothing has to be downloaded/.test(e.message));
    forgetProgram(); assert.equal((await findProgram(none, signal, undefined, [1, 60_000]))?.ffmpeg, program!.ffmpeg);
  } finally { forgetProgram(); }
});
