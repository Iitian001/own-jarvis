import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraOrder, needsEyes } from '../../server/camera/words.ts';

test('on and off, only as whole sentences', () => {
  for (const s of ['Camera on', 'turn on the camera', 'Turn the camera on please', 'open your eyes', 'start my webcam', 'camera chalu karo', 'camera on karo', 'Jarvis, open the camera', 'Cameron.']) assert.equal(cameraOrder(s), 'on', s);
  for (const s of ['camera off', 'turn off the camera', 'close the camera', 'camera band karo', 'stop looking', 'camera band kar do']) assert.equal(cameraOrder(s), 'off', s);
  for (const s of ['open the camera app', 'turn on the camera in Teams', 'what is the best camera', 'camera', 'call Cameron', 'add a camera', 'turn on the camera and send the picture to Ravi', 'turn on the light']) assert.equal(cameraOrder(s), undefined, s);
});
test('words that need eyes in the room', () => {
  for (const s of ['draw in Paint whatever I show on the wall', 'Draw in paint what I am showing you', 'what am I holding', 'What do you see?', 'can you see me', 'read what is on the whiteboard', 'jo main dikha raha hoon usko paint mein banao', 'deewar pe jo hai woh draw karo', 'look at my wall, iron man is there, draw him in paint', 'in my wall iron man is there make it in paint', 'there is an iron man poster on my wall, painted in paint', 'paint the poster on the wall', 'look through the camera', 'use the camera and tell me what this is', 'what is in my hand', 'how do I look', 'solve the sum on this paper', 'make a website from the sketch I am holding']) assert.ok(needsEyes(s), s);
  for (const s of ['what do you see on my screen', 'open YouTube', 'draw a house in paint', 'what is this', 'which camera should I buy', 'do not use the camera', 'show me my files', 'what is on the desktop', 'read this page', 'open my notes', 'what am I showing on this slide', 'what is the camera price', 'put a camera in the blender scene and look through the camera app', 'play a song', 'put a picture on the wall', 'add a door in the wall', 'make a wall', 'look at my mails', 'write a mail to Ravi']) assert.ok(!needsEyes(s), s);
  for (const s of ['what is this', 'read this', 'draw this in paint', 'who is that', 'ye kya hai', 'paint him', 'draw the poster']) { assert.ok(!needsEyes(s), s); assert.ok(needsEyes(s, true), `${s} (camera on)`); }
  for (const s of ['read this page', 'close this window', 'play a song', 'open it']) assert.ok(!needsEyes(s, true), `${s} (camera on)`);
});
