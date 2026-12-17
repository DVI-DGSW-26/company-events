/* ============================================================
   수집 기사 — 서버가 구글 뉴스에서 모은 회사 기사를 보고
   아닌 것은 지우고, 관련 있는 것은 행사에 붙인다.
   ============================================================ */
(() => {
'use strict';

const PAGE_SIZE = 20;

const $ = (id) => document.getElementById(id);
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

const state = { page: 0, total: 0, q: '', events: [] };

const say = (msg, tone) => { const s = $('status'); s.textContent = msg; s.dataset.tone = tone ?? ''; };

/** 로그인이 만료됐을 때 버튼 없이 다시 로그인으로 보낸다.
    다녀온 지 1분 안에 또 만료되면 되풀이하지 않는다 (다른 화면과 같은 기록을 쓴다) */
const RELOGIN_KEY = 'ev_relogin_at';
const relogin = () => {
  let last = 0;
  try { last = Number(sessionStorage.getItem(RELOGIN_KEY)) || 0; } catch {}
  if (Date.now() - last < 60_000) return;
  try { sessionStorage.setItem(RELOGIN_KEY, String(Date.now())); } catch {}
  location.href = `/api/auth/login?next=${encodeURIComponent(location.pathname)}`;
};

/* 토큰 갱신은 /api/archive 한 곳에서만 한다. 401 이면 그 경로를 한 번 부르고 다시 보낸다. */
let renewing = null;
const renew = () => (renewing ??= fetch('/api/archive', { headers: { accept: 'application/json' } })
  .then((r) => r.ok).catch(() => false)
  .finally(() => { renewing = null; }));

async function request(path, init = {}, retried = false) {
  const res = await fetch(path, { ...init, headers: { accept: 'application/json', ...(init.headers ?? {}) } });
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && !retried) {
    if (await renew()) return request(path, init, true);
    relogin();
  }
  if (!res.ok) throw new Error(out.error || `요청이 실패했습니다 (${res.status})`);
  return out;
}

const post = (body) => request('/api/admin/news', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* 붙일 행사 고르기 — 최근 행사가 위에 오게 */
function eventPicker() {
  const sel = el('select', 'news__event');
  sel.append(new Option('붙일 행사 선택', ''));
  for (const ev of state.events) {
    sel.append(new Option(`${ev.date.replace(/-/g, '.')} · ${ev.title}`, ev.id));
  }
  return sel;
}

function item(a) {
  const li = el('li', 'news__item');
  li.dataset.id = a.id;

  const link = el('a', 'news__title', a.title);
  link.href = a.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  const meta = el('p', 'news__meta');
  meta.append(el('b', null, a.press));
  if (a.publishedAt) meta.append(el('span', null, fmtDate(a.publishedAt)));
  meta.append(el('span', 'news__q', `검색어 ${a.matchedQuery}`));
  if (a.eventId) {
    const ev = state.events.find((e) => e.id === a.eventId);
    meta.append(el('span', 'news__tag', `붙임: ${ev ? ev.title : a.eventId}`));
  }

  const body = el('div', 'news__body');
  body.append(link, meta);
  if (a.summary) body.append(el('p', 'news__sum', a.summary));

  const pick = eventPicker();
  const attach = el('button', 'btn btn--ghost', '행사에 붙이기');
  attach.type = 'button';
  const del = el('button', 'btn btn--danger', '삭제');
  del.type = 'button';

  const acts = el('div', 'news__acts');
  acts.append(pick, attach, del);
  li.append(body, acts);

  attach.addEventListener('click', async () => {
    if (!pick.value) { pick.focus(); return say('붙일 행사를 먼저 골라 주세요.', 'bad'); }
    attach.disabled = true;
    try {
      const r = await post({ action: 'attach', id: a.id, eventId: pick.value });
      const ev = state.events.find((e) => e.id === pick.value);
      say(r.added ? `'${ev?.title ?? pick.value}' 에 기사를 붙였습니다.` : `'${ev?.title ?? pick.value}' 에 이미 있는 기사입니다.`, 'ok');
      a.eventId = pick.value;
      li.replaceWith(item(a));
    } catch (e) {
      say(e.message, 'bad');
      attach.disabled = false;
    }
  });

  del.addEventListener('click', async () => {
    del.disabled = true;
    try {
      await post({ action: 'dismiss', id: a.id });
      // 지운 자리는 다음 쪽 기사가 채우므로 이 쪽을 다시 받는다
      await loadPage(state.page);
      say('기사를 삭제했습니다.', 'ok');
    } catch (e) {
      say(e.message, 'bad');
      del.disabled = false;
    }
  });

  return li;
}

const pageCount = () => Math.max(1, Math.ceil(state.total / PAGE_SIZE));

/* 처음·끝 쪽과 지금 쪽 앞뒤 두 쪽만 보이고 나머지는 … 로 줄인다 */
function pageNumbers(cur, last) {
  const keep = new Set([0, last, cur - 2, cur - 1, cur, cur + 1, cur + 2]);
  const out = [];
  for (let i = 0; i <= last; i += 1) {
    if (keep.has(i)) out.push(i);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

function renderPager() {
  const nav = $('pager');
  const last = pageCount() - 1;
  nav.hidden = last === 0;
  if (nav.hidden) return nav.replaceChildren();

  const btn = (label, page, title) => {
    const b = el('button', 'btn btn--ghost', label);
    b.type = 'button';
    if (title) b.setAttribute('aria-label', title);
    if (page === state.page) b.setAttribute('aria-current', 'page');
    b.disabled = page < 0 || page > last || page === state.page;
    b.addEventListener('click', () => go(page));
    return b;
  };
  const parts = [btn('‹', state.page - 1, '이전 쪽')];
  for (const n of pageNumbers(state.page, last)) {
    parts.push(n === null ? el('span', 'pager__gap', '…') : btn(String(n + 1), n, `${n + 1}쪽`));
  }
  parts.push(btn('›', state.page + 1, '다음 쪽'));
  nav.replaceChildren(...parts);
}

function renderCount() {
  $('newsCount').textContent = state.total ? String(state.total) : '';
  $('empty').textContent = state.q ? `'${state.q}' 로 찾은 기사가 없습니다.` : '모은 기사가 없습니다.';
  $('empty').hidden = state.total > 0;
  renderPager();
}

// 검색어를 빨리 바꾸면 앞선 응답이 늦게 와 덮을 수 있어 마지막 요청만 그린다
let loadSeq = 0;
async function loadPage(page) {
  const seq = ++loadSeq;
  const q = state.q ? `&q=${encodeURIComponent(state.q)}` : '';
  const r = await request(`/api/admin/news?page=${page}&size=${PAGE_SIZE}${q}`);
  if (seq !== loadSeq) return;
  state.total = r.total ?? 0;
  // 마지막 쪽의 마지막 기사를 지우면 빈 쪽이 되므로 앞 쪽으로 간다
  if (!(r.items ?? []).length && page > 0 && state.total > 0) return loadPage(pageCount() - 1);
  state.page = page;
  $('list').replaceChildren(...(r.items ?? []).map(item));
  renderCount();
}

async function go(page) {
  try {
    await loadPage(page);
    $('list').closest('section')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  } catch (e) { say(e.message, 'bad'); }
}

$('searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  state.q = $('q').value.trim();
  say('');
  await go(0);
});

// 검색창의 × 로 비우면 바로 전체 목록으로 돌아간다
$('q').addEventListener('search', () => {
  if ($('q').value.trim() === '' && state.q) $('searchForm').requestSubmit();
});

$('collect').addEventListener('click', async () => {
  $('collect').disabled = true;
  say('수집하는 중…');
  try {
    const r = await post({ action: 'collect' });
    say(r.message || '수집했습니다.', r.ran ? 'ok' : 'bad');
    if (r.ran) await loadPage(0);
  } catch (e) {
    say(e.message, 'bad');
  } finally {
    $('collect').disabled = false;
  }
});

async function boot() {
  try {
    // 행사 목록은 편집 자료 경로에서 받는다 (관리자 전용, 이 화면과 같은 권한)
    const s = await request('/api/admin/state');
    $('who').textContent = s.user?.name ? `${s.user.name} 님` : '';
    state.events = [...(s.events ?? [])].sort((x, y) => y.date.localeCompare(x.date));
    await loadPage(0);
  } catch (e) {
    say(e.message, 'bad');
  }
}

boot();
})();
