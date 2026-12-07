import { formatPost } from '../assets/programmers-format.js';

const blog = 'https://orbit3230.github.io';
const editor = blog + '/programmers/write/';
const repo = 'orbit3230/orbit3230.github.io';
const ownerId = 56599432;
const limit = 1024 * 1024;
const base64url = /^[\w-]{43}$/;

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

async function readBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    throw problem(415, 'JSON 요청이 필요합니다.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw problem(400, '입력값이 없습니다.');
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw problem(413, '한 글의 입력은 1 MiB 이내여야 합니다.');
    }
    chunks.push(value);
  }
  try {
    const body = JSON.parse(await new Blob(chunks).text());
    if (body && typeof body === 'object') return body;
  } catch { /* Report invalid JSON without echoing submitted text. */ }
  throw problem(400, '입력값을 확인해 주세요.');
}

function asBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function publish(data, env, callback) {
  if (typeof data.code !== 'string' || !data.code || data.code.length > 256 || !base64url.test(data.verifier)) {
    throw problem(400, '다시 GitHub 인증을 진행해 주세요.');
  }
  let post;
  try { post = formatPost(data); }
  catch (error) { throw problem(400, error.message); }
  const exchange = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET,
      code: data.code, code_verifier: data.verifier, redirect_uri: callback })
  });
  const token = (await exchange.json()).access_token;
  if (!exchange.ok || !token) throw problem(401, '인증이 만료되었거나 취소되었습니다. 다시 인증해 주세요.');

  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'orbit-programmers-publisher' };
  const user = await fetch('https://api.github.com/user', { headers });
  if (!user.ok) throw problem(502, 'GitHub 계정을 확인할 수 없습니다. 다시 시도해 주세요.');
  if ((await user.json()).id !== ownerId) throw problem(403, '블로그 소유자만 발행할 수 있습니다.');

  const url = 'https://api.github.com/repos/' + repo + '/contents/' + post.path;
  const content = asBase64(post.markdown);
  const saved = await fetch(url, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Add ' + post.title, content, branch: 'master' }) });
  if (saved.status === 201) return { file: (await saved.json()).content.html_url };
  if (saved.status === 409 || saved.status === 422) {
    const current = await fetch(url + '?ref=master', { headers });
    if (current.ok) {
      const file = await current.json();
      if (file.content?.replace(/\s/g, '') === content) return { file: file.html_url };
      throw problem(409, '같은 날짜와 첫 문제 번호로 저장된 글이 있습니다. 기존 글을 확인해 주세요.');
    }
  }
  throw problem(502, 'GitHub 저장에 실패했습니다. 앱의 저장소 설치 및 Contents 쓰기 권한을 확인한 뒤 다시 시도해 주세요.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const callback = url.origin + '/callback';
    if (url.pathname === '/callback' && request.method === 'GET') {
      const params = new URLSearchParams();
      for (const name of ['state', 'code', 'error']) {
        if (url.searchParams.has(name)) params.set(name, url.searchParams.get(name));
      }
      return new Response(null, { status: 303, headers: { Location: editor + '#' + params,
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
    }
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const json = (data, status = 200) => Response.json(data, { status, headers });
    if (request.headers.get('Origin') !== blog) return json({ error: '허용되지 않은 출처입니다.' }, 403);
    Object.assign(headers, { 'Access-Control-Allow-Origin': blog, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (!['/authorize', '/publish'].includes(url.pathname)) return json({ error: '경로를 확인해 주세요.' }, 404);
    if (request.method !== 'POST') return json({ error: 'POST 요청이 필요합니다.' }, 405);
    try {
      const missing = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'].filter(name => !env[name]);
      if (missing.length) throw problem(503, '운영 Worker에 설정이 필요합니다: ' + missing.join(', '));
      const data = await readBody(request);
      if (url.pathname === '/publish') return json(await publish(data, env, callback));
      if (!base64url.test(data.state) || !base64url.test(data.challenge)) throw problem(400, '인증 요청을 다시 시작해 주세요.');
      const authorize = new URL('https://github.com/login/oauth/authorize');
      authorize.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: callback,
        state: data.state, code_challenge: data.challenge, code_challenge_method: 'S256' });
      return json({ url: authorize.href });
    } catch (error) {
      return json({ error: error.status ? error.message : 'GitHub에 연결할 수 없습니다. 다시 시도해 주세요.' }, error.status || 502);
    }
  }
};
