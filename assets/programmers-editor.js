import { formatPost } from './programmers-format.js';

const editor = document.querySelector('.pg-editor');
const form = document.querySelector('#pg-form');
const list = document.querySelector('#pg-problems');
const template = document.querySelector('#pg-template');
const status = document.querySelector('#pg-status');
const preview = document.querySelector('#pg-preview');
const storeKey = 'programmers-publish-v1';
const params = new URLSearchParams(location.hash.slice(1));
const returning = params.has('state') || params.has('code') || params.has('error');
if (returning) history.replaceState(null, '', location.pathname + location.search);
let busy = false;

function addProblem(problem = { number: '', level: 0, code: '', comment: '' }) {
  const field = template.content.firstElementChild.cloneNode(true);
  for (const name of ['number', 'level', 'code', 'comment']) {
    field.elements[name].value = problem[name];
  }
  field.querySelector('button').addEventListener('click', () => {
    const focusOn = field.previousElementSibling || field.nextElementSibling;
    field.remove();
    renumber();
    focusOn?.elements.number.focus();
    updatePreview();
  });
  list.append(field);
  renumber();
  return field;
}

function renumber() {
  Array.from(list.children).forEach((field, index) => {
    field.querySelector('legend').textContent = '문제 ' + (index + 1);
    field.querySelector('button').hidden = list.children.length === 1;
  });
}

function draft() {
  return { date: form.elements.date.value, problems: Array.from(list.children, field => {
    const { number, level, code, comment } = field.elements;
    return { number: number.value, level: Number(level.value), code: code.value, comment: comment.value };
  }) };
}

function updatePreview() {
  if (!preview.open) return;
  let text;
  try { text = formatPost(draft()).markdown; }
  catch (error) { text = error.message; }
  preview.querySelector('pre').textContent = text;
}

function setBusy(value) {
  busy = value;
  for (const control of form.querySelectorAll('input,select,textarea,button')) control.disabled = value;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function api(path, data) {
  let res;
  try {
    res = await fetch(editor.dataset.api + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch { throw new Error('발행 서버에 연결하지 못했습니다. 연결 상태와 Cloudflare 배포 설정을 확인해 주세요.'); }
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || '발행 서버 요청에 실패했습니다.');
  return result;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  try {
    const post = draft();
    formatPost(post);
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    if (busy) return;
    setBusy(true);
    status.textContent = 'GitHub 인증을 준비하고 있습니다…';
    const result = await api('/authorize', { state, challenge });
    const url = new URL(result.url);
    if (url.origin !== 'https://github.com' || url.pathname !== '/login/oauth/authorize') {
      throw new Error('GitHub 인증 주소를 확인할 수 없습니다.');
    }
    try { sessionStorage.setItem(storeKey, JSON.stringify({ post, state, verifier, started: Date.now() })); }
    catch { throw new Error('인증 중 입력 내용을 보관할 수 없습니다. 탭 저장 공간을 확인해 주세요.'); }
    location.assign(url);
  } catch (error) {
    setBusy(false);
    status.textContent = error.message;
  }
});

document.querySelector('#pg-add').addEventListener('click', () => {
  addProblem().elements.number.focus();
  updatePreview();
});
form.addEventListener('input', updatePreview);
preview.addEventListener('toggle', updatePreview);
window.addEventListener('pageshow', event => { if (event.persisted) setBusy(false); });

async function start() {
  let pending;
  try { pending = JSON.parse(sessionStorage.getItem(storeKey)); } catch { /* An empty editor still works. */ }
  form.elements.date.value = pending?.post?.date || new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  for (const problem of pending?.post?.problems || [undefined]) addProblem(problem);
  form.hidden = false;
  if (!returning) return;
  try {
    if (!pending?.state || params.get('state') !== pending.state || Date.now() - pending.started > 600000) {
      throw new Error('인증 요청을 확인할 수 없습니다. 이 탭에서 다시 발행해 주세요.');
    }
    sessionStorage.setItem(storeKey, JSON.stringify({ post: pending.post }));
    if (!params.get('code') || params.has('error')) throw new Error('GitHub 인증이 취소되었습니다. 입력 내용은 유지됩니다.');
    setBusy(true);
    status.textContent = '소유자 확인 후 저장소에 커밋하고 있습니다…';
    const result = await api('/publish', { ...pending.post, code: params.get('code'), verifier: pending.verifier });
    sessionStorage.removeItem(storeKey);
    const link = document.createElement('a');
    link.href = result.file;
    link.textContent = 'GitHub에서 파일 보기';
    status.replaceChildren('저장소에 커밋했습니다. Pages 배포가 끝나면 블로그에 표시됩니다. ', link);
    list.replaceChildren();
    addProblem();
    updatePreview();
  } catch (error) {
    status.textContent = error.message;
  } finally { setBusy(false); }
}
start();
