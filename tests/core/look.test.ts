import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { lookSet, micLook, nodeLook, readLastTest, startHealth, voiceFilesLook, webview2Look } from '../../server/core/look.ts';
import { tempDir } from '../helpers.ts';

test('look-only checks: Node 24 note, missing voice files, checksum mismatch, last Test parse, no microphone', async () => {
  const n = nodeLook('22.24.0'); assert.equal(n.ok, true); assert.equal(n.rec, false); assert.match(n.note ?? '', /Node 24 is recommended/);
  assert.equal(nodeLook('24.1.0').rec, true); assert.equal(nodeLook('22.12.0').ok, false);
  const dir = tempDir(); try {
    const empty = await voiceFilesLook(dir); assert.equal(empty.any, false); assert.equal(empty.lightOk, false); assert.ok(!fs.existsSync(path.join(dir, 'browser')), 'it makes nothing');
    fs.mkdirSync(path.join(dir, 'browser')); fs.writeFileSync(path.join(dir, 'browser', 'hey_jarvis.onnx'), 'nope');
    const bad = await lookSet(dir, 'browser'); assert.equal(bad.state, 'bad');
    const start = startHealth(); assert.equal(start.part, 'start'); assert.match(start.detail ?? '', /Node /);
    if (process.platform !== 'win32') { assert.equal(webview2Look().skip, true); assert.equal(micLook().skip, true); assert.match(start.detail ?? '', /checked on Windows/); }
    assert.equal(readLastTest('{"lastTest":{"at":1,"ok":true,"message":"ok"}}')?.ok, true); assert.equal(readLastTest('{"lastTest":{"at":"x"}}'), undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
