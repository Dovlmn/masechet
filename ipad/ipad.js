'use strict';
/* ===== מסכת לאייפד — קריאה בטורים, "סיימתי קטע", כותרות ב־3 רמות, מפה ===== */
/* נשען על _shared.js (אחסון, סנכרון, ייבוא, ייצוא) – משותף עם גרסת המחשב */

const IC = {
  back: '<path d="M9 6l6 6-6 6"/>',
  map: '<path d="M4 6h10M4 12h16M8 18h12"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  down: '<path d="M12 4v12M6 12l6 6 6-6"/><path d="M5 20h14"/>',
  left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
const I = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const fmt = n => n.toLocaleString('he-IL');
const wcache = new Map();
function wc(p) { const c = wcache.get(p.id); if (c && c.h === p.html) return c.n; const t = plain(p.html).trim(); const n = t ? t.split(/\s+/).length : 0; wcache.set(p.id, { h: p.html, n }); return n; }

function numbers() { const m = {}; let n = 0; for (const p of P.paras) if (!p.del && p.t === 'p') m[p.id] = ++n; return m; }

/* ---------- model: headings over the text ---------- */
// P.heads: [{id, at: paraId, lv: 1|2|3, t: title, sum}]   ·   P.mapEnd: id of last mapped paragraph   ·   p.h: extra heading links
const body = () => live().filter(p => p.t === 'p');
function ensure() { P.heads ||= []; P.paras.forEach(p => { p.h ||= []; }); }
function idxMap() { const m = {}; live().forEach((p, i) => m[p.id] = i); return m; }
function heads() {                                   // sorted by position; a heading whose paragraph was deleted moves to the next live one
  const L = live(), pos = idxMap(), all = Object.fromEntries(P.paras.map((p, i) => [p.id, i]));
  for (const h of P.heads) if (pos[h.at] == null) { const k = all[h.at]; const nx = P.paras.slice(k + 1).find(p => !p.del); if (nx) h.at = nx.id; }
  return P.heads.filter(h => pos[h.at] != null).sort((a, b) => pos[a.at] - pos[b.at] || a.lv - b.lv);
}
const head = id => P.heads.find(h => h.id === id);
function rangeOf(h, full) {                          // live indexes [from, to) covered by a heading
  const L = live(), pos = idxMap(), H = heads(), k = H.indexOf(h), from = pos[h.at];
  let to = L.length;
  for (let j = k + 1; j < H.length; j++) if (!full || H[j].lv <= h.lv) { to = pos[H[j].at]; break; }
  const me = mapEndIdx(); if (from <= me && to > me + 1) to = me + 1;
  return [from, Math.max(from, to)];
}
function parasOf(h, full) { const [a, b] = rangeOf(h, full); return live().slice(a, b).filter(p => p.t === 'p'); }
function linkedTo(h) { return body().filter(p => p.h.includes(h.id)); }
function hWords(h) { return parasOf(h, true).reduce((s, p) => s + wc(p), 0); }
function mapEndIdx() { const pos = idxMap(); return P.mapEnd && pos[P.mapEnd] != null ? pos[P.mapEnd] : -1; }
function unmapped() { const me = mapEndIdx(); return live().slice(me + 1).filter(p => p.t === 'p'); }

/* ---------- state ---------- */
let dense = LS.get('ip.dense', false), fsz = LS.get('ip.fsz', 21), lastLv = LS.get('ip.lv', 2);
let chunk = null;            // {start, end, pick:'end'|'start', head?}
const $flow = () => $('#flow');

/* ---------- HOME ---------- */
async function home() {
  P = null; chunk = null; history.replaceState(null, '', location.pathname);
  const list = (await DB.all()).filter(p => !String(p.id).startsWith('__')).sort((a, b) => b.updated - a.updated);
  $('#app').innerHTML = `<div class="home">
    <h1 class="brand">מסכת <span>לאייפד</span></h1>
    <p class="sub">קריאה חופשית · "סיימתי קטע" · מפת כותרות</p>
    <div class="actions"><button class="btn pri" id="hn">${I('plus')} שיעור חדש</button>
      <button class="btn ${Sync.key ? '' : 'pri'}" id="hs">${Sync.key ? 'סנכרון: ' + (SYNC_LABEL[Sync.state] || '') : 'חיבור סנכרון'}</button></div>
    <div class="plist">${list.length ? list.map(p => { const n = (p.heads || []).length; return `<button class="prow2" data-id="${p.id}"><span class="t">${esc(p.title)}</span><span class="d">${n ? n + ' כותרות · ' : ''}${new Date(p.updated).toLocaleDateString('he-IL')}</span></button>`; }).join('') : '<div class="empty">עדיין אין שיעורים.</div>'}</div>
    <p class="foot"><span id="homesync">${syncLine()}</span><br><a href="../">לגרסת המחשב</a> · גרסה ${BUILD}</p></div>`;
  $('#hn').onclick = newDialog; $('#hs').onclick = syncDialog;
  $$('.prow2').forEach(b => b.onclick = () => openProject(b.dataset.id));
}

/* ---------- PROJECT ---------- */
async function openProject(id) {
  P = await DB.get(id); if (!P) return home();
  ensure(); chunk = null;
  history.replaceState(null, '', '#' + id);
  $('#app').innerHTML = `<div class="rd ${dense ? 'dense' : ''}">
    <header class="bar">
      <button class="ib" id="bk" aria-label="לרשימת השיעורים">${I('back')}</button>
      <span class="ttl" id="pt"></span>
      <span class="prog" id="prog"></span>
      <span style="flex:1"></span>
      <button class="tb" id="bMap">${I('map')} מפה</button>
      <button class="tb ${dense ? 'on' : ''}" id="bDense">צפוף</button>
      <button class="tb" id="bA" aria-label="גודל אות">אא</button>
      <span id="syncst" class="syncst ${Sync.key ? Sync.state : 'off'}"></span>
      <button class="ib" id="bExp" aria-label="ייצוא">${I('down')}</button>
    </header>
    <div id="flow" dir="rtl"><div id="cols"></div></div>
    <div class="pager"><button class="ib" id="pPrev" aria-label="העמוד הקודם">${I('right')}</button><span id="pNum"></span><button class="ib" id="pNext" aria-label="העמוד הבא">${I('left')}</button></div>
    <button class="done" id="bDone">סיימתי קטע</button>
  </div>`;
  $('#pt').textContent = P.title;
  $('#bk').onclick = async () => { await flush(); home(); };
  $('#bMap').onclick = openMap;
  $('#bDense').onclick = () => { dense = !dense; LS.set('ip.dense', dense); $('.rd').classList.toggle('dense', dense); $('#bDense').classList.toggle('on', dense); relayout(); };
  $('#bA').onclick = sizeMenu;
  $('#bExp').onclick = exportMenu;
  $('#bDone').onclick = () => startChunk();
  $('#pNext').onclick = () => turn(1); $('#pPrev').onclick = () => turn(-1);
  render(); bindPen();
  const me = mapEndIdx(); const L = live();
  const target = L[Math.min(L.length - 1, me + 1)]; if (target && me >= 0) goToPara(target.id, false);
}
function render() { if (!P || !$('#cols')) return; ensure(); const keep = firstVisible(); renderText(); relayout(keep); updateProg(); }

/* ---------- text ---------- */
function renderText() {
  const H = heads(), byAt = {}; H.forEach(h => (byAt[h.at] ||= []).push(h));
  const me = mapEndIdx(), nums = numbers(), L = live();
  let html = '';
  L.forEach((p, i) => {
    (byAt[p.id] || []).forEach(h => { html += `<div class="hd lv${h.lv}" data-h="${h.id}"><span>${esc(h.t)}</span></div>`; });
    if (p.t === 'h') html += `<div class="sh" data-id="${p.id}">${p.html}</div>`;
    else html += `<p class="pp ${p.h.length ? 'linked' : ''}" data-id="${p.id}" data-n="${nums[p.id]}">${p.html}</p>`;
    if (i === me && i < L.length - 1) html += `<div class="mapline"><span>עד כאן מופה</span></div>`;
  });
  $('#cols').innerHTML = html || '<p class="pp">אין טקסט.</p>';
  if (chunk) paintChunk();
}

/* ---------- paged columns ---------- */
let step = 0, cpp = 1;
function relayout(keepId) {
  const f = $flow(), c = $('#cols'); if (!f || !c) return;
  const W = f.clientWidth, Hh = f.clientHeight;
  const size = dense ? Math.max(14, fsz - 5) : fsz;
  document.documentElement.style.setProperty('--fs', size + 'px');
  const gap = dense ? 48 : 72, minCol = size * (dense ? 14 : 18);       // page edge margin = gap/2, so a page is exactly W wide
  cpp = Math.max(1, Math.floor(W / (minCol + gap)));
  const colw = W / cpp - gap;
  Object.assign(c.style, { height: Hh + 'px', columnWidth: colw + 'px', columnGap: gap + 'px', paddingInline: gap / 2 + 'px', width: W + 'px' });
  step = cpp * (colw + gap);
  if (keepId) goToPara(keepId, false); else pageInfo();
}
const pos = () => Math.abs($flow().scrollLeft);
function pages() { return Math.max(1, Math.ceil(($flow().scrollWidth - 2) / step)); }
function pageInfo() { const n = pages(), k = Math.min(n, Math.round(pos() / step) + 1); const el = $('#pNum'); if (el) el.textContent = `${k} / ${n}`; }
function setPage(k, smooth = true) { const f = $flow(); k = Math.max(0, Math.min(pages() - 1, k)); f.scrollTo({ left: -k * step, behavior: smooth ? 'smooth' : 'auto' }); setTimeout(pageInfo, smooth ? 350 : 0); }
function turn(d) { closeSelBar(); setPage(Math.round(pos() / step) + d); }
function pageOf(el) { const f = $flow(), fr = f.getBoundingClientRect(), r = el.getBoundingClientRect(); const fromRight = fr.right - r.right + pos(); return Math.max(0, Math.floor((fromRight + 4) / step)); }
function goToPara(id, smooth = true) { const el = $(`#cols [data-id="${id}"]`); if (el) setPage(pageOf(el), smooth); }
function visibleParas() { const fr = $flow().getBoundingClientRect(); return $$('#cols .pp').filter(el => { for (const r of el.getClientRects()) if (r.right > fr.left + 4 && r.left < fr.right - 4) return true; return false; }); }
function firstVisible() { return $('#cols') ? visibleParas()[0]?.dataset.id : null; }
let snapT;
document.addEventListener('scroll', e => {
  if (e.target.id !== 'flow') return;
  clearTimeout(snapT); snapT = setTimeout(() => { const k = Math.round(pos() / step); if (Math.abs(pos() - k * step) > 2) setPage(k); else pageInfo(); }, 140);
}, true);
addEventListener('resize', () => { if (P && $('#cols')) { const k = firstVisible(); relayout(k); } });
document.addEventListener('keydown', e => {
  if (!P || $('.sheet') || $('.mapov') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
  if (e.key === 'ArrowLeft' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); turn(1); }
  if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); turn(-1); }
});

/* taps: page edges turn pages; a paragraph opens its actions; a heading opens its editor */
document.addEventListener('click', e => {
  if (!P || !$('#flow')?.contains(e.target)) return;
  if (!getSelection().isCollapsed) return;
  const fr = $flow().getBoundingClientRect(), x = e.clientX - fr.left;
  const hd = e.target.closest('.hd');
  if (hd) { editHead(head(hd.dataset.h)); return; }
  const pp = e.target.closest('.pp');
  if (chunk && pp) { setChunkEdge(pp.dataset.id); return; }
  if (x < fr.width * 0.1) { closeBubble(); turn(1); return; }
  if (x > fr.width * 0.9) { closeBubble(); turn(-1); return; }
  if (pp) bubble(pp, e.clientX, e.clientY); else closeBubble();
});

/* ---------- paragraph actions ---------- */
function closeBubble() { $('.bubble')?.remove(); $$('.pp.sel').forEach(x => x.classList.remove('sel')); }
function bubble(pp, x, y) {
  closeBubble(); pp.classList.add('sel');
  const p = para(pp.dataset.id);
  const b = document.createElement('div'); b.className = 'bubble';
  b.innerHTML = `<button data-a="head">כותרת מכאן</button><button data-a="link">${I('link')} שיוך לכותרת${p.h.length ? ` (${p.h.length})` : ''}</button><button data-a="edit">${I('edit')} עריכה</button><span class="bn">פסקה ${pp.dataset.n}</span>`;
  document.body.append(b);
  const w = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
  b.style.top = (y - h - 14 < 60 ? y + 18 : y - h - 14) + 'px';
  b.onclick = ev => {
    const a = ev.target.closest('button')?.dataset.a; if (!a) return; closeBubble();
    if (a === 'head') startChunk(p.id);
    if (a === 'link') linkSheet(p);
    if (a === 'edit') editPara(p);
  };
}
document.addEventListener('pointerdown', e => { if ($('.bubble') && !e.target.closest('.bubble') && !e.target.closest('.pp')) closeBubble(); if ($('.selbar') && !e.target.closest('.selbar') && !e.target.closest('#cols')) closeSelBar(); }, true);
const para = id => P.paras.find(p => p.id === id);

/* ---------- sheets ---------- */
function sheet(html, cls = '') { closeSheet(); const s = document.createElement('div'); s.className = 'sheet ' + cls; s.innerHTML = html; document.body.append(s); return s; }
function closeSheet() { $('.sheet')?.remove(); }

/* ---------- "סיימתי קטע" ---------- */
function startChunk(fromId) {
  closeBubble();
  const L = live(), pos = idxMap();
  let s, e;
  if (fromId) { s = pos[fromId]; const H = heads(); const nx = H.find(h => pos[h.at] > s); e = nx ? pos[nx.at] - 1 : Math.max(s, mapEndIdx()); if (e < s) e = s; }
  else {
    s = mapEndIdx() + 1; while (s < L.length && L[s].t !== 'p') s++;
    if (s >= L.length) { toast('כל הטקסט כבר מופה. אפשר להוסיף כותרת מכל פסקה בנגיעה עליה.'); return; }
    const vis = visibleParas(); const lastVis = vis.length ? pos[vis[vis.length - 1].dataset.id] : s;
    e = Math.max(s, lastVis);
  }
  chunk = { s, e, pick: 'end', lv: lastLv, t: '', sum: '' };
  paintChunk(); chunkSheet();
}
function setChunkEdge(id) {
  const k = idxMap()[id];
  if (chunk.pick === 'start') { chunk.s = Math.min(k, chunk.e); } else { chunk.e = Math.max(k, chunk.s); }
  paintChunk(); chunkInfo();
}
function paintChunk() {
  const L = live();
  $$('#cols .pp').forEach(el => el.classList.remove('inchunk', 'cstart', 'cend'));
  if (!chunk) return;
  for (let k = chunk.s; k <= chunk.e; k++) { const el = $(`#cols .pp[data-id="${L[k]?.id}"]`); el?.classList.add('inchunk'); }
  $(`#cols [data-id="${L[chunk.s]?.id}"]`)?.classList.add('cstart'); $(`#cols [data-id="${L[chunk.e]?.id}"]`)?.classList.add('cend');
}
function chunkInfo() {
  const L = live().slice(chunk.s, chunk.e + 1).filter(p => p.t === 'p'), n = numbers();
  const el = $('#cinfo'); if (el) el.innerHTML = `פסקאות <b>${n[L[0]?.id] ?? ''}–${n[L[L.length - 1]?.id] ?? ''}</b> · ${fmt(L.reduce((s, p) => s + wc(p), 0))} מילים`;
}
function chunkSheet() {
  const s = sheet(`
    <div class="srow"><b class="stitle">כותרת לקטע</b><span id="cinfo" class="muted"></span><span style="flex:1"></span>
      <div class="seg" id="pick"><button data-p="start">תחילת הקטע</button><button data-p="end" class="on">סוף הקטע</button></div></div>
    <div class="hint">אפשר לסמן בטקסט (אצבע או עיפרון) את כל הקטע, או לגעת בפסקה כדי להזיז את ${'<span id="pickw">סוף</span>'} הקטע.</div>
    <div class="srow"><div class="seg lvseg" id="lv">${[1, 2, 3].map(l => `<button data-l="${l}" class="${l === chunk.lv ? 'on' : ''}">רמה ${l}</button>`).join('')}</div></div>
    <div class="srow"><input id="ht" class="big" placeholder="מה היה כאן?" autocomplete="off" enterkeyhint="done"><button class="mic" id="hm" aria-label="אמירה בקול">${I('mic')}</button></div>
    <details id="sumd"><summary>+ סיכום (לא חובה)</summary><div class="srow"><textarea id="hs2" rows="3" placeholder="כמה משפטים על הקטע"></textarea><button class="mic" id="sm" aria-label="סיכום בקול">${I('mic')}</button></div></details>
    <div class="srow end"><button class="btn" id="cx">ביטול</button><button class="btn pri" id="ok">שמירה</button></div>`, 'chunk');
  chunkInfo();
  $$('#pick button', s).forEach(b => b.onclick = () => { chunk.pick = b.dataset.p; $$('#pick button', s).forEach(x => x.classList.toggle('on', x === b)); $('#pickw').textContent = b.dataset.p === 'start' ? 'תחילת' : 'סוף'; const L = live(); goToPara(L[b.dataset.p === 'start' ? chunk.s : chunk.e].id); });
  $$('#lv button', s).forEach(b => b.onclick = () => { chunk.lv = +b.dataset.l; $$('#lv button', s).forEach(x => x.classList.toggle('on', x === b)); });
  const ht = $('#ht', s);
  ht.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveChunk(); } };
  $('#hm', s).onclick = () => voice(ht, true);
  $('#sm', s).onclick = () => { voice($('#hs2', s), false, true); };
  $('#cx', s).onclick = cancelChunk; $('#ok', s).onclick = saveChunk;
  if (matchMedia('(pointer:fine)').matches) ht.focus();
}
function cancelChunk() { chunk = null; paintChunk(); closeSheet(); }
function saveChunk() {
  const t = $('#ht').value.trim(); if (!t) { $('#ht').focus(); $('#ht').classList.add('need'); return; }
  const L = live(), snap = clone(P);
  const h = { id: uid(), at: L[chunk.s].id, lv: chunk.lv, t, sum: ($('#hs2')?.value || '').trim() };
  P.heads.push(h);
  if (chunk.e > mapEndIdx()) P.mapEnd = L[chunk.e].id;
  lastLv = chunk.lv; LS.set('ip.lv', lastLv);
  const keep = L[chunk.e + 1]?.id || L[chunk.e].id;
  chunk = null; closeSheet(); save(); renderText(); relayout(keep); updateProg();
  toast(`נשמרה כותרת: ${t}`, () => { P = snap; save(); render(); });
}
function updateProg() {
  const all = body(), un = unmapped(), done = all.length - un.length;
  const el = $('#prog'); if (el) el.textContent = all.length ? `מופה ${Math.round(done / all.length * 100)}%` : '';
}

/* ---------- edit a heading ---------- */
function editHead(h) {
  if (!h) return;
  const s = sheet(`<div class="srow"><b class="stitle">עריכת כותרת</b><span class="muted">${fmt(hWords(h))} מילים</span></div>
    <div class="srow"><div class="seg lvseg" id="lv">${[1, 2, 3].map(l => `<button data-l="${l}" class="${l === h.lv ? 'on' : ''}">רמה ${l}</button>`).join('')}</div></div>
    <div class="srow"><input id="ht" class="big" value="${esc(h.t)}" enterkeyhint="done"><button class="mic" id="hm">${I('mic')}</button></div>
    <div class="srow"><textarea id="hs2" rows="3" placeholder="סיכום (לא חובה)">${esc(h.sum || '')}</textarea><button class="mic" id="sm">${I('mic')}</button></div>
    <div class="srow end"><button class="btn danger" id="del">מחיקת הכותרת</button><span style="flex:1"></span><button class="btn" id="cx">ביטול</button><button class="btn pri" id="ok">שמירה</button></div>`);
  let lv = h.lv;
  $$('#lv button', s).forEach(b => b.onclick = () => { lv = +b.dataset.l; $$('#lv button', s).forEach(x => x.classList.toggle('on', x === b)); });
  $('#hm', s).onclick = () => voice($('#ht', s), true); $('#sm', s).onclick = () => voice($('#hs2', s), false, true);
  $('#cx', s).onclick = closeSheet;
  $('#ok', s).onclick = () => { const t = $('#ht', s).value.trim(); if (!t) return; h.t = t; h.lv = lv; h.sum = $('#hs2', s).value.trim(); save(); closeSheet(); render(); if ($('.mapov')) drawMap(); };
  $('#ht', s).onkeydown = e => { if (e.key === 'Enter') $('#ok', s).click(); };
  $('#del', s).onclick = () => {
    const snap = clone(P); P.heads = P.heads.filter(x => x !== h); P.paras.forEach(p => p.h = p.h.filter(x => x !== h.id));
    save(); closeSheet(); render(); if ($('.mapov')) drawMap();
    toast(`הכותרת "${h.t}" נמחקה`, () => { P = snap; save(); render(); if ($('.mapov')) drawMap(); });
  };
}

/* ---------- link a paragraph to another heading (for rewriting) ---------- */
function linkSheet(arg) {
  const ps = Array.isArray(arg) ? arg : [arg], H = heads();
  if (!H.length) { toast('עדיין אין כותרות. קודם "סיימתי קטע".'); return; }
  const pos = idxMap(), nums = numbers();
  const own = ps.length === 1 ? H.filter(h => { const [a, b] = rangeOf(h, false); const k = pos[ps[0].id]; return k >= a && k < b; }).map(h => h.id) : [];
  const label = ps.length === 1 ? `פסקה ${nums[ps[0].id]}` : `${ps.length} פסקאות (${nums[ps[0].id]}–${nums[ps[ps.length - 1].id]})`;
  const s = sheet(`<div class="srow"><b class="stitle">שיוך ${label} לכותרות</b><span style="flex:1"></span><button class="btn" id="cx">סגירה</button></div>
    <div class="hint">הטקסט כבר שייך לקטע שלו. כאן מוסיפים אותו גם לכותרות אחרות, לשימוש בשכתוב.</div>
    <div class="srow"><input id="lq" class="big" placeholder="חיפוש כותרת" autocomplete="off"><button class="mic" id="lm">${I('mic')}</button></div>
    <div class="hlist" id="hl"></div>`, 'tall');
  const draw = () => {
    const q = norm($('#lq', s).value);
    $('#hl', s).innerHTML = H.filter(h => !q || norm(h.t).includes(q)).map(h => {
      const on = ps.every(p => p.h.includes(h.id)), mine = own.includes(h.id);
      return `<button class="hrow lv${h.lv} ${on ? 'on' : ''} ${mine ? 'mine' : ''}" data-h="${h.id}" ${mine ? 'disabled' : ''}><span class="ck">${on || mine ? I('check') : ''}</span><span>${esc(h.t)}</span>${mine ? '<span class="muted">הקטע שלה</span>' : ''}</button>`;
    }).join('');
    $$('#hl [data-h]', s).forEach(b => b.onclick = () => {
      const id = b.dataset.h, all = ps.every(p => p.h.includes(id));
      ps.forEach(p => { p.h = all ? p.h.filter(x => x !== id) : (p.h.includes(id) ? p.h : [...p.h, id]); $(`#cols .pp[data-id="${p.id}"]`)?.classList.toggle('linked', p.h.length > 0); });
      save(); draw();
    });
  };
  $('#lq', s).oninput = draw; $('#lm', s).onclick = () => voice($('#lq', s), false, false, draw);
  $('#cx', s).onclick = closeSheet; draw();
}

/* ---------- text selection: finger (native long-press) or Pencil (drag right away) ---------- */
const caretAt = (x, y) => {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const c = document.caretPositionFromPoint?.(x, y); if (!c) return null;
  const r = document.createRange(); r.setStart(c.offsetNode, c.offset); return r;
};
let pen = null, lastTurn = 0;
function bindPen() {
  const f = $flow(); if (!f || f._pen) return; f._pen = 1;
  f.addEventListener('touchstart', e => {
    const t = e.touches[0];
    if (!t || (t.touchType !== 'stylus' && !window.__penTest) || e.touches.length > 1 || !e.target.closest('#cols')) return;
    e.preventDefault();                                   // העיפרון מסמן, לא גולל
    closeSelBar(); closeBubble();
    const r = caretAt(t.clientX, t.clientY); if (!r) return;
    pen = { node: r.startContainer, off: r.startOffset, x: t.clientX, y: t.clientY, moved: false };
    getSelection().removeAllRanges();
  }, { passive: false });
  f.addEventListener('touchmove', e => {
    if (!pen) return; e.preventDefault();
    const t = e.touches[0]; if (!t) return;
    if (!pen.moved && Math.hypot(t.clientX - pen.x, t.clientY - pen.y) < 4) return;
    pen.moved = true;
    const r = caretAt(t.clientX, t.clientY);
    if (r && $('#cols').contains(r.startContainer)) { try { getSelection().setBaseAndExtent(pen.node, pen.off, r.startContainer, r.startOffset); } catch {} }
    const fr = f.getBoundingClientRect(), now = Date.now();
    if (now - lastTurn > 800) { if (t.clientX < fr.left + 30) { lastTurn = now; turn(1); } else if (t.clientX > fr.right - 30) { lastTurn = now; turn(-1); } }
  }, { passive: false });
  const end = e => {
    if (!pen) return; const p0 = pen; pen = null;
    if (!p0.moved) {                                      // נגיעה בעיפרון = כמו נגיעה באצבע
      const el = document.elementFromPoint(p0.x, p0.y);
      el?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: p0.x, clientY: p0.y }));
      return;
    }
    selSettled();
  };
  f.addEventListener('touchend', end); f.addEventListener('touchcancel', end);
}
function selParas() {
  const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return [];
  const cols = $('#cols'); if (!cols || !cols.contains(s.anchorNode) && !cols.contains(s.focusNode)) return [];
  return $$('#cols .pp').filter(el => s.containsNode(el, true)).map(el => para(el.dataset.id)).filter(Boolean);
}
let selT;
document.addEventListener('selectionchange', () => { if (!P || pen) return; clearTimeout(selT); selT = setTimeout(selSettled, 450); });
function closeSelBar() { $('.selbar')?.remove(); }
function selSettled() {
  if (pen || !P || $('.mapov') || $('.sheet:not(.chunk)')) return;
  const ps = selParas(); if (!ps.length) { closeSelBar(); return; }
  const pos = idxMap();
  if (chunk) {                                             // בזמן "סיימתי קטע": הסימון קובע את גבולות הקטע
    chunk.s = pos[ps[0].id]; chunk.e = pos[ps[ps.length - 1].id]; paintChunk(); chunkInfo(); return;
  }
  closeBubble(); closeSelBar();
  const s = getSelection(), rect = s.getRangeAt(0).getBoundingClientRect(), nums = numbers();
  const b = document.createElement('div'); b.className = 'selbar';
  b.innerHTML = `<span class="bn">${ps.length === 1 ? 'פסקה ' + nums[ps[0].id] : ps.length + ' פסקאות'}</span>
    <button data-a="head">כותרת לקטע הזה</button><button data-a="link">${I('link')} שיוך לכותרת</button><button data-a="copy">העתקה</button><button data-a="x" aria-label="ביטול">${I('x')}</button>`;
  document.body.append(b);
  const w = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)) + 'px';
  b.style.top = (rect.bottom + h + 70 < innerHeight ? rect.bottom + 54 : Math.max(64, rect.top - h - 60)) + 'px';
  b.onpointerdown = ev => ev.preventDefault();             // לא לאבד את הסימון בלחיצה
  b.onclick = ev => {
    const a = ev.target.closest('button')?.dataset.a; if (!a) return;
    const text = s.toString(); closeSelBar();
    if (a === 'copy') { navigator.clipboard?.writeText(text).then(() => toast('הועתק')).catch(() => toast('ההעתקה לא הצליחה')); return; }
    s.removeAllRanges();
    if (a === 'head') startChunkRange(pos[ps[0].id], pos[ps[ps.length - 1].id]);
    if (a === 'link') linkSheet(ps);
  };
}
function startChunkRange(s, e) { closeBubble(); chunk = { s, e, pick: 'end', lv: lastLv }; paintChunk(); chunkSheet(); }

/* ---------- edit a paragraph ---------- */
function editPara(p) {
  const s = sheet(`<div class="srow"><b class="stitle">עריכת פסקה ${numbers()[p.id]}</b></div>
    <div class="etext" contenteditable="true" dir="rtl">${p.html}</div>
    <div class="srow end"><button class="btn" id="cx">ביטול</button><button class="btn pri" id="ok">שמירה</button></div>`, 'tall');
  $('#cx', s).onclick = closeSheet;
  $('#ok', s).onclick = () => { p.html = clean($('.etext', s).innerHTML) || p.html; save(); closeSheet(); render(); };
}

/* ---------- MAP ---------- */
let mapSums = LS.get('ip.mapsum', true);
function openMap() { closeBubble(); const o = document.createElement('div'); o.className = 'mapov'; document.body.append(o); drawMap(); }
function drawMap() {
  const o = $('.mapov'); if (!o) return;
  const H = heads(), un = unmapped(), all = body();
  const tw = all.reduce((s, p) => s + wc(p), 0), uw = un.reduce((s, p) => s + wc(p), 0);
  o.innerHTML = `<div class="mhead"><h2>מפת ${esc(P.title)}</h2><span class="muted">${H.length} כותרות · מופה ${all.length ? Math.round((all.length - un.length) / all.length * 100) : 0}%</span><span style="flex:1"></span>
      <button class="tb ${mapSums ? 'on' : ''}" id="ms">סיכומים</button><button class="ib" id="mx" aria-label="סגירה">${I('x')}</button></div>
    <div class="mbody">${H.length ? H.map(h => {
      const ln = linkedTo(h).length;
      return `<div class="mrow lv${h.lv}" data-h="${h.id}"><button class="mgo" data-h="${h.id}"><span class="mt">${esc(h.t)}</span><span class="mw">${fmt(hWords(h))} מילים${ln ? ` · ${I('link')} ${ln}` : ''}</span></button>
        <span class="mlv"><button data-d="-1" aria-label="רמה גבוהה יותר">${I('right')}</button><button data-d="1" aria-label="רמה נמוכה יותר">${I('left')}</button></span>
        <button class="ib" data-e="${h.id}" aria-label="עריכה">${I('edit')}</button>
        ${mapSums && h.sum ? `<div class="msum">${esc(h.sum)}</div>` : ''}</div>`;
    }).join('') : '<p class="empty">עדיין אין כותרות. בזמן הקריאה, "סיימתי קטע" כותב כותרת למה שקראת.</p>'}
    ${un.length ? `<button class="mun" id="mun">טרם מופה: ${un.length} פסקאות · ${fmt(uw)} מילים${tw ? ` (${Math.round(uw / tw * 100)}%)` : ''} – להמשך הקריאה</button>` : ''}</div>`;
  $('#mx', o).onclick = () => o.remove();
  $('#ms', o).onclick = () => { mapSums = !mapSums; LS.set('ip.mapsum', mapSums); drawMap(); };
  $$('.mgo', o).forEach(b => b.onclick = () => { o.remove(); const h = head(b.dataset.h); goToHead(h); });
  $$('[data-e]', o).forEach(b => b.onclick = () => editHead(head(b.dataset.e)));
  $$('.mlv button', o).forEach(b => b.onclick = () => { const h = head(b.closest('.mrow').dataset.h); h.lv = Math.max(1, Math.min(3, h.lv + +b.dataset.d)); save(); renderText(); drawMap(); });
  $('#mun', o)?.addEventListener('click', () => { o.remove(); if (un[0]) goToPara(un[0].id); });
}
function goToHead(h) { const el = $(`#cols .hd[data-h="${h.id}"]`); if (el) setPage(pageOf(el)); }

/* ---------- voice ---------- */
let rec = null;
function voice(inp, submitOnTitle, append, after) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = inp.parentElement.querySelector('.mic');
  if (rec) { try { rec.stop(); } catch {} return; }
  const fallback = msg => { btn?.classList.remove('rec'); inp.focus(); if (msg) toast(msg); };
  if (!SR) return fallback('הזיהוי הקולי לא זמין כאן – אפשר להכתיב במיקרופון של המקלדת');
  rec = new SR(); rec.lang = 'he-IL'; rec.interimResults = true; rec.continuous = false;
  const base = append && inp.value.trim() ? inp.value.trim() + ' ' : '';
  btn?.classList.add('rec');
  rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; inp.value = base + t; after && after(); };
  rec.onerror = e => { if (e.error === 'no-speech' || e.error === 'aborted') return; rec = null; fallback(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'אין גישה לזיהוי קולי – אפשר להכתיב במיקרופון של המקלדת' : 'הזיהוי הקולי נכשל – אפשר להכתיב במקלדת'); };
  rec.onend = () => { rec = null; btn?.classList.remove('rec'); after && after(); };
  try { rec.start(); } catch { rec = null; fallback('הזיהוי הקולי לא הופעל – אפשר להכתיב במקלדת'); }
}

/* ---------- size & export ---------- */
function sizeMenu() {
  const s = sheet(`<div class="srow"><b class="stitle">גודל אות</b><span style="flex:1"></span>
    <button class="btn" id="m">א−</button><span id="v" class="muted"></span><button class="btn" id="p">א+</button><button class="btn" id="cx">סגירה</button></div>`, 'small');
  const show = () => $('#v', s).textContent = fsz;
  $('#m', s).onclick = () => { fsz = Math.max(15, fsz - 1); LS.set('ip.fsz', fsz); show(); relayout(firstVisible()); };
  $('#p', s).onclick = () => { fsz = Math.min(32, fsz + 1); LS.set('ip.fsz', fsz); show(); relayout(firstVisible()); };
  $('#cx', s).onclick = closeSheet; show();
}
function exportMenu() {
  const s = sheet(`<div class="srow"><b class="stitle">ייצוא</b><span style="flex:1"></span><button class="btn" id="cx">סגירה</button></div>
    <div class="srow"><button class="btn pri" id="e1">Word לפי המפה</button><button class="btn" id="e2">גיבוי השיעור</button></div>`, 'small');
  $('#cx', s).onclick = closeSheet;
  $('#e1', s).onclick = () => { closeSheet(); exportMapDoc(); };
  $('#e2', s).onclick = () => { closeSheet(); download(new Blob([JSON.stringify({ app: 'masechet', v: APP_VERSION, projects: [P] })], { type: 'application/json' }), `${P.title}-גיבוי-${stamp()}.json`); };
}
function exportMapDoc() {
  const D = docx, nums = numbers(), C = makeCommenter(), out = [];
  const HL = [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  const firstAt = heads()[0] ? idxMap()[heads()[0].at] : live().length;
  const pre = live().slice(0, firstAt).filter(p => p.t === 'p' && mapEndIdx() >= 0 && idxMap()[p.id] <= mapEndIdx());
  pre.forEach(p => out.push(C.para(runsFromHtml(p.html), `פסקה ${nums[p.id]}`)));
  for (const h of heads()) {
    out.push(new D.Paragraph({ heading: HL[h.lv - 1], bidirectional: true, children: [new D.TextRun({ text: h.t, rightToLeft: true })] }));
    if (h.sum) out.push(new D.Paragraph({ bidirectional: true, spacing: { after: 200 }, children: [new D.TextRun({ text: h.sum, rightToLeft: true, italics: true, italicsComplexScript: true, color: '555555' })] }));
    parasOf(h, false).forEach(p => out.push(C.para(runsFromHtml(p.html), `פסקה ${nums[p.id]}`)));
    linkedTo(h).forEach(p => out.push(C.para(runsFromHtml(p.html), `פסקה ${nums[p.id]} · שויכה לכאן ממקום אחר`)));
  }
  const un = unmapped();
  if (un.length) {
    out.push(new D.Paragraph({ heading: HL[0], bidirectional: true, children: [new D.TextRun({ text: 'נספח: טקסט שטרם מופה', rightToLeft: true })] }));
    un.forEach(p => out.push(C.para(runsFromHtml(p.html), `פסקה ${nums[p.id]}`)));
  }
  exportDoc(out, C.comments, 'מפה');
}

/* ---------- boot ---------- */
(async function boot() {
  await DB.open();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
  const id = location.hash.slice(1);
  if (id && await DB.get(id)) openProject(id); else home();
  if (Sync.key) Sync.schedule(200);
})();
