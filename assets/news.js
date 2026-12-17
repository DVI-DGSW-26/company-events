/* ============================================================
   수집 기사 — 서버가 네이버 뉴스에서 모은 회사 기사를 보고
   아닌 것은 지우고, 관련 있는 것은 행사에 붙인다.
   ============================================================ */
(() => {
'use strict';

// 서버 한도. 지우면서 다음 쪽을 받으면 번호가 밀려 건너뛰는 기사가 생기므로 한 번에 넉넉히 받는다.
const PAGE_SIZE = 100;

const $ = (id) => document.getElementById(id);
const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };

const state = { page: 0, total: 0, shown: 0, events: [] };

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
      li.remove();
      state.total -= 1; state.shown -= 1;
      renderCount();
      say('기사를 삭제했습니다.', 'ok');
    } catch (e) {
      say(e.message, 'bad');
      del.disabled = false;
    }
  });

  return li;
}

function renderCount() {
  $('newsCount').textContent = state.total ? String(state.total) : '';
  $('empty').hidden = state.total > 0;
  $('more').hidden = state.shown >= state.total;
}

async function loadPage(page) {
  const r = await request(`/api/admin/news?page=${page}&size=${PAGE_SIZE}`);
  state.page = page;
  state.total = r.total ?? 0;
  if (page === 0) { $('list').replaceChildren(); state.shown = 0; }
  for (const a of r.items ?? []) {
    if ($('list').querySelector(`[data-id="${a.id}"]`)) continue;
    $('list').append(item(a));
    state.shown += 1;
  }
  renderCount();
}

$('more').addEventListener('click', async () => {
  $('more').disabled = true;
  try { await loadPage(state.page + 1); }
  catch (e) { say(e.message, 'bad'); }
  finally { $('more').disabled = false; }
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
