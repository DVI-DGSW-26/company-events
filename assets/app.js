/* ============================================================
   행사 아카이브 — 목록 / 미리보기 / 내려받기
   외부 의존성 없음. file:// 로 열어도 동작한다.
   ============================================================ */
(() => {
'use strict';

const DATA = window.ARCHIVE ?? { company: '', events: [] };
// 사본을 쓴다. applyData 가 이 배열을 비우고 다시 채우므로, 원본과 같은 배열이면 비워진다.
const EVENTS = [...(DATA.events ?? [])];

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const ICON_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
const ICON_OUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

const fmtDate = (iso) => iso.replace(/-/g, '.');
const fmtSize = (n) => (!n ? '' : n < 1024 * 1024 ? `${Math.round(n / 1024)}KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)}MB`);
const fileOf = (p) => decodeURIComponent(p.split('/').pop());

/* ── 상태 ─────────────────────────────────────────────────── */
const state = {
  q: '', year: '', cat: '', type: '', pressOnly: false,
  dir: 'desc',
  id: null,      // 선택된 행사
  newest: null,  // 가장 나중에 등록된 행사 — 사이트를 열면 이 행사를 펼친다
  photo: 0,      // 미리보기 사진 index
  tab: '전체',
  lb: -1,        // 확대보기 index (-1 = 닫힘)
  visible: [],
};

/**
 * 가장 나중에 등록된 행사를 고른다.
 *
 * 목록은 행사 일시 순으로 세우지만, 사이트를 열었을 때 펼쳐 보여줄 것은
 * 방금 올린 행사다. 지난 행사를 뒤늦게 등록하는 일이 잦아서 일시와 등록 순서가
 * 서로 다르다.
 *
 * 등록 시각을 서버가 주면 그것을 쓰고, 없으면 붙여 온 순서와 행사 번호로 가늠한다.
 * 어느 쪽도 못 믿을 때는 맨 뒤 행사를 고른다. 화면이 비지 않게 하는 것이 먼저다.
 */
function newestEntry(events) {
  if (!events.length) return null;

  const stamp = (e) => e.createdAt ?? e.registeredAt ?? e.updatedAt ?? '';
  if (events.some((e) => stamp(e))) {
    return events.reduce((a, b) => (stamp(b) > stamp(a) ? b : a)).id;
  }

  // e01, e02 … 처럼 등록하면서 번호가 올라간다
  const num = (e) => Number(/(\d+)\s*$/.exec(e.id ?? '')?.[1]);
  if (events.every((e) => Number.isFinite(num(e)))) {
    return events.reduce((a, b) => (num(b) > num(a) ? b : a)).id;
  }

  return events[events.length - 1].id;
}

/* ── 자료 반영 ─────────────────────────────────────────────── */
/* 배포본에서는 /api/archive 를 읽는다. 화면에서 등록·수정한 내용이 바로 보이게 하기
   위해서다. 파일로 열거나 사내망 서버로 열 때는 빌드가 만든 data.js 를 그대로 쓴다. */
function applyData(data) {
  $('orgName').textContent = data?.company ?? '';
  EVENTS.length = 0;
  EVENTS.push(...(data?.events ?? []));
  state.newest = newestEntry(EVENTS);

  const n = (f) => EVENTS.reduce((s, e) => s + f(e), 0);
  $('tally').innerHTML =
    `사진 <b>${n((e) => e.photos.length)}</b>장 · ` +
    `언론기사 <b>${n((e) => e.articles.length)}</b>건 · ` +
    `영상 <b>${n((e) => e.videos.length + e.videoFiles.length)}</b>건`;

  fillSelect($('fYear'), [...new Set(EVENTS.map((e) => e.date.slice(0, 4)))].sort().reverse(), (v) => `${v}년`);
  fillSelect($('fCat'), [...new Set(EVENTS.map((e) => e.category))]);
  fillSelect($('fType'), [...new Set(EVENTS.map((e) => e.type))].sort((a, b) => a.localeCompare(b, 'ko')));
}

/** 목록을 다시 채운다. 고르고 있던 값은 남아 있으면 지킨다. */
function fillSelect(sel, values, label = (v) => v) {
  const had = sel.value;
  sel.replaceChildren(el('option', null, '전체'));
  for (const v of values) {
    const o = el('option', null, label(v));
    o.value = v;
    sel.append(o);
  }
  if (had && values.includes(had)) sel.value = had;
}

/* ── 목록 ─────────────────────────────────────────────────── */
function haystack(e) {
  return [
    e.title, e.subtitle, e.place, e.host, e.attendees, e.summary, e.type, e.category,
    fmtDate(e.date), ...(e.notes ?? []),
    ...e.articles.map((a) => `${a.press} ${a.title ?? ''} ${a.kind ?? ''}`),
    ...e.videos.map((v) => `${v.press} ${(v.marks ?? []).join(' ')}`),
  ].join(' ').toLowerCase();
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  const terms = q ? q.split(/\s+/) : [];
  const list = EVENTS.filter((e) => {
    if (state.year && !e.date.startsWith(state.year)) return false;
    if (state.cat && e.category !== state.cat) return false;
    if (state.type && e.type !== state.type) return false;
    if (state.pressOnly && e.articles.length === 0) return false;
    if (terms.length) {
      const h = haystack(e);
      if (!terms.every((t) => h.includes(t))) return false;
    }
    return true;
  });
  list.sort((a, b) => (state.dir === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.id.localeCompare(b.id));
  return list;
}

function renderList() {
  const list = filtered();
  state.visible = list;

  $('countNum').textContent = list.length;
  $('empty').hidden = list.length > 0;
  $('sortDate').dataset.dir = state.dir;
  $('fReset').hidden = !(state.q || state.year || state.cat || state.type || state.pressOnly);

  const tb = $('rows');
  tb.replaceChildren();

  list.forEach((e, i) => {
    const tr = el('tr');
    tr.tabIndex = 0;
    tr.dataset.id = e.id;
    tr.setAttribute('aria-selected', String(e.id === state.id));

    tr.append(
      cell('r-no', String(state.dir === 'desc' ? i + 1 : list.length - i)),
      cellNode(chip(e.category)),
      cell('r-type', e.type),
      cell('r-date', fmtDate(e.date)),
      titleCell(e),
      cell('r-host', e.host ?? ''),
      cellNode(materials(e)),
      cellNode(rowDownload(e)),
      manageCell(e),
    );
    tb.append(tr);
  });
}

/* 등록·수정·삭제 — 권한이 있을 때만 그린다 */
let isAdmin = false;

function manageCell(e) {
  const td = el('td', 't-admin');
  if (!isAdmin) return td;

  const box = el('div', 'manage');

  const edit = el('a', null, '수정');
  edit.href = `/admin.html#${e.id}`;
  edit.title = `${e.title} 수정`;
  edit.addEventListener('click', (ev) => ev.stopPropagation());

  const del = el('button', null, '삭제');
  del.type = 'button';
  del.title = `${e.title} 삭제`;
  del.addEventListener('click', (ev) => { ev.stopPropagation(); confirmDelete(e); });

  box.append(edit, del);
  td.append(box);
  return td;
}

const cell = (cls, text) => { const td = el('td'); td.append(el('span', cls, text)); return td; };
const cellNode = (node) => { const td = el('td'); td.append(node); return td; };

function chip(cat) {
  const c = el('span', cat === '사내' ? 'chip chip--out' : 'chip', cat);
  return c;
}

function titleCell(e) {
  const td = el('td');
  td.append(el('span', 'r-title', e.title));
  if (e.subtitle) td.append(el('span', 'r-sub', e.subtitle));
  return td;
}

function materials(e) {
  const wrap = el('div', 'mats');
  const vids = e.videos.length + e.videoFiles.length;
  const rows = [
    ['기사', e.articles.length, true],
    ['영상', vids, false],
    ['사진', e.photos.length, false],
  ];
  for (const [label, n, isPress] of rows) {
    const m = el('span', `mat${n ? ' mat--on' : ''}${n && isPress ? ' mat--press' : ''}`);
    m.append(el('span', null, label), el('b', null, String(n)));
    wrap.append(m);
  }
  return wrap;
}

function rowDownload(e) {
  // 화면에서 새로 등록한 행사는 아직 묶음 파일이 없다. 그때는 사진으로 안내한다.
  if (!e.bundle?.src) {
    const s = el('span', 'nodl', '사진 개별 저장');
    s.title = '묶음 파일이 아직 없습니다. 미리보기에서 사진을 한 장씩 저장하세요.';
    return s;
  }
  const a = el('a', 'rowdl');
  a.href = e.bundle.src;
  a.download = e.bundle.name;
  a.title = `${e.title} 자료 전체 (${fmtSize(e.bundle.size)})`;
  a.innerHTML = `${ICON_DL}<span>${fmtSize(e.bundle.size)}</span>`;
  a.addEventListener('click', (ev) => ev.stopPropagation());
  return a;
}

/* 행 선택 */
/* 사람이 직접 고른 행사. 주소에 행사를 적어 들어온 경우도 고른 것으로 본다.
   잠시 뒤 서버 자료를 받아 화면을 다시 그릴 때 이 선택을 덮지 않기 위해 남긴다. */
let chosen = location.hash.slice(1) || null;
const pick = (id) => { chosen = id; select(id); };

$('rows').addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr[data-id]');
  if (tr) pick(tr.dataset.id);
});
$('rows').addEventListener('keydown', (ev) => {
  const tr = ev.target.closest('tr[data-id]');
  if (!tr) return;
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(tr.dataset.id); }
  else if (ev.key === 'ArrowDown' && tr.nextElementSibling) { ev.preventDefault(); tr.nextElementSibling.focus(); }
  else if (ev.key === 'ArrowUp' && tr.previousElementSibling) { ev.preventDefault(); tr.previousElementSibling.focus(); }
});

/* ── 미리보기 ─────────────────────────────────────────────── */
const current = () => EVENTS.find((e) => e.id === state.id);

function select(id, keepTab) {
  state.id = id;
  // file:// 은 origin 이 null 이라 replaceState 가 막히는 브라우저가 있다
  try { if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id); } catch {}
  state.photo = 0;
  if (!keepTab) state.tab = '전체';
  $('preview').hidden = false;
  renderList();
  renderPreview();
  const row = document.querySelector(`tr[data-id="${id}"]`);
  row?.scrollIntoView({ block: 'nearest' });
}

function renderPreview() {
  const e = current();
  if (!e) return;

  /* 사진 무대 */
  const has = e.photos.length > 0;
  $('stage').classList.toggle('stage--empty', !has);
  $('navPrev').disabled = e.photos.length < 2;
  $('navNext').disabled = e.photos.length < 2;
  $('stageBtn').disabled = !has;

  if (has) {
    const p = e.photos[state.photo];
    $('stageImg').src = p.src;
    $('stageImg').alt = p.caption || `${e.title} 사진 ${state.photo + 1}`;
    $('stageCaption').textContent = p.caption || p.orig;
    $('stageCount').textContent = `${state.photo + 1} / ${e.photos.length}`;
  } else {
    $('stageImg').removeAttribute('src');
    $('stageImg').alt = '';
    $('stageCaption').textContent = '등록된 사진이 없습니다';
    $('stageCount').textContent = '';
  }

  /* 썸네일 */
  const strip = $('strip');
  strip.replaceChildren();
  if (e.photos.length > 1) {
    e.photos.forEach((p, i) => {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-selected', String(i === state.photo));
      b.setAttribute('aria-label', `사진 ${i + 1}`);
      const img = el('img');
      img.src = p.thumb; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      b.append(img);
      b.addEventListener('click', () => { state.photo = i; renderPreview(); });
      strip.append(b);
    });
  }

  /* 제목부 */
  const catChip = $('pvCat');
  catChip.textContent = e.category;
  catChip.className = e.category === '사내' ? 'chip chip--out' : 'chip';
  $('pvType').textContent = e.type;
  $('pvDate').textContent = `${fmtDate(e.date)} (${weekday(e.date)})`;
  $('pvTitle').textContent = e.title;
  $('pvSub').textContent = e.subtitle ?? '';
  $('pvSub').hidden = !e.subtitle;
  $('pvSummary').textContent = e.summary ?? '';
  $('pvSummary').hidden = !e.summary;

  /* 사실 목록 */
  const facts = $('pvFacts');
  facts.replaceChildren();
  const pairs = [['장소', e.place], ['주관', e.host], ['참석', e.attendees]];
  for (const [k, v] of pairs) {
    if (!v) continue;
    facts.append(el('dt', null, k), el('dd', null, v));
  }

  /* 참고 사항 */
  const notes = e.notes ?? [];
  $('pvNotes').hidden = notes.length === 0;
  const ul = $('pvNotesList');
  ul.replaceChildren();
  notes.forEach((n) => ul.append(el('li', null, n)));

  /* 전체 내려받기 — 묶음 파일이 있는 행사만 */
  const b = $('pvBundle');
  b.hidden = !e.bundle?.src;
  if (e.bundle?.src) {
    b.href = e.bundle.src;
    b.download = e.bundle.name;
    $('pvBundleSize').textContent = fmtSize(e.bundle.size);
  }

  renderTabs(e);
  renderItems(e);
}

function weekday(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return '일월화수목금토'[d.getDay()];
}

function renderTabs(e) {
  const vids = e.videos.length + e.videoFiles.length;
  const defs = [
    ['전체', null],
    ['기사', e.articles.length],
    ['영상', vids],
    ['사진', e.photos.length],
  ];
  if (!defs.some((d) => d[0] === state.tab && d[1] !== 0)) state.tab = '전체';

  const box = $('tabs');
  box.replaceChildren();
  for (const [name, n] of defs) {
    const b = el('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(name === state.tab));
    b.disabled = n === 0;
    b.innerHTML = n === null ? name : `${name} <b>${n}</b>`;
    b.addEventListener('click', () => { state.tab = name; renderTabs(e); renderItems(e); });
    box.append(b);
  }
}

function renderItems(e) {
  const box = $('items');
  box.replaceChildren();
  box.classList.remove('photogrid');

  if (state.tab === '사진') return renderPhotoGrid(e, box);

  const show = state.tab;
  if (show === '전체' || show === '기사') e.articles.forEach((a) => box.append(articleItem(a)));
  if (show === '전체' || show === '영상') {
    e.videos.forEach((v) => box.append(videoItem(v)));
    e.videoFiles.forEach((v) => box.append(videoFileItem(v)));
  }
  if (show === '전체' && e.photos.length) box.append(photoSummaryItem(e));

  if (!box.children.length) {
    box.append(el('p', 'note-inline', '등록된 자료가 없습니다. 사진은 위 미리보기에서 확인하세요.'));
  }
  if (LOCAL_FILE && box.querySelector('a[download]')) {
    box.append(el('p', 'note-inline',
      '사진과 PDF 는 새 탭에서 열립니다. 거기서 Ctrl+S 로 저장하세요. 전체 내려받기(ZIP)는 바로 저장됩니다.'));
  }
}

function itemShell(kindLabel, kindMod, title, meta) {
  const row = el('div', 'item');
  row.append(el('span', `item__kind${kindMod ? ` item__kind--${kindMod}` : ''}`, kindLabel));
  const body = el('div', 'item__body');
  body.append(el('span', 'item__title', title));
  if (meta) body.append(el('span', 'item__meta', meta));
  row.append(body);
  const acts = el('div', 'item__acts');
  row.append(acts);
  return { row, acts };
}

/* file:// 로 열면 브라우저가 download 속성을 무시하고 그 파일로 이동해 버린다.
   ZIP 은 그대로 저장되지만 사진·PDF 는 새 탭에서 열어 페이지를 지킨다. */
const LOCAL_FILE = location.protocol === 'file:';
const isZip = (href) => /\.zip$/i.test(href);

function linkBtn(href, label, { download, mark } = {}) {
  const a = el('a', `mini${mark ? ' mini--dl' : ''}`);
  a.href = href;
  if (download) {
    a.download = download;
    if (LOCAL_FILE && !isZip(href)) { a.target = '_blank'; a.rel = 'noopener'; }
  } else { a.target = '_blank'; a.rel = 'noopener'; }
  a.innerHTML = `${mark ? ICON_DL : ICON_OUT}<span>${label}</span>`;
  return a;
}

function articleItem(a) {
  const kind = a.kind ?? '기사';
  const { row, acts } = itemShell(kind, 'press', a.title ?? a.press, [
    a.press,
    a.pdf ? `PDF ${fmtSize(a.pdf.size)}` : null,
    a.capture ? '지면 캡처' : null,
    a.memo ?? null,
    a.hasPhoto === false ? '기사 내 사진 없음' : null,
  ].filter(Boolean).join(' · '));

  if (a.pdf) acts.append(linkBtn(a.pdf.src, 'PDF 저장', { download: fileOf(a.pdf.src), mark: true }));
  if (a.capture) acts.append(linkBtn(a.capture.src, '캡처 저장', { download: fileOf(a.capture.src), mark: true }));
  acts.append(linkBtn(a.url, '원문'));
  return row;
}

function videoItem(v) {
  const { row, acts } = itemShell('영상', null, v.press, '외부 영상 링크');
  acts.append(linkBtn(v.url, '영상 보기'));
  if (v.marks?.length) {
    const m = el('div', 'marks');
    v.marks.forEach((t) => m.append(el('span', null, t)));
    row.append(m);
  }
  return row;
}

function videoFileItem(v) {
  const { row, acts } = itemShell('영상', null, v.name, `동영상 파일 · ${fmtSize(v.size)}`);
  acts.append(linkBtn(v.src, '저장', { download: v.name, mark: true }));
  return row;
}

function photoSummaryItem(e) {
  const { row, acts } = itemShell('사진', null, `행사 사진 ${e.photos.length}장`, e.bundle?.src ? '전체 내려받기에 함께 들어 있습니다' : '묶음 파일은 아직 없습니다. 크게 보기에서 한 장씩 저장하세요');
  const b = el('button', 'mini');
  b.type = 'button';
  b.textContent = '사진 전체 보기';
  b.addEventListener('click', () => { state.tab = '사진'; renderTabs(e); renderItems(e); });
  acts.append(b);
  return row;
}

function renderPhotoGrid(e, box) {
  box.classList.add('photogrid');
  e.photos.forEach((p, i) => {
    const b = el('button');
    b.type = 'button';
    b.title = p.caption || p.orig;
    b.setAttribute('aria-label', `사진 ${i + 1} 크게 보기`);
    const img = el('img');
    img.src = p.thumb; img.alt = p.caption || ''; img.loading = 'lazy'; img.decoding = 'async';
    b.append(img);
    b.addEventListener('click', () => openLightbox(i));
    box.append(b);
  });
}

/* 사진 넘기기 */
const stepPhoto = (d) => {
  const e = current();
  if (!e || e.photos.length < 2) return;
  state.photo = (state.photo + d + e.photos.length) % e.photos.length;
  renderPreview();
  document.querySelector('.strip button[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
};
$('navPrev').addEventListener('click', () => stepPhoto(-1));
$('navNext').addEventListener('click', () => stepPhoto(1));
$('stageBtn').addEventListener('click', () => openLightbox(state.photo));

/* ── 확대 보기 ────────────────────────────────────────────── */
function openLightbox(i) {
  const e = current();
  if (!e || !e.photos.length) return;
  state.lb = i;
  $('lightbox').hidden = false;
  document.body.style.overflow = 'hidden';
  paintLightbox();
  $('lbClose').focus();
}
function closeLightbox() {
  state.lb = -1;
  $('lightbox').hidden = true;
  document.body.style.overflow = '';
}
function paintLightbox() {
  const e = current();
  const p = e.photos[state.lb];
  $('lbImg').src = p.src;
  $('lbImg').alt = p.caption || `${e.title} 사진 ${state.lb + 1}`;
  $('lbEvent').textContent = e.title;
  $('lbCount').textContent = `${state.lb + 1} / ${e.photos.length}`;
  $('lbCap').textContent = [p.caption, p.taken ? `촬영 ${fmtDate(p.taken)}` : null, `${p.w}×${p.h}`].filter(Boolean).join('  ·  ');
  const dl = $('lbDownload');
  dl.href = p.src;
  dl.download = p.name;
  if (LOCAL_FILE) { dl.target = '_blank'; dl.rel = 'noopener'; }
}
const stepLb = (d) => {
  const e = current();
  state.lb = (state.lb + d + e.photos.length) % e.photos.length;
  paintLightbox();
};
$('lbPrev').addEventListener('click', () => stepLb(-1));
$('lbNext').addEventListener('click', () => stepLb(1));
$('lbClose').addEventListener('click', closeLightbox);
$('lightbox').addEventListener('click', (ev) => { if (ev.target === $('lightbox')) closeLightbox(); });

/* ── 컨트롤 ───────────────────────────────────────────────── */
const debounce = (fn, ms = 140) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

$('q').addEventListener('input', debounce((ev) => {
  state.q = ev.target.value;
  $('qClear').hidden = !state.q;
  renderList();
}));
$('qClear').addEventListener('click', () => {
  $('q').value = ''; state.q = ''; $('qClear').hidden = true; renderList(); $('q').focus();
});
$('fYear').addEventListener('change', (ev) => { state.year = ev.target.value; renderList(); });
$('fCat').addEventListener('change', (ev) => { state.cat = ev.target.value; renderList(); });
$('fType').addEventListener('change', (ev) => { state.type = ev.target.value; renderList(); });
$('fPress').addEventListener('click', (ev) => {
  state.pressOnly = !state.pressOnly;
  ev.currentTarget.setAttribute('aria-pressed', String(state.pressOnly));
  renderList();
});
$('fReset').addEventListener('click', () => {
  Object.assign(state, { q: '', year: '', cat: '', type: '', pressOnly: false });
  $('q').value = ''; $('qClear').hidden = true;
  $('fYear').value = ''; $('fCat').value = ''; $('fType').value = '';
  $('fPress').setAttribute('aria-pressed', 'false');
  renderList();
});
$('sortDate').addEventListener('click', () => { state.dir = state.dir === 'desc' ? 'asc' : 'desc'; renderList(); });
$('pvClose').addEventListener('click', () => { $('preview').hidden = true; });

/* 키보드 */
document.addEventListener('keydown', (ev) => {
  if (!sheet.hidden) { if (ev.key === 'Escape') closeSheet(); return; }
  if (state.lb >= 0) {
    if (ev.key === 'Escape') closeLightbox();
    else if (ev.key === 'ArrowLeft') stepLb(-1);
    else if (ev.key === 'ArrowRight') stepLb(1);
    return;
  }
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
  if (typing) {
    if (ev.key === 'Escape') document.activeElement.blur();
    return;
  }
  if (ev.key === '/') { ev.preventDefault(); $('q').focus(); }
  else if (ev.key === 'ArrowLeft') stepPhoto(-1);
  else if (ev.key === 'ArrowRight') stepPhoto(1);
});

/* ── 로그인 계정 표시 (배포본 전용) ───────────────────────── */
/* 사내망 서버나 파일로 열 때는 인증이 없으므로 조용히 넘어간다.
   /api/archive 가 토큰을 갱신한 뒤에 부른다. 갱신 결과로 로그인 상태를 판단하기 때문이다. */
function showAccount() {
  if (LOCAL_FILE) return;
  fetch('/api/auth/me', { headers: { accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((me) => {
      if (!me?.signedIn) return;
      // 개인 메일로 SSO 를 쓰는 계정은 이메일이 비어 있을 수 있다
      $('accountWho').textContent = [me.name, me.email].filter(Boolean).join(' · ') || '사내 계정';
      $('account').hidden = false;
      if (me.admin) {
        isAdmin = true;
        document.body.dataset.admin = '1';
        $('navNew').hidden = false;
        $('navManage').hidden = false;
        $('navNews').hidden = false;
        $('newEvent').hidden = false;
        if (painted) renderList();   // 관리 열을 다시 그린다 (아직 안 그렸으면 첫 그리기가 맡는다)
      }
    })
    .catch(() => {});
}

/* ── 목록에서 바로 삭제 ───────────────────────────────────── */
const toast = (msg, ms = 6000) => {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
};

/* 처음 온 사람에게 한 번만 사용법 위치를 알려 준다 */
try {
  if (!localStorage.getItem('guideSeen')) {
    localStorage.setItem('guideSeen', '1');
    setTimeout(() => toast('처음이신가요? 오른쪽 위 [? 사용법] 에서 화면 사용법을 볼 수 있습니다.', 8000), 1200);
  }
} catch {}

const sheet = $('sheet');
let pending = null;
const closeSheet = () => { sheet.hidden = true; pending = null; };

function confirmDelete(e) {
  pending = e;
  $('sheetBody').textContent =
    `${e.title}\n\n사진 ${e.photos.length}장과 기사 ${e.articles.length}건이 함께 지워집니다.\n` +
    '저장소 이력에는 남아 있어 필요하면 되살릴 수 있습니다.';
  sheet.hidden = false;
  $('sheetNo').focus();
}

$('sheetNo').addEventListener('click', closeSheet);
sheet.addEventListener('click', (ev) => { if (ev.target === sheet) closeSheet(); });

$('sheetYes').addEventListener('click', async () => {
  const e = pending;
  if (!e) return;
  const yes = $('sheetYes');
  yes.disabled = true;
  try {
    // 그 사이 다른 사람이 저장했는지 보려면 판번호가 필요하다
    const s = await fetch('/api/admin/state', { headers: { accept: 'application/json' } });
    const rev = s.ok ? (await s.json()).rev : undefined;

    const res = await fetch('/api/admin/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: e.id, title: e.title, rev }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `삭제하지 못했습니다 (${res.status})`);

    closeSheet();
    // 목록에서 즉시 빼 준다. 실제 반영은 1~2분 뒤 배포까지 걸린다.
    const at = EVENTS.findIndex((x) => x.id === e.id);
    if (at >= 0) EVENTS.splice(at, 1);
    if (state.id === e.id) { state.id = null; $('preview').hidden = true; }
    renderList();
    if (state.visible.length && !state.id) select(state.visible[0].id);
    toast(`'${e.title}' 을 삭제했습니다.\n사이트에 완전히 반영되기까지 1~2분 걸립니다.`);
  } catch (err) {
    closeSheet();
    toast(`삭제하지 못했습니다.\n${err.message}`, 9000);
  } finally {
    yes.disabled = false;
  }
});

/* ── 시작 — 홈 화면 없이 가장 나중에 등록한 행사를 바로 펼친다 ──────────── */
function start() {
  renderList();
  const wanted = chosen && EVENTS.some((e) => e.id === chosen) ? chosen
    // 사람이 고른 것이 없으면 방금 등록한 행사. 걸러져서 안 보이면 맨 윗줄.
    : state.visible.some((e) => e.id === state.newest) ? state.newest
      : state.visible[0]?.id;
  if (wanted) select(wanted);
  else { state.id = null; $('preview').hidden = true; }
}

/**
 * 화면을 처음 그린다. 한 번만 그리는 것이 중요하다.
 *
 * 배포본에서는 서버 자료를 받은 뒤에 그린다. 배포에 들어 있는 기준 자료로 먼저
 * 그리면 그 자료에 없는(방금 등록한) 행사가 빠져 있어, 잠깐 다른 행사가 펼쳐졌다가
 * 바뀌어 보인다.
 */
let painted = false;

function paint(data) {
  applyData(data);
  start();
  painted = true;
  $('loading').hidden = true;
}

/* ── 최신 목록 읽기 ────────────────────────────────────────── */
/* 사진 주소는 시간이 지나면 만료되는 서명 주소다. 주기적으로 받아 두는 대신
   실제로 만료돼 사진이 안 뜰 때 한 번 다시 받는다. 화면이 헛돌지 않게. */

/* 로그인이 끊기면 버튼 없이 바로 통합 로그인으로 보낸다. SSO 가 살아 있으면 화면 없이
   돌아온다. 다녀온 지 1분 안에 또 끊기면 되풀이하지 않고 멈춰서 안내한다. */
const RELOGIN_KEY = 'ev_relogin_at';
const relogin = () => {
  let last = 0;
  try { last = Number(sessionStorage.getItem(RELOGIN_KEY)) || 0; } catch {}
  if (Date.now() - last < 60_000) {
    $('loading').hidden = true;
    toast('로그인을 이어가지 못했습니다.\n잠시 후 새로고침하거나, 로그아웃한 뒤 다시 로그인해 주세요.', 600_000);
    return;
  }
  try { sessionStorage.setItem(RELOGIN_KEY, String(Date.now())); } catch {}
  location.href = `/api/auth/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
};

let loading = null;
let lastLoad = 0;

function loadLive({ keepView = false } = {}) {
  if (LOCAL_FILE) return Promise.resolve(false);
  if (loading) return loading;

  loading = fetch('/api/archive', { headers: { accept: 'application/json' } })
    .then(async (r) => {
      const body = await r.json().catch(() => null);
      if (r.status === 401 || body?.needsLogin) { relogin(); return false; }
      if (!r.ok || !body?.events?.length) return false;

      const keep = { id: state.id, photo: state.photo, tab: state.tab };
      applyData(body);
      lastLoad = Date.now();

      if (keepView && EVENTS.some((e) => e.id === keep.id)) {
        renderList();
        state.photo = Math.min(keep.photo, Math.max(0, (current()?.photos.length ?? 1) - 1));
        state.tab = keep.tab;
        renderPreview();
      } else start();

      painted = true;
      $('loading').hidden = true;
      return true;
    })
    .catch(() => false)
    .finally(() => { loading = null; });

  return loading;
}

/** 사진이 안 뜨면 주소가 만료된 것으로 보고 목록을 한 번 다시 받는다 */
function onMediaError() {
  if (LOCAL_FILE || Date.now() - lastLoad < 30_000) return;
  loadLive({ keepView: true });
}
window.addEventListener('error', (ev) => {
  if (ev.target instanceof HTMLImageElement) onMediaError();
}, true);

/* 첫 그리기 */
if (LOCAL_FILE) paint(DATA);
else {
  $('loading').hidden = false;
  // 서버가 늦으면 마냥 기다리지 않는다. 기준 자료라도 먼저 보여 주고,
  // 자료가 도착하면 그때 다시 그린다. 빈 화면을 보여 주는 것이 더 나쁘다.
  const late = setTimeout(() => { if (!painted) paint(DATA); }, 2500);
  loadLive().then((ok) => {
    clearTimeout(late);
    if (!ok && !painted) paint(DATA);   // 서버를 못 읽었을 때의 기준 자료
    showAccount();
  });
}

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id && id !== state.id && EVENTS.some((e) => e.id === id)) pick(id);
});
})();
