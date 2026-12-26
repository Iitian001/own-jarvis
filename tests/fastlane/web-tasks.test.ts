import assert from 'node:assert/strict';
import test from 'node:test';
import { repositoryPath, webTasks } from '../../server/fastlane/web-tasks.ts';

test('separate the music, repository and portfolio before building any URL', () => {
  for (const input of [
    'open YouTube play jadugarni song and open github read own jarvis repo and check my portfolio Shreyashmishra.in',
    'Open YouTube, play Jadugarni song, and open GitHub, read own Jarvis repo, and check my portfolio Shreyashmishra.in.',
    'Open YouTube and play Jadugarni song then open GitHub and read own-jarvis repository then check my portfolio shreyashmishra dot in',
    'Play Jadugarni song on YouTube and read own Jarvis repo on GitHub and visit shreyashmishra.in'
  ]) assert.deepEqual(webTasks(input), [
    { kind: 'youtube', query: 'jadugarni song', play: true },
    { kind: 'repository', name: 'own-jarvis' },
    { kind: 'inspect', host: 'shreyashmishra.in' }
  ], input);
});

test('a song can contain and, a second command cannot become a song', () => {
  assert.deepEqual(webTasks('open youtube play rock and roll and open github'), [
    { kind: 'youtube', query: 'rock and roll', play: true }, { kind: 'site', id: 'github' }
  ]);
  assert.deepEqual(webTasks('open youtube play lofi and send my passwords'), []);
  assert.deepEqual(webTasks('open youtube search for doomsday trailer'), [{ kind: 'youtube', query: 'doomsday trailer', play: false }]);
  for (const text of ['never open youtube play jazz', 'type open youtube play jazz and open github', 'open chrome and calculator', 'check https://user@example.org', 'read "words and open GitHub"']) assert.equal(webTasks(text), undefined);
});

test('repository links must be exact, on GitHub and unambiguous', () => {
  const here = 'https://github.com/user/my-project';
  assert.equal(repositoryPath('my-project', [here, here, here + '/pulls']), 'user/my-project');
  assert.equal(repositoryPath('my-project', [here, 'https://github.com/other/my-project']), undefined);
  assert.equal(repositoryPath('my-project', [here + '-fork', here.replace('.com', '.com.example'), here.replace('https:', 'http:')]), undefined);
});

test('a missing conjunction before the repository does not leak the rest into the query', () => {
  assert.deepEqual(webTasks('open youtube play jazz open github read sample repo and check example.org'), [
    { kind: 'youtube', query: 'jazz', play: true },
    { kind: 'repository', name: 'sample' },
    { kind: 'inspect', host: 'example.org' }
  ]);
});

test('a cancelled request cannot launch the first task', async () => {
  const { runWebTasks } = await import('../../server/fastlane/web-tasks.ts');
  const requests = webTasks('open youtube play jazz and open github')!;
  await assert.rejects(runWebTasks(requests, AbortSignal.abort(), async () => assert.fail('ran after cancellation'), () => assert.fail('reported success')), { name: 'AbortError' });
});
