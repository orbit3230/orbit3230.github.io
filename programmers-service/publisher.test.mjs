import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPost } from '../assets/programmers-format.js';
import worker from './worker.mjs';

const number = '12938';
const problem = { number, level: 3, code: '#include <vector>\n  return 답;', comment: '나머지를 분배한다.' };
const post = { date: '2026-12-07', problems: [problem] };
const origin = 'https://orbit3230.github.io';
const workerOrigin = 'https://orbit3230-programmers.orbit3230.workers.dev';
const env = { GITHUB_CLIENT_ID: 'local-app', GITHUB_CLIENT_SECRET: 'local-secret' };
const auth = { code: 'single-use-code', verifier: 'v'.repeat(43) };
function send(path, body, options = {}) {
  const request = new Request(workerOrigin + path, { method: 'POST', headers: {
    Origin: origin, 'Content-Type': 'application/json', ...options.headers
  }, body: JSON.stringify(body) });
  return worker.fetch(request, options.env || env);
}

test('single post matches the supplied template', () => {
  const generated = formatPost(post);
  assert.equal(generated.path, '_posts/programmers/2026-12-07-programmers-12938.md');
  assert.equal(generated.markdown, `---
layout: post
title: "[Programmers] 12938"
excerpt: "1 Lv. 3"

tags:
  - [Programmers, Lv. 3]

toc: true

date: 2026-12-07
last_modified_at: 2026-12-07
---
## Lv. 3
### [12938][def]

\`\`\`c++
#include <vector>
  return 답;
\`\`\`

<details>
<summary>코멘트</summary>
<div markdown="1">

- 나머지를 분배한다.

</div>
</details>

[def]: https://school.programmers.co.kr/learn/courses/30/lessons/12938
`);
});

test('mixed levels preserve ties, reference order and spacing', () => {
  const levels = [3, 2, 1, 2, 2, 1];
  const { markdown } = formatPost({ ...post, problems: levels.map((level, i) => ({ ...problem, number: String(i+1), level })) });
  assert.match(markdown, /title: "\[Programmers\] 3, 6, 2, 4, 5, 1"/);
  assert.match(markdown, /excerpt: "2 Lv\. 1, 3 Lv\. 2, 1 Lv\. 3"/);
  assert.match(markdown, /- \[Programmers, Lv\. 1, Lv\. 2, Lv\. 3\]/);
  assert.deepEqual([...markdown.matchAll(/^### \[(\d+)\]\[(def\d*)\]$/gm)].map(m => [m[1], m[2]]),
    [['3','def'], ['6','def2'], ['2','def3'], ['4','def4'], ['5','def5'], ['1','def6']]);
  assert.deepEqual([...markdown.matchAll(/^\[(def\d*)\]: .*\/(\d+)$/gm)].map(m => [m[2], m[1]]),
    [['3','def'], ['6','def2'], ['2','def3'], ['4','def4'], ['5','def5'], ['1','def6']]);
  assert.equal(markdown.split('</details>\n\n<br>\n\n## Lv. ').length, 3);
  assert.equal(markdown.split('</details>\n\n### ').length, 4);
});

test('preserves code fences and literal Liquid; rejects invalid posts', () => {
  const { markdown } = formatPost({ ...post, problems: [{ ...problem, code: '// ```\nint a[1][1]={{1}};' }] });
  assert.ok(markdown.includes("````c++\n// ```\nint a[1][1]={{ '{{' }}1}};\n````"));
  assert.throws(() => formatPost({ ...post, date: '2026-02-29' }));
  assert.throws(() => formatPost({ ...post, problems: [problem, problem] }));
  assert.throws(() => formatPost({ ...post, problems: [{ ...problem, number: '../a' }] }));
});

test('authorization requires configured secrets and S256; callback has a fixed destination', async () => {
  const data = { state: 's'.repeat(43), challenge: 'c'.repeat(43) };
  for (const name of Object.keys(env)) {
    const response = await send('/authorize', data, { env: { ...env, [name]: '' } });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, '운영 Worker에 설정이 필요합니다: ' + name);
  }
  const url = new URL((await (await send('/authorize', data)).json()).url);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('state'), data.state);
  const callback = await worker.fetch(new Request(workerOrigin + '/callback?state=s&code=c&next=https://other.test'), env);
  assert.equal(callback.headers.get('Location'), origin + '/programmers/write/#state=s&code=c');
});

test('publication checks the owner before any repository request and never overwrites', async t => {
  let userId = 1;
  let putStatus = 201;
  let recorded;
  let storedContent;
  const calls = [];
  const file = 'https://github.com/orbit3230/orbit3230.github.io/blob/master/' + formatPost(post).path;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    if (url.endsWith('/access_token')) {
      const exchange = JSON.parse(init.body);
      assert.equal(exchange.code_verifier, auth.verifier);
      assert.equal(exchange.redirect_uri, workerOrigin + '/callback');
      return Response.json({ access_token: 'user-test' });
    }
    if (url.endsWith('/user')) return Response.json({ id: userId });
    assert.equal(init.headers.Authorization, 'Bearer user-test');
    if (url.endsWith('?ref=master')) return Response.json({ content: storedContent, html_url: file });
    assert.equal(init.method, 'PUT');
    recorded = JSON.parse(init.body);
    assert.equal(recorded.sha, undefined);
    assert.equal(recorded.branch, 'master');
    return Response.json({ content: { html_url: file } }, { status: putStatus });
  });
  assert.equal((await send('/publish', post)).status, 400);
  assert.equal((await send('/publish', { ...post, ...auth }, { headers: { Origin: 'https://other.test' } })).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await send('/publish', { ...post, ...auth })).status, 403);
  assert.equal(calls.length, 2);
  userId = 56599432;
  assert.deepEqual(await (await send('/publish', { ...post, ...auth })).json(), { file });
  assert.equal(Buffer.from(recorded.content, 'base64').toString(), formatPost(post).markdown);
  putStatus = 422;
  storedContent = recorded.content;
  assert.equal((await send('/publish', { ...post, ...auth })).status, 200);
  storedContent = 'different';
  assert.equal((await send('/publish', { ...post, ...auth })).status, 409);
});
