/* מסכת – משטח עריכה אחד: הטקסט כולו במקום אחד, ושורות שמתחילות ב־# הן נושאים (## חוליה). השלד נבנה מהן. */
'use strict';
const EDITOR_V = '2026-12-31.82';

/* ---------- זיהוי כותרות ---------- */
const HRE = /^\s*(#{1,6})\s*/;
const hLevel = txt => { const m = txt.match(HRE); return m ? Math.min(2, m[1].length) : 0; };
const hName = txt => txt.replace(HRE, '').trim();
const normName = s => s.replace(/[.,:;!?"'״׳()\-–]/g, '').replace(/\s+/g, ' ').trim();
const ptext = p => plain(p.html).replace(/\n/g, ' ');

/* ---------- המרה חד־פעמית של שיעורים מהשיטה הקודמת ---------- */
function migrate(P) {
  if (P.fmt === 2) return;
  P.legacy = { paras: clone(P.paras), topics: clone(P.topics || []) };   // גיבוי – לא נמחק
  const tn = id => (P.topics || []).find(t => t.id === id);
  const out = []; let curTop = null, curKid = null;
  for (const p of P.paras) {
    if (p.del) continue;
    if (p.t === 'h') {
      const t = plain(p.html).trim();
      if (!HRE.test(t)) p.html = (p.lvl > 1 ? '## ' : '# ') + p.html;
      out.push(p); continue;
    }
    const t = p.a && p.a.length ? tn(p.a[0]) : null;
    if (t) {
      const top = t.parent ? tn(t.parent) : t, kid = t.parent ? t : null;
      if (top && top.id !== curTop) { out.push({ id: uid(), t: 'h', lvl: 1, html: '# ' + esc(top.name), a: [] }); curTop = top.id; curKid = null; }
      if (kid && kid.id !== curKid) { out.push({ id: uid(), t: 'h', lvl: 2, html: '## ' + esc(kid.name), a: [] }); curKid = kid.id; }
    }
    out.push(p);
  }
  P.paras = out; P.fmt = 2;
}

/* ---------- מבנה: מקטעים לפי הכותרות ---------- */
function sections() {                                               // [{h: para|null, lvl, name, paras:[...]}]
  const S = []; let cur = { h: null, lvl: 0, name: '', paras: [] };
  for (const p of P.paras) {
    if (p.del) continue;
    const t = ptext(p), l = hLevel(t);
    if (l) { if (cur.h || cur.paras.length) S.push(cur); cur = { h: p, lvl: l, name: hName(t), paras: [] }; }
    else cur.paras.push(p);
  }
  if (cur.h || cur.paras.length) S.push(cur);
  return S;
}
const pWords = p => { const t = ptext(p).trim(); return t ? t.split(/\s+/).length : 0; };
function skeleton() {                                               // נושאים (רמה 1) עם החוליות והמילים שלהם
  const S = sections(), tops = [];
  let cur = null;
  for (const s of S) {
    const w = s.paras.reduce((a, p) => a + pWords(p), 0);
    if (s.lvl === 1 || !s.h) { cur = { ...s, w, kids: [] }; tops.push(cur); }
    else { if (!cur) { cur = { h: null, lvl: 0, name: '', paras: [], w: 0, kids: [] }; tops.push(cur); } cur.kids.push({ ...s, w }); cur.w += w; }
  }
  return tops;
}
function topicNames() {                                             // שמות ייחודיים לפי סדר הופעה, עם מספר הופעות
  const m = new Map();
  for (const t of skeleton()) if (t.h) { const k = normName(t.name); if (!m.has(k)) m.set(k, { name: t.name, n: 0, w: 0, lvl: 1 }); const o = m.get(k); o.n++; o.w += t.w; }
  return [...m.values()];
}
function allHeadingNames(lvl) { const s = new Set(); for (const p of P.paras) { const t = ptext(p); if (hLevel(t) === lvl && hName(t)) s.add(hName(t)); } return [...s]; }

/* ---------- המסך ---------- */
function openProject(id) { return openProject2(id); }
async function openProject2(id) {
  P = await DB.get(id); if (!P) return home();
  P.order ||= {}; P.recent ||= []; P.cards ||= [];
  if (P.fmt !== 2) { migrate(P); save(); }
  view = { mode: P.rd?.on ? 'seg' : 'read', topic: null };
  history.replaceState(null, '', '#' + id);
  $('#app').innerHTML = `<div class="proj ed2">
    <div class="top">
      <button class="ib" id="pb" aria-label="לכל השיעורים">${ic('back')}</button>
      <button class="ib drawerbtn" id="pd" aria-label="שלד">${ic('menu')}</button>
      <div class="title" id="pt" contenteditable="plaintext-only" spellcheck="false"></div>
      <span class="sp"></span>
      <button id="syncbtn" class="ib" title="סנכרון" aria-label="סנכרון"><span id="syncst" class="syncst ${Sync.key ? Sync.state : 'off'}" title="${SYNC_LABEL[Sync.key ? Sync.state : 'off']}"></span></button>
      <button class="nbtn" id="pnotes" title="כל הפתקים של השיעור">${ic('note')}<span>פתקים</span><i id="pncnt"></i></button>
      <div class="seg panes" id="panes" role="group" aria-label="חלונות"><button data-m="draft">טיוטה</button><button data-m="both" class="pboth">שניהם</button><button data-m="src">מקור</button></div>
      <button class="ib" id="px" data-pop aria-label="ייצוא">${ic('down')}</button>
    </div>
    <aside class="side" id="side"></aside><div class="scrim" id="scrim"></div>
    <main class="main" id="main"><div class="col" id="col"></div></main>
    <div class="splitter" id="splitter" role="separator" aria-orientation="vertical" aria-label="גודל החלונות" tabindex="0"></div>
    <section class="draft" id="draft" aria-label="טיוטה"></section>
    <aside class="lnkp" id="lnkp" aria-label="המקורות של הפסקה" hidden></aside></div>`;
  $('#pt').textContent = P.title;
  $('#pnotes').onclick = () => setMode(view.mode === 'notes' ? 'read' : 'notes');
  initPanes();
  $('#pt').oninput = () => { P.title = $('#pt').textContent.trim() || 'שיעור ללא שם'; save(); };
  $('#pt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  $('#syncbtn').onclick = syncDialog;
  $('#pb').onclick = async () => { await flush(); home(); };
  $('#pd').onclick = () => $('.proj').classList.add('drawer');
  $('#scrim').onclick = () => $('.proj').classList.remove('drawer');
  $('#px').onclick = () => {
    const pop = openPop($('#px'), `<div class="menu">${P.tp ? '<button data-a="lg">Word – שלד לוגי (נושאים וטיעונים)</button>' : ''}<button data-a="fl">Word – הטקסט כמו שהוא, עם הכותרות</button><button data-a="sk">Word – לפי השלד (כל נושא עם כל החומר שלו)</button>${draftParas().length ? '<button data-a="dr">Word – הטיוטה</button>' : ''}<button data-a="bk">גיבוי השיעור (קובץ)</button><hr><button data-a="tm">בנק מונחים</button>${P.cl ? '<button data-a="raw">התמלול הגולמי</button><button data-a="rawdl">הורדת התמלול הגולמי</button>' : ''}</div>`);
    pop.onclick = e => { const a = e.target.closest('button')?.dataset.a; closePop(); syncEd();
      if (a === 'lg') exportLogic(); if (a === 'sk') exportSkeleton(); if (a === 'dr') exportDraft(); if (a === 'fl') exportFlow(); if (a === 'tm') termsDialog(); if (a === 'raw') rawView(null);
      if (a === 'rawdl') download(new Blob([P.raw || ''], { type: 'text/plain;charset=utf-8' }), `${P.title} – תמלול גולמי.txt`);
      if (a === 'bk') { download(new Blob([JSON.stringify({ app: 'masechet', v: APP_VERSION, projects: [P] })], { type: 'application/json' }), `${P.title}-גיבוי-${stamp()}.json`); localStorage.setItem('masechet.lastBackup', Date.now()); } };
  };
  render();
}

function go(mode, name, focusPid) {
  syncEd();
  view = { mode, topic: name ?? null };
  $('.proj')?.classList.remove('drawer');
  render(); $('#main').scrollTop = 0;
  if (focusPid) jumpTo(focusPid);
}
function render() {
  if (!P || !$('.ed2')) return;
  $('.proj').classList.toggle('segm', view.mode === 'seg' || view.mode === 'notes');
  if (view.mode !== 'notes') $('#col').classList.remove('ntwide');
  tpNorm(); renderSide();
  const st = $('#main').scrollTop;
  if (view.mode === 'topic' && view.topic) renderGather(view.topic); else if (view.mode === 'flow') renderFlow(); else if (view.mode === 'topics') renderTopics(); else if (view.mode === 'seg') renderSegs(); else if (view.mode === 'notes') renderNotes(); else renderEditor();
  $('#main').scrollTop = st;
  if (panes.m !== 'src' && !$('#draft')?.contains(document.activeElement)) renderDraft();
}

/* ---------- טיוטה: חלון כתיבה חופשית לצד המקור ---------- */
const panes = { m: LS.get('panes', 'src'), w: LS.get('paneW', 0.5) };     // w = החלק של הטיוטה מהרוחב
function initPanes() {
  $$('#panes button').forEach(b => b.onclick = () => setPanes(b.dataset.m));
  const sp = $('#splitter'), proj = $('.proj');
  sp.onpointerdown = e => {
    e.preventDefault(); sp.setPointerCapture(e.pointerId); proj.classList.add('resizing');
    const mr = $('#main').getBoundingClientRect(), dr = $('#draft').getBoundingClientRect();
    const left = Math.min(mr.left, dr.left), right = Math.max(mr.right, dr.right), tot = right - left;
    sp.onpointermove = ev => { panes.w = Math.max(.15, Math.min(.85, (right - ev.clientX) / tot)); layoutPanes(); };
    sp.onpointerup = sp.onpointercancel = () => { sp.onpointermove = null; proj.classList.remove('resizing'); LS.set('paneW', panes.w); positionGut?.(); };
  };
  sp.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); panes.w = Math.max(.15, Math.min(.85, panes.w + (e.key === 'ArrowLeft' ? .03 : -.03))); layoutPanes(); LS.set('paneW', panes.w); } };
  LK.hide = false; LK.pid = null;
  setPanes(hasLinks() ? LS.get('panes.' + P.id, innerWidth > 640 ? 'both' : 'draft') : LS.get('panes', 'src'), true);
}
/* ---------- קישור בין פסקה בטיוטה לפסקאות המקור שלה (draft.paras[i].refs) ---------- */
const LK = { on: LS.get('lnk', true), hide: false, blk: null, sig: '' };
function hasLinks() { return draftParas().some(d => d.refs && d.refs.length); }
function linkHead(i) {                                              // הכותרת הקרובה שמעל הפסקה במקור
  for (; i >= 0; i--) if (P.paras[i].t === 'h') return hName(ptext(P.paras[i]));
  return '';
}
function showLinks(blk) {
  const box = $('#lnkp'); if (!box) return;
  if (LK.blk && LK.blk !== blk) LK.blk.classList.remove('cur');
  const ids = (blk?.dataset.refs || '').split(' ').filter(Boolean);
  if (!LK.on || LK.hide || panes.m === 'src' || !ids.length) { box.hidden = true; LK.sig = ''; $('.proj')?.classList.remove('haslnk'); if (blk && ids.length) blk.classList.remove('cur'); LK.blk = blk || null; return; }
  LK.blk = blk; blk.classList.add('cur');
  const sig = ids.join(' '); if (sig === LK.sig && !box.hidden) return;
  LK.sig = sig;
  const at = new Map(P.paras.map((p, i) => [p.id, i])), rows = ids.map(id => at.get(id)).filter(i => i != null).sort((a, b) => a - b);
  let last = null;
  box.innerHTML = `<div class="lnkbar"><b>${rows.length === 1 ? 'פסקה אחת מהמקור' : rows.length + ' פסקאות מהמקור'}</b><span class="sp"></span><button data-lkx>${panes.m === 'both' && innerWidth > 640 ? 'לכל המקור' : 'סגירה'}</button></div>
    <div class="lnklist">${rows.map(i => { const p = P.paras[i], h = linkHead(i), hd = h !== last ? `<h4>${esc(h)}</h4>` : ''; last = h; return `${hd}<div class="lnkpara${p.q ? ' q' : ''}">${p.html}<button data-lkj="${p.id}">למקום במקור ←</button></div>`; }).join('')}</div>`;
  box.hidden = false; $('.proj').classList.add('haslnk'); box.scrollTop = 0;
  if (panes.m === 'draft' || innerWidth <= 640) requestAnimationFrame(() => { if (!blk.isConnected || box.hidden) return; const b = blk.getBoundingClientRect(), k = box.getBoundingClientRect(); if (b.top + 40 > k.top) $('#draft').scrollTop += b.top - k.top + Math.min(b.height, 160) + 12; });
  box.onclick = e => {
    if (e.target.closest('[data-lkx]')) { LK.hide = true; showLinks(LK.blk); return; }
    const j = e.target.closest('[data-lkj]'); if (!j) return;
    LK.hide = true; showLinks(LK.blk);
    if (panes.m !== 'both' || innerWidth <= 640) setPanes('src');
    if (view.mode !== 'read') go('read', null, j.dataset.lkj); else jumpTo(j.dataset.lkj);
  };
}
document.addEventListener('selectionchange', () => {
  if (!P || !$('#dr') || !hasLinks()) return;
  const b = draftBlock(); if (!b || b === LK.blk && (LK.hide || b.dataset.refs === LK.sig)) return;
  if (b !== LK.blk) LK.hide = false;
  showLinks(b);
});
if (window.visualViewport) visualViewport.addEventListener('resize', () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'));
function setPanes(m, quiet) {
  panes.m = m; LS.set(hasLinks() ? 'panes.' + P.id : 'panes', m);
  $$('#panes button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  const proj = $('.proj'); ['src', 'both', 'draft'].forEach(k => proj.classList.toggle('pm-' + k, k === m));
  layoutPanes();
  if (m !== 'src') { renderDraft(); if (!quiet && m === 'draft') $('#dr')?.focus(); }
  if (!quiet) positionGut?.();
  notesGrow();
  showLinks(null);
}
function layoutPanes() {                                           // הטיוטה מימין, בין השלד למקור
  const proj = $('.proj'); if (!proj) return;
  proj.style.gridTemplateColumns = panes.m === 'both' && innerWidth > 640 ? `${document.body.classList.contains('tab') ? '' : 'var(--side) '}minmax(0,${panes.w.toFixed(3)}fr) 7px minmax(0,${(1 - panes.w).toFixed(3)}fr)` : '';
}
addEventListener('resize', () => { if ($('.ed2')) layoutPanes(); });
function draftParas() { return (P.draft && P.draft.paras) || []; }
function renderDraft() {
  const box = $('#draft'); if (!box || !P) return;
  const has = draftParas().length;
  box.innerHTML = `<div class="dbar" id="dbar"><b>טיוטה</b>
      <button data-h="1" title="נושא (# בתחילת שורה, Ctrl+1)"><b>#</b> נושא</button>
      <button data-h="2" title="חוליה (## בתחילת שורה, Ctrl+2)"><b>##</b> חוליה</button>
      <button data-q title="סימון הפסקה כמקור (ציטוט)">מקור</button>
      <button data-find class="ico" title="חיפוש בטיוטה (Ctrl+F)" aria-label="חיפוש בטיוטה"><svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      ${hasLinks() ? `<button data-lk class="${LK.on ? 'on' : ''}" title="כשעומדים על פסקה בטיוטה, מוצגות הפסקאות שלה מהמקור">מקורות לפסקה</button>` : ''}
      <span class="dwc" id="dwc"></span><span class="sp"></span>
      ${has ? '<button id="dexp" title="ייצוא הטיוטה לקובץ Word">Word</button>' : ''}${hasLinks() ? '' : `<button id="dimp" title="הטקסט עם השינויים שעשית במקטעים, עם שורות הנושאים, בלי הפתקים">ייבוא מהמקטעים</button><button id="dimpo" title="המקור כפי שהיה בהתחלה">ייבוא מהמקור</button>`}</div>
    ${findbarHTML("d")}
    <div class="dcol" id="dcol">${has ? '' : '<div class="dempty">הטיוטה ריקה. אפשר לכתוב כאן חופשי, או ללחוץ "ייבוא מהשיעור" כדי להתחיל מהטקסט הקיים.</div>'}
      <div id="dr" class="ed dr" contenteditable="true" dir="rtl" spellcheck="false">${draftParas().map(d => `<p class="${d.k === 'q' ? 'q' : ''}"${d.refs && d.refs.length ? ` data-refs="${esc(d.refs.join(' '))}"` : ''}>${d.html || '<br>'}</p>`).join('') || '<p><br></p>'}</div></div>`;
  applyPref();
  const dr = $('#dr'); let t = null;
  const mark = () => { for (const b of dr.children) { const l = hLevel(b.textContent); b.classList.toggle('dh', l === 1); b.classList.toggle('dh2', l === 2); } };
  mark();
  dr.addEventListener('input', () => { mark(); clearTimeout(t); t = setTimeout(() => { syncDraft(); markNotes(); if (FS.open && FS.p === 'd') findRun(false); }, 300); $('.dempty')?.remove(); });
  dr.addEventListener('blur', syncDraft);
  dr.addEventListener('paste', edPaste);
  dr.addEventListener('keydown', e => {
    if (e.key === 'Escape' && FS.open) { closeFind(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); wordNav(e.key, e.shiftKey); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === '1' || e.key === '2')) { e.preventDefault(); const b = draftBlock(); if (b) { draftHeading(b, +e.key); mark(); syncDraft(); } }
  });
  $$('#dbar button').forEach(b => b.addEventListener('mousedown', e => e.preventDefault()));
  $('#dbar').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.id) return;
    if (b.dataset.find != null) { dr.focus(); openFind(); return; }
    if (b.dataset.lk != null) { LK.on = !LK.on; LS.set('lnk', LK.on); b.classList.toggle('on', LK.on); LK.hide = false; showLinks(draftBlock()); return; }
    const blk = draftBlock(); if (!blk) { toast('קודם עומדים בשורה בתוך הטיוטה'); return; }
    if (b.dataset.h) { draftHeading(blk, +b.dataset.h); mark(); }
    if (b.dataset.q != null) blk.classList.toggle('q');
    syncDraft();
  };
  wireFind('d'); markNotes();
  if ($('#dimp')) { $('#dimp').onclick = () => importDraft('segs'); $('#dimpo').onclick = () => importDraft('orig'); }
  if ($('#dexp')) $('#dexp').onclick = exportDraft;
  draftWc();
}
function draftBlock() {
  const s = getSelection(), dr = $('#dr'); if (!s.rangeCount || !dr || !dr.contains(s.anchorNode)) return null;
  let n = s.anchorNode; while (n && n.parentNode !== dr) n = n.parentNode; return n && n.nodeType === 1 ? n : null;
}
function draftHeading(blk, lvl) {                                   // מוסיף/מסיר # בתחילת השורה, כמו במקור
  const t = blk.textContent, cur = hLevel(t), body = t.replace(HRE, '');
  const s = getSelection(); const off = s.rangeCount ? offsetIn(blk, s.anchorNode, s.anchorOffset) - (t.length - body.length) : body.length;
  const pre = cur === lvl ? '' : '#'.repeat(lvl) + ' ';
  blk.textContent = pre + body; blk.classList.remove('q');
  const pos = Math.max(0, Math.min(blk.textContent.length, pre.length + Math.max(0, off)));
  const a = pointAt(blk, pos), r = document.createRange(); r.setStart(a.node, a.off); r.collapse(true); s.removeAllRanges(); s.addRange(r);
}
function syncDraft() {
  const dr = $('#dr'); if (!dr || !P) return;
  const paras = [...dr.children].map(b => ({ html: b.innerHTML === '<br>' ? '' : b.innerHTML, k: b.classList.contains('dh') || b.classList.contains('dh2') ? 'h' : b.classList.contains('q') ? 'q' : '', ...(b.dataset.refs ? { refs: b.dataset.refs.split(' ') } : {}) }));
  while (paras.length && !plain(paras[paras.length - 1].html).trim()) paras.pop();
  const sig = JSON.stringify(paras);
  if (sig === JSON.stringify(draftParas())) return;
  P.draft = { paras, t: Date.now() }; save(); draftWc();
}
function draftWc() { const el = $('#dwc'); if (!el) return; const w = draftParas().reduce((a, d) => a + (plain(d.html).trim() ? plain(d.html).trim().split(/\s+/).length : 0), 0); el.textContent = w ? fmt(w) + ' מילים' : ''; }
function importDraft(from) {
  syncEd(); syncDraft();
  const prev = P.draft ? clone(P.draft) : null;
  const O = (P.original || []).filter(o => plain(o.html || '').trim());
  if (from === 'orig' && !O.length) return toast('לשיעור הזה לא נשמר מקור מקורי');
  const paras = from === 'orig' ? O.map(o => o.t === 'h' ? { html: '#'.repeat(Math.min(2, o.lvl || 1)) + ' ' + o.html, k: 'h' } : { html: o.html, k: hLevel(plain(o.html)) ? 'h' : '' }) : P.paras.filter(p => !p.del && plain(p.html).trim()).map(p => {
    const l = hLevel(ptext(p));
    return l ? { html: p.html, k: 'h' } : { html: p.html, k: p.q ? 'q' : '' };
  });
  P.draft = { paras, t: Date.now() }; save(); renderDraft();
  const w = from === 'orig' ? 'מהמקור' : 'מהמקטעים';
  if (prev && prev.paras && prev.paras.length) toast(`הטיוטה הוחלפה בטקסט ${w}`, () => { P.draft = prev; save(); renderDraft(); });
  else toast(`הטקסט ${w} יובא לטיוטה`);
}

/* ---------- העורך ---------- */
let edT = null, acState = null, edSig = '';
const edPref = { fs: innerWidth <= 640 ? 19 : 23, just: true, ...LS.get('edPref', {}) };
edPref.src = { font: '', size: 90, indent: 1, box: true, italic: false, ...(edPref.src || {}) };   // סגנון מקור      // גודל טקסט ויישור – נשמרים במכשיר
const FONTS = [
  ['Frank', 'פרנק רוהל'], ['David Libre', 'דוד'], ['Noto Serif Hebrew', 'נוטו סריף'], ['Bona Nova', 'בונה נובה'],
  ['Assistant', 'אסיסטנט'], ['Heebo', 'היבו'], ['Rubik', 'רוביק'], ['Miriam Libre', 'מרים'], ['Alef', 'אלף'],
];
function applyPref() {
  const dc = $('#dcol'); if (dc && $('#col')) { const f0 = FONTS.find(x => x[0] === edPref.font) || FONTS[0]; dc.style.setProperty('--edfs', edPref.fs + 'px'); dc.style.setProperty('--edff', `"${f0[0]}", var(--serif)`); dc.classList.toggle('just', !!edPref.just); const sf0 = FONTS.find(x => x[0] === edPref.src.font); dc.style.setProperty('--qff', sf0 ? `"${sf0[0]}", var(--serif)` : 'inherit'); dc.style.setProperty('--qfs', edPref.src.size / 100); dc.style.setProperty('--qind', [0, 28, 64][edPref.src.indent] + 'px'); dc.classList.toggle('qbox', !!edPref.src.box); dc.classList.toggle('qit', !!edPref.src.italic); }
  const dd = $('#draft'); if (dd) { BGS.forEach(([k]) => dd.classList.remove('bg-' + k)); dd.classList.add('bg-' + (edPref.bg || 'paper')); }
  const c = $('#col'); if (!c) return;
  const f = FONTS.find(x => x[0] === edPref.font) || FONTS[0];
  c.style.setProperty('--edfs', edPref.fs + 'px'); c.style.setProperty('--edff', `"${f[0]}", var(--serif)`);
  c.classList.toggle('just', !!edPref.just);
  const m = $('#main'); if (m) { BGS.forEach(([k]) => m.classList.remove('bg-' + k)); m.classList.add('bg-' + (edPref.bg || 'paper')); }
  const sw = $('#bgsw'); if (sw) sw.className = 'sw bg-' + (edPref.bg || 'paper');
  const s = edPref.src, sf = FONTS.find(x => x[0] === s.font);
  c.style.setProperty('--qff', sf ? `"${sf[0]}", var(--serif)` : 'inherit');
  c.style.setProperty('--qfs', s.size / 100);
  c.style.setProperty('--qind', [0, 28, 64][s.indent] + 'px');
  c.classList.toggle('qbox', !!s.box); c.classList.toggle('qit', !!s.italic);
  const n = $('#fontnm'); if (n) { n.textContent = f[1]; n.style.fontFamily = `"${f[0]}"`; }
}
function srcMenu(btn) {
  const s = edPref.src;
  const draw = () => `<div class="menu srcmenu"><div class="srch">סגנון מקור</div>
    <label>גופן<select id="qsf"><option value="">כמו הטקסט</option>${FONTS.map(([f, n]) => `<option value="${f}"${s.font === f ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>גודל<span class="qrow"><button data-d="-5">−</button><b>${s.size}%</b><button data-d="5">+</button></span></label>
    <label>הזחה מימין<span class="qrow">${['בלי', 'קטנה', 'גדולה'].map((n, i) => `<button data-ind="${i}" class="${s.indent === i ? 'on' : ''}">${n}</button>`).join('')}</span></label>
    <label class="chk"><input type="checkbox" id="qsb"${s.box ? ' checked' : ''}> רקע וקו בצד</label>
    <label class="chk"><input type="checkbox" id="qsi"${s.italic ? ' checked' : ''}> נטוי</label>
    <p class="srcnote">חל על כל פסקאות המקור, גם בייצוא ל־Word (גופן, גודל, הזחה ונטוי).</p></div>`;
  const pop = openPop(btn, draw());
  const set = () => { LS.set('edPref', edPref); applyPref(); positionGut(); };
  const bind = () => {
    $('#qsf', pop).onchange = e => { s.font = e.target.value; set(); };
    $('#qsb', pop).onchange = e => { s.box = e.target.checked; set(); };
    $('#qsi', pop).onchange = e => { s.italic = e.target.checked; set(); };
  };
  pop.onclick = e => {
    const d = e.target.closest('[data-d]'), i = e.target.closest('[data-ind]');
    if (d) { s.size = Math.max(60, Math.min(130, s.size + +d.dataset.d)); }
    else if (i) { s.indent = +i.dataset.ind; } else return;
    e.preventDefault(); set(); pop.innerHTML = draw(); bind();
  };
  bind();
}
const BGS = [['paper', 'נייר'], ['sepia', 'ספיה'], ['sepia2', 'ספיה כהה'], ['white', 'לבן'], ['mint', 'ירקרק'], ['night', 'לילה']];
function bgMenu(btn) {
  const cur = edPref.bg || 'paper';
  const pop = openPop(btn, `<div class="menu bgmenu"><div class="srch">רקע לאזור העריכה</div><div class="bgrid">${BGS.map(([k, n]) => `<button data-b="${k}" class="bgo bg-${k}${k === cur ? ' on' : ''}"><span class="smp">אבג</span><span class="nm">${n}</span></button>`).join('')}</div></div>`);
  pop.onmousedown = e => e.preventDefault();
  pop.onclick = e => { const b = e.target.closest('[data-b]'); if (!b) return; edPref.bg = b.dataset.b; LS.set('edPref', edPref); applyPref(); closePop(); };
}
function fontMenu(btn) {
  const cur = edPref.font || FONTS[0][0];
  FONTS.forEach(([f]) => document.fonts?.load(`18px "${f}"`, 'אבג').catch(() => {}));
  const pop = openPop(btn, `<div class="menu fontmenu">${FONTS.map(([f, n]) => `<button data-f="${f}" class="${f === cur ? 'on' : ''}" style="font-family:'${f}'"><span>${n}</span><i>בראשית ברא אלוקים</i></button>`).join('')}</div>`);
  pop.onmousedown = e => e.preventDefault();
  pop.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; edPref.font = b.dataset.f; LS.set('edPref', edPref); applyPref(); closePop(); positionGut(); };
}
function blockHTML(p) {
  const t = ptext(p), l = hLevel(t);
  return `<p class="para${l ? ' h' + l : ''}${l === 1 && isLec(p.id, t) ? ' lec' : ''}${p.q && !l ? ' q' : ''}" data-id="${p.id}"${p.ck != null ? ` data-ck="${p.ck}"` : ''}>${p.html || '<br>'}</p>`;
}
function renderEditor() {
  view.mode = 'read';
  const col = $('#col'); col.onclick = null;
  col.innerHTML = `<div class="edbar" id="edbar">
      <button data-h="1" title="נושא (# בתחילת שורה)"><b>#</b> נושא</button>
      <button data-h="2" title="חוליה (## בתחילת שורה)"><b>##</b> חוליה</button>
      <button data-q title="סימון הפסקה כמקור (ציטוט)">מקור</button>
      <button data-qs class="ico" data-pop title="הגדרת סגנון מקור" aria-label="הגדרת סגנון מקור">⚙</button>
      <span class="sp"></span><span class="edwc" id="edwc"></span>
      <button data-find class="ico" title="חיפוש (Ctrl+F)" aria-label="חיפוש"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      <button data-bg class="ico bgbtn" data-pop title="רקע" aria-label="רקע"><span class="sw" id="bgsw"></span></button>
      <button data-font class="ico fontbtn" data-pop title="גופן" aria-label="גופן"><span id="fontnm"></span> ▾</button>
      <button data-just class="ico${edPref.just ? ' on' : ''}" title="יישור לשני הצדדים" aria-label="יישור לשני הצדדים"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 10h16M4 14h16M4 18h16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg></button>
      <button data-fs="-1" class="ico" title="הקטנת הטקסט" aria-label="הקטנת הטקסט">א<small>−</small></button>
      <button data-fs="1" class="ico" title="הגדלת הטקסט" aria-label="הגדלת הטקסט">א<small>+</small></button>
    </div>
    ${findbarHTML('')}
    <div id="ed" class="ed" contenteditable="true" dir="rtl" spellcheck="false">${P.paras.filter(p => !p.del).map(blockHTML).join('') || '<p class="para"><br></p>'}</div>
    <div id="gut" class="gut"></div><div id="lecs" class="lecs"></div>`;
  edSig = P.paras.filter(p => !p.del).map(p => p.id + '\u0001' + p.html + (p.q ? 'q' : '')).join('\u0002');
  const ed = $('#ed');
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
  ed.addEventListener('input', () => { tidyBlocks(); clearTimeout(edT); edT = setTimeout(() => { syncEd(); renderSide(); clBar(); decorateCards(); lecBars(); markNotes(); if (FS.open && !FS.p) findRun(false); }, 300); autocomplete(); });
  ed.addEventListener('keydown', edKey);
  ed.addEventListener('paste', edPaste);
  ed.addEventListener('blur', () => { setTimeout(() => { if (!$('#ac')?.matches(':hover')) closeAC(); }, 150); syncEd(); });
  document.addEventListener('selectionchange', edSel);
  $$('#edbar button').forEach(b => b.addEventListener('mousedown', e => e.preventDefault()));
  $('#edbar').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.find != null) { openFind(); return; }
    if (b.dataset.font != null) { fontMenu(b); return; }
    if (b.dataset.bg != null) { bgMenu(b); return; }
    if (b.dataset.qs != null) { srcMenu(b); return; }
    if (b.dataset.just != null) { edPref.just = !edPref.just; LS.set('edPref', edPref); applyPref(); b.classList.toggle('on', edPref.just); return; }
    if (b.dataset.fs) { edPref.fs = Math.max(16, Math.min(34, edPref.fs + 2 * b.dataset.fs)); LS.set('edPref', edPref); applyPref(); positionGut(); return; }
    const blk = curBlock(); if (!blk) { toast('קודם עומדים בשורה בתוך הטקסט'); return; }
    if (b.dataset.h) setHeading(blk, +b.dataset.h);
    if (b.dataset.q != null) { blk.classList.toggle('q'); syncEd(); }
  };
  ed.addEventListener('scroll', positionGut);
  applyPref();
  wcLine(); clBar(); decorateCards(); markNotes(); modeBar(); lecBars();
  wireFind('');
}
const findbarHTML = p => `<div class="findbar" id="${p}findbar" hidden><input id="${p}fq" type="text" placeholder="חיפוש בטקסט" autocomplete="off" spellcheck="false"><span class="fcnt" id="${p}fcnt"></span><button data-fp class="ico" title="הקודם (Shift+Enter)" aria-label="הקודם">▲</button><button data-fn class="ico" title="הבא (Enter)" aria-label="הבא">▼</button><button data-fx class="ico" title="סגירה (Esc)" aria-label="סגירת החיפוש">✕</button></div>`;
function wireFind(p) {                                              // p='' – המקור, p='d' – הטיוטה
  const fq = $('#' + p + 'fq'), bar = $('#' + p + 'findbar'); if (!fq) return;
  fq.oninput = () => { clearTimeout(FS.t); FS.t = setTimeout(() => { FS.q = fq.value; findRun(true); }, 120); };
  fq.onkeydown = e => { e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') { e.preventDefault(); closeFind(true); } };
  bar.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };
  bar.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.fp != null) findStep(-1); if (b.dataset.fn != null) findStep(1); if (b.dataset.fx != null) closeFind(true); };
  if (FS.open && FS.p === p) { bar.hidden = false; fq.value = FS.q; findRun(false); }
}

/* ---------- חיפוש בטקסט (Ctrl+F) – בלי תלות בניקוד ובטעמים ---------- */
const FS = { open: false, q: '', hits: [], i: -1, t: null, p: '' };
const fEl = id => $('#' + FS.p + id);
const fRoot = () => FS.p ? $('#dr') : $('#ed');
const fScroller = () => FS.p ? $('#draft') : $('#main');
const NIK = /[\u0591-\u05C7]/;                                         // ניקוד, טעמים, מקף עליון וכו'
function normFind(t) {                                              // טקסט בלי ניקוד + מפה למיקום המקורי
  let out = '', map = [];
  for (let i = 0; i < t.length; i++) { let c = t[i]; if (c === '\u05BE') c = '-'; else if (c === '\u05F4') c = '"'; else if (c === '\u05F3') c = "'"; else if (NIK.test(c)) continue; out += c; map.push(i); }
  map.push(t.length); return { out: out.toLowerCase(), map };
}
function openFind() {
  const inDraft = panes.m === 'draft' || (panes.m === 'both' && $('#draft')?.contains(document.activeElement));
  if (!inDraft && view.mode !== 'read') go('read');
  if (FS.open && FS.p !== (inDraft ? 'd' : '')) closeFind();
  FS.p = inDraft ? 'd' : '';
  FS.open = true; const bar = fEl('findbar'); if (!bar) return; bar.hidden = false;
  const sel = String(getSelection() || '').trim(); const fq = fEl('fq');
  if (sel && sel.length < 80 && !sel.includes('\n')) { fq.value = sel; FS.q = sel; }
  fq.focus(); fq.select(); findRun(true);
}
function closeFind(back) {
  FS.open = false; FS.hits = []; FS.i = -1; if (HL) { CSS.highlights.delete('fh'); CSS.highlights.delete('fh1'); }
  for (const id of ['#findbar', '#dfindbar']) { const bar = $(id); if (bar) bar.hidden = true; }
  if (back) fRoot()?.focus({ preventScroll: true });
}
function findRun(jump) {                                            // מחשב את כל ההופעות ומסמן
  const ed = fRoot(), q = normFind(FS.q.trim()).out; FS.hits = [];
  if (ed && q) for (const b of ed.children) {
    const n = normFind(b.textContent); let k = n.out.indexOf(q);
    while (k >= 0) {
      const a = pointAt(b, n.map[k]), z = pointAt(b, n.map[k + q.length - 1] + 1), r = document.createRange();
      try { r.setStart(a.node, a.off); r.setEnd(z.node, z.off); FS.hits.push(r); } catch {}
      k = n.out.indexOf(q, k + q.length);
    }
  }
  if (jump) {                                                       // ההופעה הראשונה אחרי מקום הסמן / המסך
    const top = fScroller().getBoundingClientRect().top + 60;
    FS.i = FS.hits.findIndex(r => r.getBoundingClientRect().top >= top); if (FS.i < 0) FS.i = FS.hits.length ? 0 : -1;
  } else if (FS.i >= FS.hits.length) FS.i = FS.hits.length - 1;
  findPaint(jump);
}
function findStep(d) {
  if (!FS.hits.length) { findRun(true); if (!FS.hits.length) return; }
  FS.i = (FS.i + d + FS.hits.length) % FS.hits.length; findPaint(true);
}
function findPaint(scroll) {
  const c = fEl('fcnt'), n = FS.hits.length;
  if (c) c.textContent = !FS.q.trim() ? '' : n ? `${FS.i + 1} מתוך ${n}` : 'לא נמצא';
  fEl('findbar')?.classList.toggle('none', !!FS.q.trim() && !n);
  if (!HL) return;
  CSS.highlights.delete('fh'); CSS.highlights.delete('fh1');
  if (!n) return;
  CSS.highlights.set('fh', new Highlight(...FS.hits));
  const r = FS.hits[FS.i]; if (!r) return;
  CSS.highlights.set('fh1', new Highlight(r));
  if (scroll) {
    const m = fScroller(), rb = r.getBoundingClientRect(), mb = m.getBoundingClientRect();
    if (rb.top < mb.top + 110 || rb.bottom > mb.bottom - 40) m.scrollTop += rb.top - mb.top - mb.height / 2.5;
  }
}
function markNotes() {                                              // [טקסט בסוגריים מרובעים] = הערת שוליים ב־Word
  if (!HL) return; const eds = ['#ed', '#dr'].map(x => $(x)).filter(Boolean); if (!eds.length) return CSS.highlights.delete('fn');
  const R = [];
  for (const b of eds.flatMap(e => [...e.children])) {
    const t = b.textContent; if (!t.includes('[')) continue;
    for (const m of t.matchAll(/\[[^\[\]]*\]/g)) { const a = pointAt(b, m.index), z = pointAt(b, m.index + m[0].length), r = document.createRange(); try { r.setStart(a.node, a.off); r.setEnd(z.node, z.off); R.push(r); } catch {} }
  }
  if (R.length) CSS.highlights.set('fn', new Highlight(...R)); else CSS.highlights.delete('fn');
}
function curBlock() {
  const s = getSelection(); if (!s.rangeCount) return null;
  let n = s.anchorNode; const ed = $('#ed'); if (!ed || !ed.contains(n)) return null;
  while (n && n.parentNode !== ed) n = n.parentNode;
  return n && n.nodeType === 1 ? n : null;
}
function tidyBlocks() {                                             // מחלקות לפי תוכן השורה; טקסט חשוף נעטף בפסקה
  const ed = $('#ed'); if (!ed) return;
  for (const n of [...ed.childNodes]) {
    if (n.nodeType === 3) { if (!n.nodeValue.trim()) { n.remove(); continue; } const p = document.createElement('p'); n.replaceWith(p); p.append(n); placeEnd(p); }
    else if (n.nodeType === 1 && n.tagName !== 'P') { const p = document.createElement('p'); p.innerHTML = n.innerHTML; if (n.dataset?.id) p.dataset.id = n.dataset.id; n.replaceWith(p); placeEnd(p); }
  }
  const groups = new Map();
  for (const b of ed.children) {
    const l = hLevel(b.textContent);
    b.classList.toggle('lec', l === 1 && isLec(b.dataset.id, b.textContent));
    b.classList.add('para'); b.classList.toggle('h1', l === 1); b.classList.toggle('h2', l === 2);
    if (l) b.classList.remove('q');
    if (!b.dataset.id) b.dataset.id = uid();
    (groups.get(b.dataset.id) || groups.set(b.dataset.id, []).get(b.dataset.id)).push(b);
  }
  for (const g of groups.values()) if (g.length > 1) {              // פיצול שכפל את המזהה: הארוך שומר עליו
    const keep = g.reduce((a, b) => b.textContent.length > a.textContent.length ? b : a);
    for (const b of g) if (b !== keep) b.dataset.id = uid();
  }
}
function placeEnd(el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function syncEd() {                                                 // מהמסך אל המודל
  const ed = $('#ed'); if (!ed || !P) return;
  clearTimeout(edT); tidyBlocks();
  const old = new Map(P.paras.map(p => [p.id, p]));
  const prevById = new Map(); let prev = null;
  const out = [];
  for (const b of ed.children) {
    const html = clean(b.innerHTML), txt = b.textContent, l = hLevel(txt);
    let p = old.get(b.dataset.id);
    if (!p) { p = { id: b.dataset.id, t: 'p', lvl: 0, html: '', del: false, a: [], o: prev?.o ?? 0 }; if (prev && prev.ck != null) p.ck = prev.ck; if (prev && P.tp?.as[prev.id]) P.tp.as[p.id] = [...P.tp.as[prev.id]]; }
    p.html = html; p.t = l ? 'h' : 'p'; p.lvl = l; p.del = false;
    if (b.classList.contains('q') && !l) p.q = true; else delete p.q;
    if (!txt.trim() && !html.replace(/<br>/g, '')) { prev = p; continue; }   // שורה ריקה לא נשמרת
    out.push(p); prev = p;
  }
  const sig = a => a.map(p => p.id + '\u0001' + p.html + (p.q ? 'q' : '')).join('\u0002');
  const changed = sig(out) !== edSig;
  P.paras = out;
  if (changed) { edSig = sig(out); save(); }
  wcLine();
}
function wcLine() { const el = $('#edwc'); if (el) el.textContent = `${fmt(P.paras.reduce((a, p) => a + (p.t === 'p' ? pWords(p) : 0), 0))} מילים`; }
function setHeading(blk, lvl) {
  const t = blk.textContent, cur = hLevel(t);
  const body = t.replace(HRE, '');
  const s = getSelection(); const off = s.rangeCount ? offsetIn(blk, s.anchorNode, s.anchorOffset) - (t.length - t.replace(HRE, '').length) : body.length;
  const pre = cur === lvl ? '' : '#'.repeat(lvl) + ' ';
  if (blk.querySelector('b,i,u') && cur !== lvl) { const first = blk.firstChild; const strip = cur ? (t.length - body.length) : 0; if (first && first.nodeType === 3 && strip) first.nodeValue = first.nodeValue.slice(strip); blk.insertBefore(document.createTextNode(pre), blk.firstChild); }
  else blk.textContent = pre + body;
  tidyBlocks();
  const pos = Math.max(0, Math.min(blk.textContent.length, pre.length + Math.max(0, off)));
  const a = pointAt(blk, pos), r = document.createRange(); r.setStart(a.node, a.off); r.collapse(true); s.removeAllRanges(); s.addRange(r);
  syncEd(); renderSide(); if (lvl && cur !== lvl) autocomplete();
}
document.addEventListener('keydown', e => {                         // Ctrl+F פותח את החיפוש של מסכת במקום של הדפדפן
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') && $('.ed2')) { e.preventDefault(); openFind(); }
  else if (e.key === 'F3' && $('.ed2') && FS.open) { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); }
});
function edKey(e) {
  if (e.key === 'Escape' && FS.open) { closeFind(); return; }
  if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyM') { e.preventDefault(); noteHere(); return; }
  if (acState && $('#ac')) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); acState.i = (acState.i + (e.key === 'ArrowDown' ? 1 : -1) + acState.list.length) % acState.list.length; drawAC(); return; }
    if ((e.key === 'Enter' || e.key === 'Tab') && acState.i >= 0) { e.preventDefault(); chooseAC(acState.list[acState.i]); return; }
    if (e.key === 'Escape') { closeAC(); return; }
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); wordNav(e.key, e.shiftKey); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === '1' || e.key === '2')) { e.preventDefault(); const b = curBlock(); if (b) setHeading(b, +e.key); return; }
}
/* קפיצות כמו ב־Word: Ctrl+חץ ימינה/שמאלה – מילה (לפי הכיוון על המסך), Ctrl+חץ למעלה/למטה – ראש הפסקה */
function wordNav(key, extend) {
  const s = getSelection(); if (!s.rangeCount) return;
  const how = extend ? 'extend' : 'move';
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const fwd = key === 'ArrowLeft';                                 // בעברית שמאלה = קדימה בטקסט
    if (fwd) { s.modify(how, 'forward', 'word'); skipSpaces(s, how, true); }
    else { skipSpaces(s, how, false); s.modify(how, 'backward', 'word'); }
    return;
  }
  const ed = $('#dr')?.contains(s.focusNode) ? $('#dr') : $('#ed'), blocks = [...ed.children];
  let b = s.focusNode; while (b && b.parentNode !== ed) b = b.parentNode; if (!b) return;
  const i = blocks.indexOf(b), off = offsetIn(b, s.focusNode, s.focusOffset);
  let target;
  if (key === 'ArrowUp') target = off > 0 ? b : blocks[Math.max(0, i - 1)];
  else target = blocks[i + 1] || b;
  const pos = (key === 'ArrowDown' && !blocks[i + 1]) ? b.textContent.length : 0;
  const a = pointAt(target, pos);
  if (extend) s.extend(a.node, a.off); else s.collapse(a.node, a.off);
  const r = target.getBoundingClientRect(), m = (ed.id === 'dr' ? $('#draft') : $('#main')).getBoundingClientRect();
  if (r.top < m.top + 70 || r.top > m.bottom - 60) target.scrollIntoView({ block: 'center' });
}
function skipSpaces(s, how, fwd) {                                  // אחרי מילה – לתחילת המילה הבאה, כמו ב־Word
  for (let k = 0; k < 3; k++) {
    const n = s.focusNode, o = s.focusOffset;
    if (n.nodeType !== 3) return;
    const ch = fwd ? n.nodeValue[o] : n.nodeValue[o - 1];
    if (ch === ' ' || ch === '\u00a0') s.modify(how, fwd ? 'forward' : 'backward', 'character'); else return;
  }
}
function edPaste(e) {
  e.preventDefault();
  const t = (e.clipboardData.getData('text/plain') || '').replace(/\r/g, '');
  const lines = t.split(/\n+/);
  lines.forEach((l, i) => { if (i) document.execCommand('insertParagraph'); if (l) document.execCommand('insertText', false, l); });
}

/* ---------- השלמת שמות נושא ---------- */
function autocomplete() {
  const b = curBlock(); const t = b?.textContent || ''; const l = hLevel(t);
  if (!b || !l) return closeAC();
  const q = normName(hName(t));
  const names = allHeadingNames(l).filter(n => normName(n) !== q && (!q || normName(n).includes(q)));
  if (!names.length) return closeAC();
  acState = { blk: b, lvl: l, list: names.slice(0, 8), i: q ? 0 : -1 };
  drawAC();
}
function drawAC() {
  let box = $('#ac'); if (!box) { box = document.createElement('div'); box.id = 'ac'; box.className = 'ac'; document.body.append(box); }
  const r = acState.blk.getBoundingClientRect();
  box.style.top = (r.bottom + 4) + 'px'; box.style.right = (innerWidth - r.right) + 'px';
  box.innerHTML = `<div class="ach">${acState.lvl === 1 ? 'נושאים' : 'חוליות'} שכבר כתבת</div>` + acState.list.map((n, i) => `<button class="${i === acState.i ? 'on' : ''}" data-i="${i}">${esc(n)}</button>`).join('');
  box.onmousedown = e => e.preventDefault();
  box.onclick = e => { const b = e.target.closest('[data-i]'); if (b) chooseAC(acState.list[+b.dataset.i]); };
}
function chooseAC(name) {
  const { blk, lvl } = acState; closeAC();
  blk.textContent = '#'.repeat(lvl) + ' ' + name; placeEnd(blk); tidyBlocks(); syncEd(); renderSide();
}
function closeAC() { acState = null; $('#ac')?.remove(); }
function edSel() { if (!$('#ed')) { document.removeEventListener('selectionchange', edSel); return; } const b = curBlock(); markSide(b?.dataset.id); if (acState && b !== acState.blk) closeAC(); }

/* ---------- הצד: השלד ---------- */
function renderSide() {
  const side = $('#side'); if (!side || !P) return;
  if (view.mode === 'seg' || (view.mode === 'notes' && P.rd?.ends?.length)) return segSide(side);
  const sk = skeleton(), names = topicNames(), total = P.paras.reduce((a, p) => a + (p.t === 'p' ? pWords(p) : 0), 0);
  const rep = new Map(names.map(n => [normName(n.name), n.n]));
  side.innerHTML = `<div class="prog" id="prog" title="איפה אתה בשיעור"><div class="prog-l"><b id="progp">0%</b><span id="progw"></span></div><div class="prog-bar"><i id="progi"></i><span id="progm"></span></div></div>
    ${isSeries(P) ? sideTopics() : ''}<div${isSeries(P) && lecN(P) < 2 ? ' hidden' : ''}><div class="sk-hd${isSeries(P) ? ' sk-hd3' : ''}"><b>${isSeries(P) ? 'השיעורים' : 'השלד'}</b><span>${fmt(total)} מילים</span></div>
    ${sk.length && sk.some(t => t.h) ? '' : `<p class="sk-help">כותבים בתוך הטקסט שורה שמתחילה ב־<b>#</b> והיא נעשית נושא; <b>##</b> – חוליה בתוך הנושא. אפשר גם בכפתורים שמעל הטקסט, או Ctrl+1 / Ctrl+2. כל מה שמתחת לשורה שייך לנושא עד השורה הבאה.</p>`}
    <ol class="sk">${sk.map(t => {
      const n = t.h ? rep.get(normName(t.name)) : 0;
      return `<li class="${t.h ? '' : 'pre'}"><button class="sk-t" data-jump="${t.h ? t.h.id : t.paras[0]?.id || ''}"><span class="nm">${t.h ? esc(t.name || '(נושא בלי שם)') : 'לפני הנושא הראשון'}</span><span class="w">${fmt(t.w)}</span></button>${n > 1 ? `<button class="sk-rep" data-gather="${esc(t.name)}" title="הנושא מופיע ${n} פעמים – לחיצה מאספת את כל החומר">×${n}</button>` : ''}
        ${t.kids.length ? `<ol>${t.kids.map(k => `<li><button class="sk-k" data-jump="${k.h.id}"><span class="nm">${esc(k.name || '(חוליה בלי שם)')}</span><span class="w">${fmt(k.w)}</span></button></li>`).join('')}</ol>` : ''}</li>`;
    }).join('')}</ol></div>
    ${isSeries(P) ? '' : names.length ? `<div class="sk-hd sk-hd2"><b>נושאים</b><span>לחיצה – כל החומר של הנושא במקום אחד</span></div>
    <div class="sk-names">${names.map(n => `<button data-gather="${esc(n.name)}" class="${view.mode === 'topic' && normName(view.topic) === normName(n.name) ? 'on' : ''}">${esc(n.name)}${n.n > 1 ? ` <i>×${n.n}</i>` : ''}</button>`).join('')}</div>` : ''}
    ${view.mode === 'topic' ? '<button class="btn sk-back" data-back>חזרה לטקסט</button>' : ''}`;
  updProg(progPid || scrollPid());
  $('#prog', side).onclick = e => {                                  // לחיצה על הסרגל – קפיצה לאותו מקום בשיעור
    const r = $('.prog-bar', side).getBoundingClientRect(); const f = Math.max(0, Math.min(1, (r.right - e.clientX) / r.width));
    let total = 0; for (const p of P.paras) if (p.t === 'p') total += pWords(p);
    let acc = 0; for (const p of P.paras) { if (p.t !== 'p') continue; acc += pWords(p); if (acc >= f * total) { if (view.mode === 'flow') rowTo(p.id); else if (view.mode === 'topics') setMode(lastRead, p.id); else if (view.mode !== 'read') go('read', null, p.id); else jumpTo(p.id); updProg(p.id); break; } }
  };
  side.onclick = e => {
    const j = e.target.closest('[data-jump]'), g = e.target.closest('[data-gather]');
    if (e.target.closest('[data-back]')) return go('read');
    if (g) return go('topic', g.dataset.gather);
    if (tpAct(e)) return; if (e.target.closest('[data-order]')) return setMode(lastRead);
    const tt = e.target.closest('[data-topic]'); if (tt) return setMode('topics', null, tt.dataset.topic);
    if (j && j.dataset.jump && (view.mode === 'flow' || view.mode === 'topics')) return setMode(view.mode === 'flow' ? 'flow' : lastRead, j.dataset.jump);
    if (j && j.dataset.jump) { if (view.mode !== 'read') go('read', null, j.dataset.jump); else jumpTo(j.dataset.jump); $('.proj').classList.remove('drawer'); }
  };
}
let progPid = null;
function updProg(pid) {                                             // התקדמות: כמה מהשיעור לפני המקום שבו אתה עומד
  if (!P || !$('#progi')) return;
  pid ||= progPid; progPid = pid;
  let before = 0, total = 0, seen = false;
  for (const p of P.paras) { if (p.t !== 'p') continue; const w = pWords(p); if (p.id === pid) seen = true; if (!seen) before += w; total += w; }
  if (!pid) before = 0;
  const pct = total ? Math.round(before / total * 100) : 0;
  $('#progi').style.width = pct + '%'; $('#progp').textContent = pct + '%';
  $('#progw').textContent = `${fmt(before)} מתוך ${fmt(total)} מילים`;
  const m = $('#progm'); if (m) m.innerHTML = skeleton().filter(t => t.h).map(t => { let b = 0; for (const p of P.paras) { if (p.id === t.h.id) break; if (p.t === 'p') b += pWords(p); } return `<u style="inset-inline-start:${total ? b / total * 100 : 0}%"></u>`; }).join('');
}
function scrollPid() {
  const m = $('#main')?.getBoundingClientRect(); if (!m) return null;
  const y = m.top + m.height * 0.35;
  for (const b of $$('#ed > p, #rd > p')) { const r = b.getBoundingClientRect(); if (r.bottom > y) return b.dataset.id; }
  return null;
}
document.addEventListener('scroll', e => { if (e.target.id === 'main' && ($('#ed') || $('#rd')) && document.activeElement !== $('#ed')) { clearTimeout(updProg.t); updProg.t = setTimeout(() => updProg(scrollPid()), 120); } }, true);
function markSide(pid) {
  updProg(pid);
  if (!pid || !$('#side')) return;
  let hid = null; for (const p of P.paras) { if (p.t === 'h' && p.lvl) hid = p.id; if (p.id === pid) break; }
  $$('#side [data-jump]').forEach(b => b.classList.toggle('here', b.dataset.jump === hid));
}
function draftToHead(pid) {                                         // קפיצה מהשלד: גם הטיוטה עוברת לפרק בעל אותו שם
  const h = P.paras.find(p => p.id === pid); if (!h || h.t !== 'h' || !hasLinks() || panes.m === 'src') return;
  const k = normName(hName(ptext(h))), b = [...($('#dr')?.children || [])].find(x => hLevel(x.textContent) && normName(hName(x.textContent)) === k);
  if (b) { LK.hide = true; showLinks(null); $('#draft').scrollTop += b.getBoundingClientRect().top - $('#draft').getBoundingClientRect().top - $('#dbar').offsetHeight - 14; }
}
function jumpTo(pid) {
  draftToHead(pid);
  const b = $(`#ed [data-id="${pid}"]`); if (!b) return;
  b.scrollIntoView({ block: 'center' }); placeEnd(b); $('#ed').focus({ preventScroll: true }); placeEnd(b);
  b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 1400);
}

/* ---------- איסוף: כל החומר של נושא אחד ---------- */
function renderGather(name) {
  const k = normName(name), parts = skeleton().filter(t => t.h && normName(t.name) === k);
  const col = $('#col');
  if (!parts.length) { view = { mode: 'read', topic: null }; return renderEditor(); }
  const w = parts.reduce((a, t) => a + t.w, 0);
  const para = p => `<div class="gp${p.q ? ' q' : ''}">${p.html}</div>`;
  col.innerHTML = `<div class="gath"><div class="gath-hd"><h1>${esc(parts[0].name)}</h1><span>${parts.length > 1 ? `${parts.length} מקומות בשיעור · ` : ''}${fmt(w)} מילים</span><span class="sp"></span><button class="btn" data-back>חזרה לטקסט</button></div>
    ${parts.map((t, i) => `<section class="gs"><div class="gs-hd">${parts.length > 1 ? `<b>מקום ${i + 1}</b>` : ''}<button class="lnk" data-jump="${t.h.id}">לערוך במקום בטקסט ←</button></div>
      ${t.paras.map(para).join('')}
      ${t.kids.map(kd => `<h3>${esc(kd.name)}</h3>${kd.paras.map(para).join('')}`).join('')}</section>`).join('')}
    <p class="gath-note">כאן רק קוראים. העריכה נעשית בטקסט עצמו.</p></div>`;
  col.onclick = e => { if (e.target.closest('[data-back]')) go('read'); const j = e.target.closest('[data-jump]'); if (j) go('read', null, j.dataset.jump); };
}

/* ---------- כרטיסי הניקוי בתוך העורך ---------- */
function decorateCards() {
  if (!HL || !P) return;
  for (const k of ['ct', 'cc', 'co']) CSS.highlights.delete(k);
  const gut = $('#gut'); if (gut) gut.innerHTML = '';
  if (view.mode !== 'read' || !$('#ed')) return;
  const R = { t: [], c: [], o: [] };
  const by = {}; for (const c of openCards()) (by[c.pid] ||= []).push(c);
  for (const [pid, cs] of Object.entries(by)) {
    const el = $(`#ed [data-id="${pid}"]`); if (!el) continue;
    const txt = el.textContent;
    const dots = document.createElement('div'); dots.className = 'cdots'; dots.dataset.for = pid;
    for (const c of cs) {
      const ok = locate(c, txt);
      if (ok && c.e > c.s) { const a = pointAt(el, c.s), b = pointAt(el, c.e), r = document.createRange(); try { r.setStart(a.node, a.off); r.setEnd(b.node, b.off); R[c.k].push(r); } catch {} }
      dots.insertAdjacentHTML('beforeend', `<button class="cdot k${c.k}" data-pop data-card="${c.id}" title="${KIND[c.k]}" aria-label="${KIND[c.k]}"></button>`);
    }
    gut?.append(dots);
  }
  for (const k of ['t', 'c', 'o']) if (R[k].length) CSS.highlights.set('c' + k, new Highlight(...R[k]));
  segDeco();
}
function positionGut() {
  lecBars();
  const gut = $('#gut'), col = $('#col'); if (!gut || !col) return;
  const base = col.getBoundingClientRect().top;
  for (const d of gut.children) { const b = $(`#ed [data-id="${d.dataset.for}"]`); if (b) d.style.top = (b.getBoundingClientRect().top - base + 6) + 'px'; }
  segPlace();
}
addEventListener('resize', () => positionGut());

/* ---------- ייצוא ---------- */
function exportFlow() {
  syncEd(); FN = { n: 1, notes: {} };
  const D = docx, C = makeCommenter(), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  for (const p of P.paras) {
    const t = ptext(p), l = hLevel(t);
    if (l) out.push(new D.Paragraph({ heading: l === 1 ? D.HeadingLevel.HEADING_1 : D.HeadingLevel.HEADING_2, bidirectional: true, children: [new D.TextRun({ text: hName(t), rightToLeft: true })] }));
    else out.push(C.para(runsFromHtml(p.html), cardNotes(p), p.q ? { style: 'Source' } : {}));
  }
  exportDoc(out, C.comments, 'טקסט');
}
function exportDraft() {
  syncDraft(); FN = { n: 1, notes: {} };
  const D = docx, C = makeCommenter(), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  for (const d of draftParas()) {
    const t = plain(d.html).replace(/\n/g, ' '), l = hLevel(t) || (d.k === 'h' ? 1 : 0);
    if (!t.trim()) continue;
    if (l) out.push(new D.Paragraph({ heading: l === 1 ? D.HeadingLevel.HEADING_1 : D.HeadingLevel.HEADING_2, bidirectional: true, children: [new D.TextRun({ text: hName(t), rightToLeft: true })] }));
    else out.push(C.para(runsFromHtml(d.html), null, d.k === 'q' ? { style: 'Source' } : {}));
  }
  exportDoc(out, C.comments, 'טיוטה');
}
function exportSkeleton() {
  syncEd(); FN = { n: 1, notes: {} };
  const D = docx, C = makeCommenter(), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  const body = p => out.push(C.para(runsFromHtml(p.html), cardNotes(p), p.q ? { style: 'Source' } : {}));
  const sk = skeleton();
  const pre = sk.filter(t => !t.h); pre.forEach(t => { t.paras.forEach(body); t.kids.forEach(k => { out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, bidirectional: true, children: [new D.TextRun({ text: k.name, rightToLeft: true })] })); k.paras.forEach(body); }); });
  for (const n of topicNames()) {
    out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, children: [new D.TextRun({ text: n.name, rightToLeft: true })] }));
    const parts = sk.filter(t => t.h && normName(t.name) === normName(n.name));
    parts.forEach((t, i) => {
      if (i) out.push(new D.Paragraph({ bidirectional: true, alignment: D.AlignmentType.CENTER, children: [new D.TextRun({ text: '* * *', rightToLeft: true, color: '999999' })] }));
      t.paras.forEach(body);
      t.kids.forEach(k => { out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, bidirectional: true, children: [new D.TextRun({ text: k.name, rightToLeft: true })] })); k.paras.forEach(body); });
    });
  }
  exportDoc(out, C.comments, 'לפי השלד');
}

/* ---------- נתונים לכרטיס במסך הפתיחה ---------- */
function projStats(p) {
  let words = 0, under = 0, inTopic = false; const names = new Set();
  for (const x of (p.paras || [])) {
    if (x.del) continue;
    const t = plain(x.html).replace(/\n/g, ' '), l = p.fmt === 2 ? hLevel(t) : (x.t === 'h' ? 1 : 0);
    if (l) { if (l === 1) { inTopic = true; names.add(normName(hName(t))); } continue; }
    const n = t.trim().split(/\s+/).filter(Boolean).length; words += n; if (inTopic || (x.a || []).length) under += n;
  }
  return { words, paras: 0, topics: p.tp?.topics?.length || p.fmt === 2 ? p.tp?.topics?.length || names.size : (p.topics || []).length, heads: 0, pct: words ? Math.round(under / words * 100) : 0 };
}

/* ---------- שמירה לפני יציאה ---------- */
const _flush0 = flush;
flush = function () { try { syncEd(); } catch {} return _flush0(); };
