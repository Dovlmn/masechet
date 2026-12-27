'use strict';
/* ===== מסכת — כלי מיפוי נושאים לעריכה ===== */

const APP_VERSION = 1;
const BUILD = '2026-12-27.76';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));

const ICONS = {
  back: '<path d="M9 6l6 6-6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  ctx: '<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 0 10h-1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  down: '<path d="M12 4v12M6 12l6 6 6-6"/><path d="M5 20h14"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

/* ---------- storage (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('masechet', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction('projects', mode);
      const st = t.objectStore('projects');
      let out; const rq = fn(st);
      if (rq) rq.onsuccess = () => { out = rq.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  },
  all() { return this.tx('readonly', s => s.getAll()); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  putRaw(p) { return this.tx('readwrite', s => s.put(p)); },
  delRaw(id) { return this.tx('readwrite', s => s.delete(id)); },
  async put(p) { const r = await this.putRaw(p); Sync.markDirty(p.id); return r; },
  async del(id) { const r = await this.delRaw(id); Sync.markDeleted(id); return r; },
};


/* ---------- sync (Cloudflare Worker + D1) ---------- */
const SYNC_URL = (location.hostname === 'localhost' && localStorage.getItem('masechet.syncUrlTest')) || 'https://masechet-sync.dovliberman.workers.dev';
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('masechet.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('masechet.' + k, JSON.stringify(v)); } catch {} } };
const Sync = {
  key: LS.get('syncKey', ''),
  dirty: new Set(LS.get('dirty', [])),
  deleted: LS.get('deleted', {}),
  state: 'off', last: LS.get('lastSync', 0), timer: null, busy: false, again: false,
  persist() { LS.set('dirty', [...this.dirty]); LS.set('deleted', this.deleted); },
  markDirty(id) { this.dirty.add(id); delete this.deleted[id]; this.persist(); this.schedule(); },
  markDeleted(id) { this.dirty.delete(id); this.deleted[id] = Date.now(); this.persist(); this.schedule(); },
  schedule(ms = 2500) { if (!this.key) return; this.setState(navigator.onLine ? 'pending' : 'offline'); clearTimeout(this.timer); this.timer = setTimeout(() => this.run(), ms); },
  setState(s) { this.state = s; const el = $('#syncst'); if (el) { el.className = 'syncst ' + s; el.title = SYNC_LABEL[s] || ''; el.setAttribute('aria-label', SYNC_LABEL[s] || ''); } const h = $('#homesync'); if (h) h.textContent = syncLine(); },
  async req(method, path, body) {
    const r = await fetch(SYNC_URL + path, { method, headers: { 'X-Key': this.key, 'Content-Type': 'application/json' }, body, cache: 'no-store' });
    if (r.status === 401) { const e = new Error('key'); e.key = true; throw e; }
    return r;
  },
  async run() {
    if (!this.key) return;
    if (this.busy) { this.again = true; return; }
    if (!navigator.onLine) { this.setState('offline'); return; }
    this.busy = true;
    try {
      await this.push(); await this.pull(); await this.push();
      this.last = Date.now(); LS.set('lastSync', this.last);
      this.setState(this.dirty.size ? 'pending' : 'ok');
    } catch (e) { this.setState(e.key ? 'badkey' : 'offline'); }
    this.busy = false;
    if (this.again) { this.again = false; this.schedule(800); }
  },
  async push() {
    for (const [id, t] of Object.entries(this.deleted)) {
      const r = await this.req('DELETE', `/p/${encodeURIComponent(id)}?t=${t}`);
      if (r.ok) { delete this.deleted[id]; this.persist(); }
    }
    for (const id of [...this.dirty]) {
      if (P && P.id === id && saveTimer) continue;                 // עדיין בכתיבה – בסבב הבא
      const p = await DB.get(id);
      if (!p) { this.dirty.delete(id); this.persist(); continue; }
      const r = await this.req('PUT', `/p/${encodeURIComponent(id)}`, JSON.stringify(p));
      if (r.ok) { if ((await DB.get(id))?.updated === p.updated) this.dirty.delete(id); this.persist(); }
      else if (r.status === 409) { this.dirty.delete(id); this.persist(); await this.fetchOne(id); }
      else throw new Error('push ' + r.status);
    }
  },
  async fetchOne(id) {
    const r = await this.req('GET', `/p/${encodeURIComponent(id)}`); if (!r.ok) return;
    let p = await r.json(); if (!p) return;
    if (id === '__terms' && typeof Terms !== 'undefined') p = await Terms.mergeRemote(p);
    await DB.putRaw(p);
    if (P && P.id === id && !saveTimer) { P = p; P.order ||= {}; P.recent ||= []; render(); const t = $('#pt'); if (t && document.activeElement !== t) t.textContent = P.title; }
    return p;
  },
  async pull() {
    const r = await this.req('GET', '/list'); if (!r.ok) throw new Error('list ' + r.status);
    const remote = await r.json(); const seen = new Set();
    let changedHome = false;
    for (const x of remote) {
      seen.add(x.id);
      if (this.dirty.has(x.id) || this.deleted[x.id]) continue;
      const local = await DB.get(x.id);
      if (x.deleted) {
        if (local && local.updated <= x.updated) { await DB.delRaw(x.id); changedHome = true; if (P && P.id === x.id) { P = null; home(); toast('השיעור נמחק במכשיר אחר'); } }
      } else if (!local || x.updated > local.updated) { await this.fetchOne(x.id); changedHome = true; }
    }
    for (const p of await DB.all()) if (!seen.has(p.id) && !this.dirty.has(p.id)) { this.dirty.add(p.id); this.persist(); }
    if (changedHome && !P && $('.hm') && !$('.dlgwrap')) home();
  },
};
const SYNC_LABEL = { off: 'סנכרון לא מחובר', ok: 'מסונכרן', pending: 'ממתין לשליחה', offline: 'אין חיבור – יישלח כשיחזור', badkey: 'סיסמת הסנכרון שגויה' };
function syncLine() {
  if (!Sync.key) return 'הסנכרון בין המכשירים לא מחובר במכשיר הזה.';
  const t = Sync.last ? new Date(Sync.last).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '';
  return `סנכרון: ${SYNC_LABEL[Sync.state] || ''}${t && Sync.state === 'ok' ? ` (${t})` : ''}`;
}
function syncDialog() {
  const w = dlg(`<h2>סנכרון בין המכשירים</h2>
    <p style="line-height:1.7;color:var(--ink2);margin:0">השיעורים נשמרים בשירות הסנכרון שלך ב־Cloudflare. במכשיר הראשון שמתחבר בוחרים סיסמה; בכל מכשיר נוסף מקלידים את אותה סיסמה.</p>
    <label for="sk">סיסמת סנכרון</label><input type="password" id="sk" autocomplete="new-password" style="width:100%;border:1px solid var(--line2);border-radius:8px;padding:9px 11px;background:var(--paper)">
    <div class="row"><button class="btn pri" id="sgo">חיבור</button><button class="btn" id="sc">ביטול</button>${Sync.key ? '<button class="btn" id="soff">ניתוק המכשיר</button>' : ''}<span id="serr" style="color:var(--danger);font-size:13px"></span></div>`);
  $('#sc', w).onclick = closeDlg;
  if ($('#soff', w)) $('#soff', w).onclick = () => { Sync.key = ''; LS.set('syncKey', ''); Sync.setState('off'); closeDlg(); home(); };
  $('#sk', w).focus();
  const go = async () => {
    const k = $('#sk', w).value; if (k.length < 4) { $('#serr', w).textContent = 'לפחות 4 תווים'; return; }
    $('#serr', w).textContent = 'מתחבר…';
    try {
      const r = await fetch(SYNC_URL + '/list', { headers: { 'X-Key': k }, cache: 'no-store' });
      if (r.status === 401) { $('#serr', w).textContent = 'הסיסמה לא תואמת את הסיסמה שנקבעה'; return; }
      if (!r.ok) throw 0;
    } catch { $('#serr', w).textContent = 'אין חיבור לשירות הסנכרון'; return; }
    Sync.key = k; LS.set('syncKey', k);
    for (const p of await DB.all()) Sync.dirty.add(p.id);
    Sync.persist(); closeDlg(); await Sync.run(); home(); toast('הסנכרון מחובר');
  };
  $('#sgo', w).onclick = go;
  $('#sk', w).onkeydown = e => { if (e.key === 'Enter') go(); };
}
window.addEventListener('online', () => Sync.schedule(500));
window.addEventListener('offline', () => Sync.key && Sync.setState('offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) Sync.schedule(300); });
setInterval(() => { if (!document.hidden) Sync.schedule(0); }, 60000);

let P = null;               // current project
let view = { mode: 'read', topic: null };
let saveTimer = null;

function save(now) {
  if (!P) return;
  P.updated = Date.now();
  clearTimeout(saveTimer); saveTimer = null;
  const doIt = () => DB.put(clone(P)).catch(e => toast('השמירה נכשלה: ' + e.message));
  if (now) return doIt();
  saveTimer = setTimeout(() => { saveTimer = null; doIt(); }, 350);
}
function flush() { if (saveTimer && P) { clearTimeout(saveTimer); saveTimer = null; return DB.put(clone(P)).catch(() => {}); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
window.addEventListener('pagehide', flush);

/* ---------- sanitizing ---------- */
const KEEP = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', BR: 'br' };
function clean(html) {
  const d = document.createElement('div'); d.innerHTML = html;
  const walk = n => {
    let o = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) o += esc(c.nodeValue.replace(/ /g, ' '));
      else if (c.nodeType === 1) {
        const t = KEEP[c.tagName];
        if (t === 'br') o += '<br>';
        else if (t) { const inner = walk(c); if (inner) o += `<${t}>${inner}</${t}>`; }
        else if (c.tagName === 'DIV' || c.tagName === 'P') { const inner = walk(c); o += (o && inner ? '<br>' : '') + inner; }
        else o += walk(c);
      }
    }
    return o;
  };
  return walk(d).replace(/(<br>)+$/, '');
}
const plain = html => { const d = document.createElement('div'); d.innerHTML = html.replace(/<br>/g, '\n'); return d.textContent; };

/* ---------- project model ---------- */
function newProject(title, blocks) {
  const paras = blocks.map((b, i) => ({ id: uid(), t: b.t, lvl: b.lvl || 0, html: b.html, del: false, a: [], o: i }));
  return { id: uid(), v: APP_VERSION, title: title || 'שיעור ללא שם', created: Date.now(), updated: Date.now(),
    paras, original: blocks.map(b => ({ t: b.t, lvl: b.lvl || 0, html: b.html })), topics: [], order: {}, recent: [] };
}
const live = () => P.paras.filter(p => !p.del);
function numbers() { const m = {}; let n = 0; for (const p of P.paras) if (!p.del && p.t === 'p') m[p.id] = ++n; return m; }
const topic = id => P.topics.find(t => t.id === id);
const tops = () => P.topics.filter(t => !t.parent);
const kids = id => P.topics.filter(t => t.parent === id);
const tname = id => topic(id)?.name || '';
const para = id => P.paras.find(p => p.id === id);
function treeOrder() { const o = []; for (const t of tops()) { o.push(t); o.push(...kids(t.id)); } return o; }
function topicCount(id) { const ids = [id, ...kids(id).map(k => k.id)]; return live().filter(p => p.a.some(a => ids.includes(a))).length; }

function fragsOf(tid) {
  const src = live().filter(p => p.a.includes(tid));
  const ids = src.map(p => p.id);
  const ord = (P.order[tid] || []).filter(id => ids.includes(id));
  const pos = Object.fromEntries(P.paras.map((p, i) => [p.id, i]));
  for (const id of ids) if (!ord.includes(id)) {
    const k = ord.findIndex(o => pos[o] > pos[id]);
    if (k < 0) ord.push(id); else ord.splice(k, 0, id);
  }
  P.order[tid] = ord;
  return ord.map(para);
}

function assign(pid, tid) {
  const p = para(pid); if (!p || p.a.includes(tid)) return;
  p.a.push(tid);
  P.recent = [tid, ...P.recent.filter(x => x !== tid)].slice(0, 6);
}
function unassign(pid, tid) {
  const p = para(pid); if (!p) return;
  p.a = p.a.filter(x => x !== tid);
  if (P.order[tid]) P.order[tid] = P.order[tid].filter(x => x !== pid);
}

/* ---------- undo via snapshot ---------- */
function withUndo(msg, fn) {
  const snap = clone(P);
  fn(); save(); render();
  toast(msg, () => { P = snap; save(); render(); });
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button>ביטול</button>' : '');
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('on'); };
  t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3000);
}

/* ---------- popover ---------- */
function closePop() { const p = $('#pop'); p.className = ''; p.innerHTML = ''; }
function openPop(anchor, html) {
  const p = $('#pop'); p.innerHTML = html; p.className = 'on';
  const narrow = innerWidth <= 820;
  if (narrow) { p.classList.add('sheet'); p.style.cssText = ''; }
  else {
    const r = anchor.getBoundingClientRect();
    p.style.cssText = ''; const w = p.firstElementChild.offsetWidth, h = p.firstElementChild.offsetHeight;
    let left = r.left; if (left + w > innerWidth - 8) left = innerWidth - w - 8; if (left < 8) left = 8;
    let top = r.bottom + 6; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
    p.style.left = left + 'px'; p.style.top = top + 'px';
  }
  return p;
}
document.addEventListener('pointerdown', e => { if ($('#pop').classList.contains('on') && !e.target.closest('#pop') && !e.target.closest('[data-pop]')) closePop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePop(); closeDlg(); } });

/* ---------- topic picker ---------- */
function picker(anchor, pid, after) {
  const p = para(pid);
  const pop = openPop(anchor, `<div class="picker"><input placeholder="חיפוש או נושא חדש" aria-label="חיפוש נושא"><div class="lst"></div></div>`);
  const inp = $('input', pop), lst = $('.lst', pop);
  let act = 0, items = [];
  const draw = () => {
    const q = inp.value.trim();
    const all = treeOrder();
    let html = ''; items = [];
    const row = (t, child) => { items.push({ t }); const on = p.a.includes(t.id);
      return `<div class="it ${child ? 'child' : ''}" data-i="${items.length - 1}"><span class="ck">${on ? ic('check') : ''}</span><span>${esc(t.name)}</span></div>`; };
    if (!q) {
      const rec = P.recent.map(topic).filter(Boolean);
      if (rec.length && all.length > 5) { html += '<div class="lbl">אחרונים</div>' + rec.map(t => row(t, false)).join('') + '<div class="lbl">כל הנושאים</div>'; }
      html += all.map(t => row(t, !!t.parent)).join('');
      if (!all.length) html += '<div class="lbl">הקלד שם כדי ליצור נושא ראשון</div>';
    } else {
      const m = all.filter(t => t.name.includes(q));
      html += m.map(t => row(t, false)).join('');
      if (!all.some(t => t.name === q)) { items.push({ create: q }); html += `<div class="it new" data-i="${items.length - 1}"><span class="ck">${ic('plus')}</span><span>נושא חדש: ${esc(q)}</span></div>`; }
    }
    lst.innerHTML = html; act = Math.min(act, items.length - 1);
    $$('.it', lst).forEach(el => el.classList.toggle('act', +el.dataset.i === act && !!q));
  };
  const choose = i => {
    const it = items[i]; if (!it) return;
    if (it.create) { const t = { id: uid(), name: it.create, idea: '', parent: null }; P.topics.push(t); assign(pid, t.id); }
    else if (p.a.includes(it.t.id)) unassign(pid, it.t.id); else assign(pid, it.t.id);
    save(); closePop(); (after || render)();
  };
  lst.addEventListener('click', e => { const el = e.target.closest('.it'); if (el) choose(+el.dataset.i); });
  inp.addEventListener('input', () => { act = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { act = Math.min(act + 1, items.length - 1); e.preventDefault(); draw(); }
    else if (e.key === 'ArrowUp') { act = Math.max(act - 1, 0); e.preventDefault(); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (inp.value.trim()) choose(act); }
  });
  draw();
  if (innerWidth > 820) inp.focus();
}

/* ---------- dialogs ---------- */
function closeDlg() { $('.dlgwrap')?.remove(); }
function dlg(html) { closeDlg(); const w = document.createElement('div'); w.className = 'dlgwrap'; w.innerHTML = `<div class="dlg">${html}</div>`; document.body.append(w); w.addEventListener('click', e => { if (e.target === w) closeDlg(); }); return w; }

/* ---------- import ---------- */
function blocksFromText(text) {
  return text.replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean).map(s => ({ t: 'p', html: esc(s) }));
}
async function blocksFromDocx(file) {
  const buf = await file.arrayBuffer();
  const r = await mammoth.convertToHtml({ arrayBuffer: buf }, { ignoreEmptyParagraphs: true });
  const d = document.createElement('div'); d.innerHTML = r.value;
  const out = [];
  const visit = el => {
    for (const c of el.children) {
      const tag = c.tagName;
      if (/^H[1-6]$/.test(tag)) { const h = clean(c.innerHTML); if (plain(h).trim()) out.push({ t: 'h', lvl: Math.min(+tag[1], 3), html: h }); }
      else if (tag === 'P' || tag === 'LI') { const h = clean(c.innerHTML); if (plain(h).trim()) out.push({ t: 'p', html: h }); }
      else if (tag === 'UL' || tag === 'OL' || tag === 'TABLE' || tag === 'TBODY' || tag === 'TR' || tag === 'TD' || tag === 'DIV') visit(c);
    }
  };
  visit(d);
  return out;
}

function newDialog() {
  const w = dlg(`<h2>שיעור חדש</h2>
    <label for="nt">שם השיעור</label><input type="text" id="nt" placeholder="למשל: פרשת נח – שיעור ג">
    <label>קובץ Word או טקסט</label><input type="file" id="nf" accept=".docx,.txt,.text,.srt,.vtt">
    <div class="or">או הדבקת טקסט (כל שורה – פסקה)</div>
    <textarea id="nx" placeholder="הדבק כאן את הטקסט"></textarea>
    ${rawDialogPart()}
    <div class="row"><button class="btn pri" id="ngo">יצירה</button><button class="btn" id="nc">ביטול</button><span id="nerr" style="color:var(--danger);font-size:13px"></span></div>`);
  $('#nc', w).onclick = closeDlg;
  $('#nf', w).onchange = () => { const f = $('#nf', w).files[0]; if (f && !$('#nt', w).value) $('#nt', w).value = f.name.replace(/\.(docx|txt)$/i, ''); };
  $('#nraw', w).onchange = e => { $('#nrawopt', w).hidden = !e.target.checked; };
  $('#ngo', w).onclick = async () => {
    if ($('#nraw', w).checked) {
      $('#ngo', w).disabled = true; $('#nerr', w).textContent = '';
      try { await createFromRaw(w, $('#nt', w).value.trim()); }
      catch (e) { $('#ngo', w).disabled = false; $('#nerr', w).textContent = e.message === 'empty' ? 'צריך לבחור קובץ או להדביק תמלול' : e.message === 'encoding' ? 'האותיות בקובץ יצאו משובשות (בעיית קידוד). נסה להעלות אותו כ־Word, או לשמור אותו מחדש כ־UTF-8' : 'לא הצלחתי לקרוא את הקובץ'; }
      return;
    }
    const f = $('#nf', w).files[0], txt = $('#nx', w).value;
    let blocks = [];
    try { blocks = f ? await blocksFromDocx(f) : blocksFromText(txt); }
    catch (e) { $('#nerr', w).textContent = 'לא הצלחתי לקרוא את הקובץ'; return; }
    if (!blocks.length) { $('#nerr', w).textContent = 'צריך לבחור קובץ או להדביק טקסט'; return; }
    const p = newProject($('#nt', w).value.trim(), blocks);
    await DB.put(p); await Folders.adopt(p.id); requestPersist(); closeDlg(); openProject(p.id);
  };
}

/* ---------- backup ---------- */
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const stamp = () => new Date().toISOString().slice(0, 10);
async function backupAll() {
  const all = await DB.all();
  download(new Blob([JSON.stringify({ app: 'masechet', v: APP_VERSION, exported: Date.now(), projects: all })], { type: 'application/json' }), `מסכת-גיבוי-${stamp()}.json`);
  localStorage.setItem('masechet.lastBackup', Date.now());
}
async function restore(file) {
  try {
    const data = JSON.parse(await file.text());
    const list = data.projects || (data.paras ? [data] : []);
    let added = 0, newer = 0, skipped = 0;
    for (const p of list) {
      const cur = await DB.get(p.id);
      if (!cur) { await DB.put(p); added++; }
      else if ((p.updated || 0) > (cur.updated || 0)) { await DB.put(p); newer++; }
      else skipped++;
    }
    let divided = 0;
    for (const d of data.divisions || []) for (const p of await DB.all()) {   // חלוקה לנושאים שהוכנה מראש: מצורפת לפי מזהי הפסקאות, בלי לגעת בטקסט
      if (p.tpj) continue;
      if (p.tp) {                                                    // החלוקה כבר כאן: משלימים רק טיעונים שחסרים
        let n = 0; for (const t of p.tp.topics) { const c = d.topics.find(x => x.id === t.id)?.claim; if (c && !t.claim && d.pid === (p.paras || []).find(x => x.id === d.pid)?.id) { t.claim = c; n++; } }
        if (n) { p.updated = Date.now(); await DB.put(p); divided++; } continue;
      }
      if (!(p.paras || []).some(x => d.as[x.id])) continue;
      p.tp = clone({ topics: d.topics, as: d.as, at: Date.now() }); p.updated = Date.now(); await DB.put(p); divided++;
    }
    if (divided) { toast(divided === 1 ? 'סדרה אחת עודכנה: נושאים וטיעונים' : `${divided} סדרות עודכנו: נושאים וטיעונים`); return home(); }
    toast(`שוחזרו ${added} חדשים, ${newer} עודכנו, ${skipped} כבר עדכניים`);
    home();
  } catch { toast('קובץ הגיבוי לא תקין'); }
}
async function requestPersist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {}
}

/* ---------- HOME ---------- */
function projStats(p) {
  const L = (p.paras || []).filter(x => !x.del && x.t === 'p');
  let words = 0, asg = 0;
  for (const x of L) { const n = plain(x.html).trim().split(/\s+/).filter(Boolean).length; words += n; if ((x.a || []).length || (x.h || []).length) asg += n; }
  return { words, paras: L.length, topics: (p.topics || []).length, heads: (p.heads || []).length, pct: words ? Math.round(asg / words * 100) : 0 };
}
function ago(t) {
  const d = Math.floor((Date.now() - t) / 864e5);
  if (d <= 0) return 'היום'; if (d === 1) return 'אתמול'; if (d < 7) return `לפני ${d} ימים`;
  return new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' });
}
/* ---------- תיקיות: רשומה אחת מסונכרנת, בלי לגעת בשיעורים עצמם ---------- */
let curFolder = null;
const Folders = {
  ID: '__folders',
  async load() { const r = await DB.get(this.ID); return { id: this.ID, title: '', updated: r?.updated || 0, folders: r?.folders || [], in: r?.in || {} }; },   // in: {מזהה שיעור: מזהה תיקייה}
  async save(r) { r.updated = Math.max(Date.now(), r.updated + 1); await DB.put(r); },
  async set(ids, fid) { const r = await this.load(); for (const id of ids) if (fid) r.in[id] = fid; else delete r.in[id]; await this.save(r); },
  async adopt(id, like) { const r = await this.load(), f = like ? r.in[like] : curFolder; if (f && r.folders.some(x => x.id === f)) await this.set([id], f); },   // שיעור שנוצר בתוך תיקייה נשאר בה
};
const lessonsN = n => n === 1 ? 'שיעור אחד' : n ? `${n} שיעורים` : 'אין בה עדיין שיעורים';
function homeCard(p) {
  const s = projStats(p); return `
        <article class="hm-card" data-id="${p.id}" tabindex="0">
          <div class="hm-ctop"><h3>${esc(p.title)}</h3><button class="ib" data-pop data-more="${p.id}" aria-label="אפשרויות">${ic('more')}</button></div>
          <div class="hm-meta"><span>${fmt(s.words)} מילים</span><span>${s.topics ? s.topics + ' נושאים' : 'בלי נושאים עדיין'}</span>${s.heads ? `<span>${s.heads} כותרות</span>` : ''}</div>
          ${typeof segCard === 'function' ? segCard(p) : ''}<div class="hm-prog"><i style="width:${s.pct}%"></i></div>
          <div class="hm-foot"><span>${s.pct}% תחת נושא</span><span>${ago(p.updated)}</span></div>
        </article>`;
}
function folderCard(f, L) {
  return `
        <article class="hm-card hm-folder" data-f="${f.id}" tabindex="0">
          <div class="hm-ctop"><span class="hm-fic">${ic('folder')}</span><h3>${esc(f.name)}</h3><button class="ib" data-pop data-fmore="${f.id}" aria-label="אפשרויות התיקייה">${ic('more')}</button></div>
          <div class="hm-meta"><span>${lessonsN(L.length)}</span>${L.length ? `<span>${fmt(L.reduce((n, p) => n + projStats(p).words, 0))} מילים</span>` : ''}</div>
        </article>`;
}
function folderMenu(b, fid) {
  const pop = openPop(b, `<div class="menu"><button data-a="ed">שינוי שם ובחירת שיעורים</button><button data-a="rm" class="dz">פירוק התיקייה (השיעורים נשארים)</button></div>`);
  pop.onclick = async ev => {
    const a = ev.target.closest('button')?.dataset.a; if (!a) return; closePop();
    if (a === 'ed') return folderDialog(fid);
    const r = await Folders.load(), old = clone(r);
    r.folders = r.folders.filter(f => f.id !== fid); for (const k in r.in) if (r.in[k] === fid) delete r.in[k];
    await Folders.save(r); home();
    toast('התיקייה פורקה, השיעורים נשארו', async () => { old.updated = (await Folders.load()).updated; await Folders.save(old); home(); });
  };
}
async function folderDialog(fid, pick = []) {                       // יצירה או עריכה: שם + סימון השיעורים שבתוכה
  const r = await Folders.load(), f = r.folders.find(x => x.id === fid);
  const all = (await DB.all()).filter(p => !String(p.id).startsWith('__')).sort((a, b) => a.title.localeCompare(b.title, 'he', { numeric: true }));
  const w = dlg(`<h2>${f ? 'עריכת התיקייה' : 'תיקייה חדשה'}</h2>
    <label for="fn">שם התיקייה</label><input type="text" id="fn" value="${esc(f?.name || '')}" placeholder="למשל: הרב לוינשטיין">
    <div class="fl-top"><span id="fcnt"></span><button class="lnk" id="fall">סימון הכול</button></div>
    <div class="fl">${all.map(p => { const o = r.folders.find(x => x.id === r.in[p.id]); return `<label class="fl-i"><input type="checkbox" value="${p.id}"${(f && o === f) || pick.includes(p.id) ? ' checked' : ''}><span>${esc(p.title)}${o && o !== f ? `<small>נמצא עכשיו ב"${esc(o.name)}"</small>` : ''}</span></label>`; }).join('')}</div>
    <div class="row"><button class="btn pri" id="fgo">${f ? 'שמירה' : 'יצירה'}</button><button class="btn" id="fc">ביטול</button><span id="ferr" style="color:var(--danger);font-size:13px"></span></div>`);
  const B = $$('.fl input', w), cnt = () => { const n = B.filter(b => b.checked).length; $('#fcnt', w).textContent = `${n} מסומנים מתוך ${B.length}`; $('#fall', w).textContent = n === B.length ? 'ביטול הסימון' : 'סימון הכול'; };
  cnt(); $('.fl', w).onchange = cnt;
  $('#fall', w).onclick = () => { const on = B.some(b => !b.checked); B.forEach(b => { b.checked = on; }); cnt(); };
  $('#fc', w).onclick = closeDlg; $('#fn', w).focus();
  const go = async () => {
    const name = $('#fn', w).value.trim(); if (!name) { $('#ferr', w).textContent = 'צריך לתת שם לתיקייה'; return $('#fn', w).focus(); }
    const x = await Folders.load(); let g = x.folders.find(y => y.id === fid);
    if (!g) { g = { id: uid(), name }; x.folders.push(g); } g.name = name;
    for (const b of B) if (b.checked) x.in[b.value] = g.id; else if (x.in[b.value] === g.id) delete x.in[b.value];
    await Folders.save(x); closeDlg(); home();
  };
  $('#fgo', w).onclick = go; $('#fn', w).onkeydown = e => { if (e.key === 'Enter') go(); };
}
async function moveDialog(id) {
  const r = await Folders.load(); if (!r.folders.length) return folderDialog(null, [id]);
  const w = dlg(`<h2>לאיזו תיקייה?</h2><div class="fl">${r.folders.map(f => `<button class="fl-i" data-f="${f.id}">${ic('folder')}<span>${esc(f.name)}${r.in[id] === f.id ? '<small>השיעור כבר כאן</small>' : ''}</span></button>`).join('')}</div>
    <div class="row"><button class="btn" id="mn">תיקייה חדשה</button><button class="btn" id="mc">ביטול</button></div>`);
  $('#mc', w).onclick = closeDlg; $('#mn', w).onclick = () => folderDialog(null, [id]);
  $$('[data-f]', w).forEach(b => b.onclick = async () => { await Folders.set([id], b.dataset.f); closeDlg(); home(); });
}
async function home() {
  P = null;
  const all = (await DB.all()).filter(p => !String(p.id).startsWith('__')).sort((a, b) => b.updated - a.updated);
  const F = await Folders.load(), fof = p => F.folders.some(f => f.id === F.in[p.id]) ? F.in[p.id] : null;
  const cur = F.folders.find(f => f.id === curFolder) || null; if (!cur) curFolder = null;
  history.replaceState(null, '', cur ? '#f:' + cur.id : location.pathname);
  const list = cur ? all.filter(p => fof(p) === cur.id).sort((a, b) => a.title.localeCompare(b.title, 'he', { numeric: true })) : all.filter(p => !fof(p));
  const inF = f => all.filter(p => fof(p) === f.id);
  const cards = list.map(homeCard).join(''), path = typeof segPath === 'function' ? segPath(cur ? list : all) : null;
  let persisted = false; try { persisted = await navigator.storage?.persisted?.(); } catch {}
  const lb = +localStorage.getItem('masechet.lastBackup') || 0;
  $('#app').innerHTML = `<div class="hm">
    ${cur ? `<header class="hm-fhead">
      <button class="hm-link hm-up" id="fback">${ic('back')} כל השיעורים</button>
      <div class="hm-fttl"><span class="hm-fic">${ic('folder')}</span><h1>${esc(cur.name)}</h1><button class="ib" data-pop id="fmore" aria-label="אפשרויות התיקייה">${ic('more')}</button></div>
      <p class="hm-tag">${lessonsN(list.length)}</p>
    </header>` : `<header class="hm-hero">
      <img class="hm-emb" src="icons/emblem.png" alt="">
      <h1 class="hm-title">מסכת</h1>
      <p class="hm-tag">קוראים, ממפים לנושאים, ובונים שלד רעיוני לעריכה</p>
      <div class="hm-orn" aria-hidden="true"><span></span><i></i><span></span></div>
      <button class="hm-new" id="hn">${ic('plus')} שיעור חדש</button>
    </header>`}
    <section class="hm-list">
      ${cur ? `<div class="hm-sec"><button class="btn" id="hn">${ic('plus')} שיעור חדש</button><button class="btn" id="fadd">הוספה והוצאה של שיעורים</button></div>
        ${path ? segPathHTML(path) + '<div class="hm-sec"><h2>כל השיעורים בתיקייה</h2></div>' : ''}${list.length ? `<div class="hm-grid">${cards}</div>` : '<div class="hm-empty"><h2>התיקייה ריקה</h2><p>אפשר להכניס אליה שיעורים קיימים, או ליצור בה שיעור חדש.</p></div>'}`
      : all.length ? `${path ? `<div class="rp">${segContHTML(path)}</div>` : ''}
        <div class="hm-sec"><h2>תיקיות</h2>${F.folders.length ? `<span>${F.folders.length}</span>` : ''}<button class="hm-link hm-nf" id="fnew">${ic('plus')} תיקייה חדשה</button></div>
        ${F.folders.length ? `<div class="hm-grid">${F.folders.map(f => folderCard(f, inF(f))).join('')}</div>` : ''}
        ${list.length ? `<div class="hm-sec"><h2>${F.folders.length ? 'שיעורים שאינם בתיקייה' : 'השיעורים שלך'}</h2><span>${list.length}</span></div><div class="hm-grid">${cards}</div>` : ''}`
      : `<div class="hm-empty"><h2>מתחילים בשיעור הראשון</h2><p>מעלים קובץ Word או מדביקים תמלול, עורכים, וכותבים בתוך הטקסט שורות נושא (#) – והשלד נבנה מהן.</p></div>`}
    </section>
    <footer class="hm-bottom">
      <div class="hm-tools">
        <button class="hm-link" id="hs2"><span class="syncst ${Sync.key ? Sync.state : 'off'}"></span>${Sync.key ? 'סנכרון: ' + (SYNC_LABEL[Sync.state] || '') : 'חיבור סנכרון בין המכשירים'}</button>
        <button class="hm-link" id="htm">בנק מונחים</button>
        <button class="hm-link" id="hb">גיבוי של הכול</button>
        <label class="hm-link">שחזור מגיבוי<input type="file" id="hr" accept=".json,application/json" hidden></label>
      </div>
      <p>${persisted ? 'האחסון במכשיר מוגן' : 'מומלץ להתקין את מסכת כדי שהאחסון במכשיר יהיה מוגן'} · <span id="homesync">${syncLine()}</span> · גיבוי אחרון: ${lb ? new Date(lb).toLocaleDateString('he-IL') : 'עדיין לא'} · גרסה ${BUILD}</p>
      <button id="hs" hidden></button>
    </footer>
  </div>`;
  $('#hn').onclick = newDialog;
  $('#hs').onclick = syncDialog; $('#hs2').onclick = syncDialog;
  $('#hb').onclick = backupAll; $('#htm').onclick = termsDialog;
  $('#hr').onchange = e => e.target.files[0] && restore(e.target.files[0]);
  if (cur) {
    $('#fback').onclick = () => { curFolder = null; home(); };
    $('#fadd').onclick = () => folderDialog(cur.id);
    $('#fmore').onclick = e => folderMenu(e.currentTarget, cur.id);
  } else if ($('#fnew')) $('#fnew').onclick = () => folderDialog();
  if (path) segPathBind(path);
  $$('.hm-folder').forEach(r => { const go = () => { curFolder = r.dataset.f; home(); scrollTo(0, 0); }; r.onclick = e => { if (!e.target.closest('[data-fmore]')) go(); }; r.onkeydown = e => { if (e.key === 'Enter' && e.target === r) go(); }; });
  $$('[data-fmore]').forEach(b => b.onclick = e => { e.stopPropagation(); folderMenu(b, b.dataset.fmore); });
  $$('.hm-card[data-id]').forEach(r => { r.onclick = e => { if (!e.target.closest('[data-more]')) openProject(r.dataset.id); }; r.onkeydown = e => { if (e.key === 'Enter') openProject(r.dataset.id); }; });
  $$('[data-more]').forEach(b => b.onclick = e => {
    e.stopPropagation(); const id = b.dataset.more;
    const pop = openPop(b, `<div class="menu"><button data-a="mv">העברה לתיקייה</button>${F.folders.some(f => f.id === F.in[id]) ? '<button data-a="out">הוצאה מהתיקייה</button>' : ''}<button data-a="dup">שכפול</button><button data-a="del" class="dz">מחיקת השיעור</button></div>`);
    pop.onclick = async ev => {
      const a = ev.target.closest('button')?.dataset.a; if (!a) return; closePop();
      if (a === 'mv') return moveDialog(id);
      if (a === 'out') { await Folders.set([id], null); return home(); }
      const p = await DB.get(id);
      if (a === 'dup') {
        p.id = uid(); delete p.tpj;
        for (const [hid, L] of Object.entries(p.lec || {})) {        // לכל עותק תמלול גולמי משלו
          const r = await DB.get(L.rid); L.rid = `__raw_${p.id}_${hid}`; if (L.status === 'run') L.status = 'err';
          if (r) { r.id = L.rid; r.updated = Date.now(); await DB.put(r); }
        }
        p.title += ' (עותק)'; p.updated = Date.now(); await DB.put(p); await Folders.adopt(p.id, id); home(); }
      if (a === 'del') {
        const raws = []; for (const L of Object.values(p.lec || {})) { const r = await DB.get(L.rid); if (r) { raws.push(r); await DB.del(L.rid); } }
        if (p.tpj) await DB.del('__tp_' + id);
        await DB.del(id); home(); toast('השיעור נמחק', async () => { for (const r of raws) await DB.put(r); await DB.put(p); home(); });
      }
    };
  });
}

/* ---------- PROJECT ---------- */
async function openProject(id) {
  P = await DB.get(id); if (!P) return home();
  P.order ||= {}; P.recent ||= [];
  if (P.cl) P.cards ||= [];
  view = { mode: 'read', topic: null };
  history.replaceState(null, '', '#' + id);
  $('#app').innerHTML = `<div class="proj">
    <div class="top">
      <button class="ib" id="pb" aria-label="לכל השיעורים">${ic('back')}</button>
      <button class="ib drawerbtn" id="pd" aria-label="שלד">${ic('menu')}</button>
      <div class="title" id="pt" contenteditable="plaintext-only" spellcheck="false"></div>
      <span class="sp"></span>
      <div class="seg"><button id="vr">טקסט</button><button id="vt">נושא</button></div>
      <button id="syncbtn" class="ib" title="סנכרון" aria-label="סנכרון"><span id="syncst" class="syncst ${Sync.key ? Sync.state : 'off'}" title="${SYNC_LABEL[Sync.key ? Sync.state : 'off']}"></span></button>
      <button class="ib" id="px" data-pop aria-label="ייצוא">${ic('down')}</button>
    </div>
    <aside class="side" id="side"></aside><div class="scrim" id="scrim"></div>
    <main class="main" id="main"><div class="col" id="col"></div></main></div>`;
  $('#pt').textContent = P.title;
  $('#pt').oninput = () => { P.title = $('#pt').textContent.trim() || 'שיעור ללא שם'; save(); };
  $('#pt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  $('#syncbtn').onclick = syncDialog;
  $('#pb').onclick = async () => { await flush(); home(); };
  $('#pd').onclick = () => $('.proj').classList.add('drawer');
  $('#scrim').onclick = () => $('.proj').classList.remove('drawer');
  $('#vr').onclick = () => go('read');
  $('#vt').onclick = () => { const t = view.topic && topic(view.topic) ? view.topic : (tops()[0]?.id); if (t) go('topic', t); else toast('עדיין אין נושאים'); };
  $('#px').onclick = () => {
    const pop = openPop($('#px'), `<div class="menu"><button data-a="sk">Word – לפי השלד</button><button data-a="fl">Word – טקסט רציף עם נושאים</button><button data-a="bk">גיבוי השיעור (קובץ)</button><hr><button data-a="tm">בנק מונחים</button>${P.cl ? '<button data-a="raw">התמלול הגולמי</button><button data-a="rawdl">הורדת התמלול הגולמי</button>' : ''}</div>`);
    pop.onclick = e => { const a = e.target.closest('button')?.dataset.a; closePop();
      if (a === 'sk') exportSkeleton(); if (a === 'fl') exportFlow(); if (a === 'tm') termsDialog(); if (a === 'raw') rawView(null);
      if (a === 'rawdl') download(new Blob([P.raw || ''], { type: 'text/plain;charset=utf-8' }), `${P.title} – תמלול גולמי.txt`);
      if (a === 'bk') { download(new Blob([JSON.stringify({ app: 'masechet', v: APP_VERSION, projects: [P] })], { type: 'application/json' }), `${P.title}-גיבוי-${stamp()}.json`); localStorage.setItem('masechet.lastBackup', Date.now()); } };
  };
  render();
}

function go(mode, tid, focusPara) {
  if (mode !== 'read') { closeBar(); clearSel(); if (pill.pid) { pill = { pid: null, mode: 'idle' }; } }
  view = { mode, topic: tid ?? null };
  $('.proj')?.classList.remove('drawer');
  render(); $('#main').scrollTop = 0;
  if (focusPara) {
    const el = $(`.para[data-id="${focusPara}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
  }
}

function render() {
  if (!P) return;
  if (view.topic && !topic(view.topic) && !['un', 'trash'].includes(view.topic)) view = { mode: 'read', topic: null };
  renderSide();
  $('#vr').classList.toggle('on', view.mode === 'read');
  $('#vt').classList.toggle('on', view.mode === 'topic');
  const st = $('#main').scrollTop;
  if (view.mode === 'read') renderRead();
  else if (view.topic === 'un') renderList('un');
  else if (view.topic === 'trash') renderList('trash');
  else renderTopic(view.topic);
  if (view.mode !== 'read') decorateCards();
  $('#main').scrollTop = st;
}



/* ---------- multi-select paragraphs ---------- */
const selP = new Set(); let selAnchor = null, justMarked = false, cut = null;   // cut: סימון שמתחיל/נגמר באמצע פסקה – הפיצול נעשה רק בשיוך
const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
function markHL() {
  if (!HL) return; CSS.highlights.delete('pick');
  document.body.classList.toggle('hlsel', selP.size > 0);
  if (!selP.size) return;
  const rs = [];
  $$('#col .para.picked .txt').forEach(t => {
    const id = t.closest('.para').dataset.id, len = t.textContent.length;
    const s = cut && id === cut.sPid ? cut.sOff : 0, e = cut && id === cut.ePid ? cut.eOff : len;
    const a = pointAt(t, s), b = pointAt(t, e), r = document.createRange();
    try { r.setStart(a.node, a.off); r.setEnd(b.node, b.off); rs.push(r); } catch {}
  });
  CSS.highlights.set('pick', new Highlight(...rs));
}
function materialize() {                                          // מבצע את הפיצול של סימון חלקי, ומחזיר את הפסקאות המסומנות
  const order = live().filter(p => p.t === 'p').map(p => p.id);
  if (!cut) return order.filter(id => selP.has(id));
  const c = cut; cut = null;
  const others = [...selP];
  if (c.cutEnd) splitAtOffset(c.ePid, c.eOff);
  let first = c.sPid;
  if (c.cutStart) first = splitAtOffset(c.sPid, c.sOff) || c.sPid;
  const Lp = live().filter(p => p.t === 'p').map(p => p.id);
  const last = c.sPid === c.ePid && c.cutStart ? first : c.ePid;
  const i1 = Lp.indexOf(first), i2 = Lp.indexOf(last);
  const range = Lp.slice(i1, i2 + 1);
  const extra = others.filter(id => !Lp.slice(Lp.indexOf(c.sPid), i2 + 1).includes(id) && id !== c.sPid);
  selP.clear(); [...range, ...extra].forEach(id => selP.add(id));
  return Lp.filter(id => selP.has(id));
}
function applySel() {
  $$('.para').forEach(r => { const on = selP.has(r.dataset.id); r.classList.toggle('picked', on); if (!r.classList.contains('h') && !NARROW() && !TAB() && view.mode === 'read') r.draggable = on; });
  let bar = $('#selbar');
  if (selP.size >= (TAB() ? 2 : 1)) {
    if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; document.body.append(bar); }
    const w = [...selP].map(para).filter(Boolean).reduce((s, p) => s + wc(p), 0);
    bar.innerHTML = `<b>${selP.size}</b> ${selP.size === 1 ? 'פסקה מסומנת' : 'פסקאות מסומנות'} (${fmt(w)} מילים) · ${TAB() ? 'אמור או הקלד נושא בשוליים' : 'גרור לנושא בשלד, או הקלד נושא ו־Enter'} · <button id="selx">ביטול הסימון</button>`;
    $('#selx').onclick = clearSel;
  } else bar?.remove();
  markHL();
}
function clearSel() { selP.clear(); selAnchor = null; cut = null; applySel(); }
function rangeSel(a, b) {
  const L = live().filter(p => p.t === 'p').map(p => p.id); let i = L.indexOf(a), j = L.indexOf(b); if (i < 0 || j < 0) return;
  if (i > j) [i, j] = [j, i]; for (let k = i; k <= j; k++) selP.add(L[k]);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && selP.size) clearSel(); });
// הקשה בכל מקום מבטלת את הסימון (חוץ משדה הנושא, שבו משייכים את המסומן)
document.addEventListener('click', e => {
  if (!selP.size || justMarked) return;
  if (e.target.closest('#pop, #selbar, .dlgwrap, #toast, #mbar, .pill')) return;
  if (e.target.closest('.para.picked .tin')) return;          // השדה של פסקה מסומנת – שם משייכים את הסימון
  if (e.target.closest('.para .txt')) return;               // מטופל בלחיצה על הפסקה עצמה
  clearSel();
});

/* ---------- word counts ---------- */
const wcCache = new Map();
function wc(p) { const c = wcCache.get(p.id); if (c && c.h === p.html) return c.n; const t = plain(p.html).trim(); const n = t ? t.split(/\s+/).length : 0; wcCache.set(p.id, { h: p.html, n }); return n; }
const fmt = n => n.toLocaleString('he-IL');
function topicWords(id) { const ids = [id, ...kids(id).map(k => k.id)]; return live().filter(p => p.a.some(a => ids.includes(a))).reduce((s, p) => s + wc(p), 0); }
function totalWords() { return live().reduce((s, p) => s + wc(p), 0); }
let sideT; function sideSoon() { clearTimeout(sideT); sideT = setTimeout(() => { if (P && !$('.side .rn')) renderSide(); const h = $('#twc'); if (h && view.topic && topic(view.topic)) h.textContent = topicStat(view.topic); }, 400); }
function topicStat(id) { return `${topicCount(id)} פסקאות · ${fmt(topicWords(id))} מילים`; }

/* ---------- sidebar ---------- */
function renderSide() {
  const s = $('#side');
  const un = live().filter(p => p.t === 'p' && !p.a.length).length;
  const tr = P.paras.filter(p => p.del).length;
  const row = (t, child) => `<div class="tn ${child ? 'child' : 'top1'} ${view.mode === 'topic' && view.topic === t.id ? 'sel' : ''}" data-tid="${t.id}">
    <span class="grip" aria-label="גרירה">${ic('grip')}</span><span class="nm">${esc(t.name)}</span><span class="wc" title="מילים">${fmt(topicWords(t.id))}</span><span class="ct" title="פסקאות">${topicCount(t.id)}</span>
    <button class="ib more" data-pop data-tm="${t.id}" aria-label="אפשרויות נושא">${ic('more')}</button></div>`;
  const unW = live().filter(p => p.t === 'p' && !p.a.length).reduce((x, p) => x + wc(p), 0);
  s.innerHTML = `<div class="tot">כל הטקסט: <b>${fmt(totalWords())}</b> מילים</div>
    <h3>שלד <span class="legend">מילים · פסקאות</span> <button class="addt" id="at">${ic('plus')} נושא</button></h3>
    <div id="tree">${tops().map(t => row(t, false) + kids(t.id).map(k => row(k, true)).join('')).join('')}</div>
    <div class="tn newdrop" id="newdrop">${ic('plus')} גרירה לכאן – נושא חדש</div>
    ${P.topics.length ? '' : '<div class="hint" style="margin:6px">נושאים נוצרים תוך כדי קריאה: לחיצה על פסקה מעמידה את הסמן בשדה הנושא שלה; מקלידים ו־Enter. Tab עובר לפסקה הבאה, ו־Enter בשדה ריק משייך לאותו נושא כמו הפסקה הקודמת. לסימון: מסמנים בעכבר כמו טקסט רגיל – כל פסקה שהסימון נוגע בה מסומנת – ואז גוררים לנושא. לעריכת הטקסט – לחיצה כפולה.</div>'}
    <div class="sys">
      <div class="tn ${view.topic === 'un' ? 'sel' : ''}" data-sys="un"><span class="nm">לא משויך</span><span class="wc">${fmt(unW)}</span><span class="ct">${un}</span></div>
      ${tr ? `<div class="tn ${view.topic === 'trash' ? 'sel' : ''}" data-sys="trash"><span class="nm">פסקאות שנמחקו</span><span class="ct">${tr}</span></div>` : ''}
    </div>`;
  $('#at').onclick = () => { const t = { id: uid(), name: 'נושא חדש', idea: '', parent: null }; P.topics.push(t); save(); go('topic', t.id); setTimeout(() => { const h = $('.th'); if (h) { h.focus(); document.execCommand('selectAll'); } }, 30); };
  $$('.tn[data-tid]', s).forEach(r => r.onclick = e => { if (e.target.closest('.grip,.more')) return; go('topic', r.dataset.tid); });
  const isPara = e => [...e.dataTransfer.types].includes('text/masechet-para');
  $$('.tn[data-tid], #newdrop', s).forEach(r => {
    r.addEventListener('dragover', e => { if (!isPara(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; r.classList.add('drop'); });
    r.addEventListener('dragleave', () => r.classList.remove('drop'));
    r.addEventListener('drop', e => {
      if (!isPara(e)) return; e.preventDefault(); r.classList.remove('drop');
      let ids = e.dataTransfer.getData('text/masechet-para').split(',').filter(id => para(id)); if (!ids.length) return;
      const snap = clone(P);
      if (cut && ids.some(id => selP.has(id))) { ids = materialize(); }
      const splitDone = !!snap && snap.paras.length !== P.paras.length;
      let tid = r.dataset.tid, fresh = false;
      if (!tid) { const t = { id: uid(), name: 'נושא חדש', idea: '', parent: null }; P.topics.push(t); tid = t.id; fresh = true; }
      const todo = ids.filter(id => !para(id).a.includes(tid));
      if (!todo.length) { toast(ids.length > 1 ? 'הפסקאות כבר משויכות לנושא הזה' : 'הפסקה כבר משויכת לנושא הזה'); return; }
      todo.forEach(id => assign(id, tid)); save();
      clearSel();
      if (view.mode === 'read' && !NARROW() && !splitDone) todo.forEach(id => refreshMargin(id)); else render();
      renderSide();
      const row2 = $(`.tn[data-tid="${tid}"]`); row2?.classList.add('flashrow'); setTimeout(() => row2?.classList.remove('flashrow'), 900);
      if (fresh) renameInline(tid); else toast(todo.length > 1 ? `${todo.length} פסקאות שויכו ל"${tname(tid)}"` : `שויך ל"${tname(tid)}"`, () => { P = snap; save(); render(); });
    });
  });
  $$('.tn[data-sys]', s).forEach(r => r.onclick = () => go('topic', r.dataset.sys));
  $$('[data-tm]', s).forEach(b => b.onclick = e => { e.stopPropagation(); topicMenu(b, b.dataset.tm); });
  sortable($('#tree'), '.tn', '.grip', (el, tgt, before) => {
    const t = topic(el.dataset.tid), g = topic(tgt.dataset.tid); if (!t || !g || t === g) return;
    const hasKids = kids(t.id).length > 0;
    withUndo('הנושא הוזז', () => {
      let anchor = g;
      if (hasKids && g.parent) anchor = topic(g.parent);       // נושא עם תתי-נושאים נשאר ברמה עליונה
      if (anchor === t) return;
      t.parent = hasKids ? null : anchor.parent;
      if (!hasKids && !g.parent && !before && kids(g.id).length) { t.parent = g.id; anchor = kids(g.id)[0]; before = true; }
      P.topics.splice(P.topics.indexOf(t), 1);
      let i = P.topics.indexOf(anchor); if (!before) i++;
      P.topics.splice(i, 0, t);
    });
  });
}

function renameInline(tid) {
  const r = $(`.tn[data-tid="${tid}"] .nm`); if (!r) return;
  const t = topic(tid);
  r.innerHTML = `<input class="rn" value="${esc(t.name)}">`;
  const i = r.querySelector('input'); i.focus(); i.select();
  const done = () => { t.name = i.value.trim() || 'נושא חדש'; save(); renderSide(); if (view.mode === 'read' && !NARROW()) $$('.para').forEach(bindMarginRefresh); };
  i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') i.blur(); };
  i.onblur = done; i.onclick = e => e.stopPropagation();
}
function bindMarginRefresh(row) { if (row.querySelector('.chip')) refreshMargin(row.dataset.id); }
function topicMenu(btn, tid) {
  const t = topic(tid);
  const others = tops().filter(x => x.id !== tid && !kids(tid).length);
  const pop = openPop(btn, `<div class="menu">
    <button data-a="ren">שינוי שם</button>
    ${!t.parent ? '<button data-a="sub">הוספת תת־נושא</button>' : '<button data-a="up">הפיכה לנושא ראשי</button>'}
    ${!kids(tid).length && others.length ? '<button data-a="mv">העברה לתוך נושא…</button>' : ''}
    <button data-a="del" class="dz">מחיקת הנושא</button></div>`);
  pop.onclick = e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'mv') {
      pop.innerHTML = `<div class="menu">${others.map(o => `<button data-to="${o.id}">${esc(o.name)}</button>`).join('')}</div>`;
      pop.onclick = ev => { const to = ev.target.closest('button')?.dataset.to; closePop(); if (to) withUndo('הנושא הועבר', () => { t.parent = to; P.topics.splice(P.topics.indexOf(t), 1); const ks = kids(to); const last = ks.length ? ks[ks.length - 1] : topic(to); P.topics.splice(P.topics.indexOf(last) + 1, 0, t); }); };
      return;
    }
    closePop();
    if (a === 'ren') { go('topic', tid); setTimeout(() => { const h = $('.th'); h?.focus(); document.execCommand('selectAll'); }, 30); }
    if (a === 'sub') { const k = { id: uid(), name: 'תת־נושא חדש', idea: '', parent: tid }; const ks = kids(tid); const last = ks.length ? ks[ks.length - 1] : t; P.topics.splice(P.topics.indexOf(last) + 1, 0, k); save(); go('topic', k.id); setTimeout(() => { $('.th')?.focus(); document.execCommand('selectAll'); }, 30); }
    if (a === 'up') withUndo('הנושא הפך לראשי', () => { t.parent = null; });
    if (a === 'del') withUndo(`הנושא "${t.name}" נמחק`, () => {
      const ids = [tid, ...kids(tid).map(k => k.id)];
      P.topics = P.topics.filter(x => !ids.includes(x.id));
      P.paras.forEach(p => p.a = p.a.filter(x => !ids.includes(x)));
      ids.forEach(i => delete P.order[i]); P.recent = P.recent.filter(x => !ids.includes(x));
      if (ids.includes(view.topic)) view = { mode: 'read', topic: null };
    });
  };
}

/* ---------- reading view ---------- */
function marginRead(p, n) {
  if (p.t === 'h') return `<div class="mg"><div class="num"><span></span><button class="ib" data-pop data-pm="${p.id}" aria-label="אפשרויות">${ic('more')}</button></div></div>`;
  return `<div class="mg"><div class="num"><span>${n}</span><input class="tin" data-pop data-tin="${p.id}" placeholder="${p.a.length ? '+ נושא' : 'נושא…'}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="שיוך לנושא"><button class="ib" data-pop data-pm="${p.id}" aria-label="אפשרויות פסקה">${ic('more')}</button></div>
    ${p.a.map(a => `<span class="chip"><span class="cn" data-go="${a}" title="${esc(tname(a))}">${esc(tname(a))}</span><button class="cx" data-un="${a}" data-pid="${p.id}" aria-label="ביטול שיוך">${ic('x', 'i')}</button></span>`).join('')}</div>`;
}
function renderRead() {
  const nums = numbers();
  const nar = NARROW(), tab = TAB(); deviceClass();
  $('#col').innerHTML = live().map(p => `<div class="para ${p.t === 'h' ? 'h l' + p.lvl : ''} ${p.t === 'p' && !p.a.length ? 'un' : ''} ${p.q ? 'q' : ''}" data-id="${p.id}">
    <div class="txt" contenteditable="false" dir="rtl">${p.html}</div>${tab ? `<div class="tmg">${p.t === 'p' ? tabLabels(p, false) : ''}</div>` : nar ? (p.t === 'p' ? `<div class="mtags">${esc(p.a.map(tname).join(' · '))}</div>` : '') : marginRead(p, nums[p.id])}</div>`).join('')
    || '<div class="empty">אין פסקאות.</div>';
  bindParas($('#col'), true);
  if (!tab) $$('.para', $('#col')).forEach(bindMargin);
  $$('.para .txt', $('#col')).forEach(el => {
    const row = el.closest('.para'), pid = row.dataset.id;
    el.addEventListener('mousedown', e => { if (e.shiftKey) e.preventDefault(); });
    el.addEventListener('click', e => {
      if (TAB()) return;
      if (el.isContentEditable) return;
      if (row.classList.contains('h')) return;
      if (justMarked) return;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        getSelection().removeAllRanges();
        if (e.shiftKey && selAnchor) { rangeSel(selAnchor, pid); }
        else if (e.shiftKey && activePid) { selP.add(activePid); rangeSel(activePid, pid); selAnchor = activePid; }
        else { selP.has(pid) ? selP.delete(pid) : selP.add(pid); selAnchor = pid; }
        if (selP.size === 1 && !selAnchor) selAnchor = pid;
        applySel(); setActive(pid, false); row.querySelector('.tin')?.focus({ preventScroll: true });
        return;
      }
      if (!getSelection().isCollapsed) return;            // גרירה לבחירת טקסט – לא להפריע
      if (selP.size) clearSel();
      selAnchor = pid;
      setActive(pid, false); row.querySelector('.tin')?.focus({ preventScroll: true });
    });
    el.addEventListener('dblclick', e => { if (!el.isContentEditable) startEdit(el, e.clientX, e.clientY); });
    el.addEventListener('blur', () => { el.contentEditable = 'false'; row.draggable = selP.has(pid); });
  });
  applySel();
  if (tab) { bindTablet(); return; }
  if (NARROW()) {
    $$('.para:not(.h)', $('#col')).forEach(row => row.addEventListener('click', e => {
      if (e.target.closest('.txt')?.isContentEditable) return;
      if (!getSelection().isCollapsed) return;
      openBar(row.dataset.id);
    }));
    if (barPid && $(`.para[data-id="${barPid}"]`)) { $(`.para[data-id="${barPid}"]`).classList.add('act'); drawBar(); } else closeBar();
    return;
  }
  const colEl = $('#col');
  if (!colEl._paint) {
    colEl._paint = 1;
    // סימון פסקאות בגרירת עכבר – לפי הגובה בלבד, יציב גם מחוץ למסך ובשינויי כיוון
    colEl.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || view.mode !== 'read' || NARROW() || TAB()) return;
      const row = e.target.closest('.para'); if (!row || !e.target.closest('.txt')) return;
      if (row.querySelector('.txt').isContentEditable || row.classList.contains('picked')) return;
      e.preventDefault();                                            // בלי סימון טקסט של הדפדפן
      const L = $$('#col .para:not(.h)'); if (!L.length) return;
      const startIdx = Math.max(0, L.indexOf(row.classList.contains('h') ? L.find(r => r.getBoundingClientRect().top > e.clientY) || L[L.length - 1] : row));
      const base = new Set(e.ctrlKey || e.metaKey ? selP : []);
      const x0 = e.clientX, y0 = e.clientY; let y = e.clientY, x = e.clientX, moving = false, cur = startIdx, raf = 0;
      const a0 = document.caretRangeFromPoint?.(e.clientX, e.clientY);
      const anchor = a0 && row.querySelector('.txt').contains(a0.startContainer) ? { node: a0.startContainer, off: a0.startOffset } : null;
      const focusAt = () => {                                        // נקודת סוף מדויקת בתוך הטקסט, גם כשהעכבר מחוץ לטור
        const t = L[cur].querySelector('.txt'), r = t.getBoundingClientRect(), m = $('#main').getBoundingClientRect();
        const cx = Math.max(r.left + 3, Math.min(r.right - 3, x)), cy = Math.max(r.top + 3, Math.min(r.bottom - 3, Math.max(m.top + 2, Math.min(m.bottom - 2, y))));
        const c = document.caretRangeFromPoint?.(cx, cy); return c && t.contains(c.startContainer) ? { node: c.startContainer, off: c.startOffset } : null;
      };
      let focus = null;
      const showSel = () => { if (!anchor) return; const f = focusAt(); if (!f) return; focus = f; try { getSelection().setBaseAndExtent(anchor.node, anchor.off, f.node, f.off); } catch {} };
      const pidv = e.pointerId;
      const idxAt = yy => {
        if (yy <= L[0].getBoundingClientRect().top) return 0;
        for (let k = 0; k < L.length; k++) { const r = L[k].getBoundingClientRect(); if (yy < r.bottom + 4) return k; }
        return L.length - 1;
      };
      const paint = () => {
        selP.clear(); base.forEach(x => selP.add(x));
        const [i, j] = startIdx <= cur ? [startIdx, cur] : [cur, startIdx];
        for (let k = i; k <= j; k++) selP.add(L[k].dataset.id);
        if (!anchor) $$('#col .para').forEach(r => r.classList.toggle('picking', selP.has(r.dataset.id)));   // הצבע עוקב אחרי הסימון המדויק עצמו
      };
      const loop = () => {
        const m = $('#main').getBoundingClientRect(), edge = 50;
        let v = 0;
        if (y < m.top + edge) v = -Math.min(40, (m.top + edge - y) / 3);
        else if (y > m.bottom - edge) v = Math.min(40, (y - (m.bottom - edge)) / 3);
        if (v) $('#main').scrollTop += v;
        const k = idxAt(y); if (k !== cur) { cur = k; paint(); }
        showSel();
        raf = requestAnimationFrame(loop);
      };
      const move = ev => {
        y = ev.clientY; x = ev.clientX; if (moving) showSel();
        if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) { moving = true; try { colEl.setPointerCapture(pidv); } catch {} paint(); raf = requestAnimationFrame(loop); }
      };
      const up = () => {
        colEl.removeEventListener('pointermove', move); colEl.removeEventListener('pointerup', up); colEl.removeEventListener('pointercancel', up);
        cancelAnimationFrame(raf);
        $$('#col .picking').forEach(r => r.classList.remove('picking'));
        if (!moving) return;                                          // לחיצה רגילה – מטופלת ב-click
        justMarked = true; setTimeout(() => justMarked = false, 60);
        getSelection().removeAllRanges();
        // סימון של חלק מפסקה: נזכרים בגבולות; הפיצול יקרה רק כשמשייכים
        cut = null;
        if (anchor && focus) {
          const A = { i: startIdx, off: offsetIn(L[startIdx].querySelector('.txt'), anchor.node, anchor.off) };
          const B = { i: cur, off: offsetIn(L[cur].querySelector('.txt'), focus.node, focus.off) };
          const [s0, e0] = (A.i < B.i || (A.i === B.i && A.off <= B.off)) ? [A, B] : [B, A];
          const sPid = L[s0.i].dataset.id, ePid = L[e0.i].dataset.id;
          const sLen = L[s0.i].querySelector('.txt').textContent.length, eLen = L[e0.i].querySelector('.txt').textContent.length;
          const cutEnd = e0.off > 2 && e0.off < eLen - 2, cutStart = s0.off > 2 && s0.off < sLen - 2 && !(sPid === ePid && e0.off - s0.off < 2);
          if (cutEnd || cutStart) cut = { sPid, sOff: cutStart ? s0.off : 0, ePid, eOff: cutEnd ? e0.off : eLen, cutStart, cutEnd };
        }
        applySel();
        const last = L[cur]; setActive(last.dataset.id, false); last.querySelector('.tin')?.focus({ preventScroll: true });
      };
      colEl.addEventListener('pointermove', move); colEl.addEventListener('pointerup', up); colEl.addEventListener('pointercancel', up);
    });
  }
  $$('.para:not(.h)', $('#col')).forEach(row => {
    row.draggable = selP.has(row.dataset.id);
    row.addEventListener('dragstart', e => {
      if (e.target !== row) return;
      const multi = selP.has(row.dataset.id) && selP.size > 1;
      const ids = multi ? live().filter(p => selP.has(p.id)).map(p => p.id) : [row.dataset.id];
      e.dataTransfer.setData('text/masechet-para', ids.join(','));
      e.dataTransfer.effectAllowed = 'copy';
      const g = document.createElement('div'); g.className = 'dragghost'; g.textContent = multi ? `${ids.length} פסקאות` : 'פסקה ' + (numbers()[row.dataset.id] || '');
      if (multi) ids.forEach(id => $(`.para[data-id="${id}"]`)?.classList.add('dragsrc'));
      document.body.append(g); e.dataTransfer.setDragImage(g, 10, 10); setTimeout(() => g.remove(), 0);
      document.body.classList.add('dragpara'); row.classList.add('dragsrc');
    });
    row.addEventListener('dragend', () => { document.body.classList.remove('dragpara'); $$('.dragsrc').forEach(x => x.classList.remove('dragsrc')); $$('.tn.drop').forEach(x => x.classList.remove('drop')); });
  });
  const keep = activePid && $(`.para[data-id="${activePid}"]:not(.h)`);
  setActive(keep ? activePid : (live().find(p => p.t === 'p' && !p.a.length) || live().find(p => p.t === 'p'))?.id, true);
  clBar(); decorateCards();
}

function startEdit(el, x, y) {
  const row = el.closest('.para'); if (row) row.draggable = false;
  el.contentEditable = 'true'; el.focus();
  const r = x != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  const s = getSelection(); s.removeAllRanges();
  if (r && el.contains(r.startContainer)) s.addRange(r); else { const q = document.createRange(); q.selectNodeContents(el); q.collapse(false); s.addRange(q); }
}
/* --- active paragraph: typing goes straight to its topic field --- */
let activePid = null, scrollLockUntil = 0;
const FINE = matchMedia('(pointer:fine)').matches;
function setActive(pid, focus) {
  if (!pid) return;
  activePid = pid;
  $$('.para.act').forEach(x => x.classList.remove('act'));
  const row = $(`.para[data-id="${pid}"]`); if (!row) return;
  row.classList.add('act');
  const ae = document.activeElement;
  if (focus && FINE && !(ae && ae.classList?.contains('txt')) && !$('.dlgwrap')) {
    const t = row.querySelector('.tin'); if (t && ae !== t) t.focus({ preventScroll: true });
  }
}
function activeFromScroll() {
  if (view.mode !== 'read' || Date.now() < scrollLockUntil || TAB() || NARROW()) return;
  const ae = document.activeElement;
  if (ae?.classList?.contains('tin') && ae.value.trim()) return;     // לא לקטוע הקלדה
  if (ae?.classList?.contains('txt')) return;                        // לא לקטוע עריכת טקסט
  const m = $('#main').getBoundingClientRect(), y = m.top + m.height * 0.3;
  let best = null;
  for (const r of $$('.para:not(.h)')) { const b = r.getBoundingClientRect(); if (b.bottom > y) { best = r; break; } }
  if (best && best.dataset.id !== activePid) setActive(best.dataset.id, true);
}
let scrollT;
document.addEventListener('scroll', e => { if (e.target.id === 'main') { clearTimeout(scrollT); scrollT = setTimeout(activeFromScroll, 140); } }, true);
document.addEventListener('keydown', e => {
  if (!P || view.mode !== 'read' || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
  const t = $(`.para[data-id="${activePid}"] .tin`); if (t) t.focus({ preventScroll: true });
}, true);


function prevTopics(pid) {
  const L = live().filter(p => p.t === 'p'); const k = L.findIndex(p => p.id === pid);
  for (let i = k - 1; i >= 0; i--) if (L[i].a.length) return L[i].a.filter(t => topic(t));
  return P.recent.slice(0, 1).filter(t => topic(t));
}
function copyPrev(pid) {
  const ts = prevTopics(pid).filter(t => !para(pid).a.includes(t));
  ts.forEach(t => assign(pid, t)); if (ts.length) save();
  return ts;
}
/* --- typing topics directly in the margin --- */
function refreshMargin(pid, focus) {
  const row = $(`.para[data-id="${pid}"]`); if (!row) return;
  const p = para(pid);
  const tmp = document.createElement('div'); tmp.innerHTML = marginRead(p, numbers()[pid]);
  row.querySelector('.mg').replaceWith(tmp.firstElementChild);
  row.classList.toggle('un', p.t === 'p' && !p.a.length);
  bindMargin(row); renderSide();
  if (focus) row.querySelector('.tin')?.focus();
}
function bindMargin(row) {
  const mg = row.querySelector('.mg'); if (!mg) return;
  const pid = row.dataset.id;
  mg.querySelectorAll('[data-un]').forEach(b => b.onclick = () => {
    const tid = b.dataset.un, snap = clone(P);
    unassign(pid, tid); save(); refreshMargin(pid);
    toast(`השיוך ל"${tname(tid) || snap.topics.find(t => t.id === tid)?.name}" בוטל`, () => { P = snap; save(); render(); });
  });
  mg.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go('topic', b.dataset.go));
  mg.querySelectorAll('[data-pm]').forEach(b => b.onclick = () => paraMenu(b, b.dataset.pm));
  const inp = mg.querySelector('.tin'); if (!inp) return;
  mg.addEventListener('mousedown', e => { if (e.target === mg || e.target.closest('.num span')) { e.preventDefault(); inp.focus(); } });
  let act = 0, items = [], wantRecent = false;
  const close = () => { const pop = $('#pop'); if (pop.dataset.owner === pid) closePop(); };
  const show = () => {
    const p = para(pid), q = inp.value.trim();
    const pool = treeOrder().filter(t => !p.a.includes(t.id));
    if (!q && !wantRecent) { items = []; close(); return; }
    if (!q) items = P.recent.map(topic).filter(t => t && !p.a.includes(t.id)).slice(0, 6).map(t => ({ t }));
    else {
      items = pool.filter(t => t.name.includes(q)).sort((x, y) => (y.name.startsWith(q) - x.name.startsWith(q))).slice(0, 8).map(t => ({ t }));
      if (!P.topics.some(t => t.name === q)) items.push({ create: q });
    }
    act = Math.min(act, Math.max(0, items.length - 1));
    if (!items.length) { close(); return; }
    const pop = $('#pop');
    pop.innerHTML = `<div class="picker sugg"><div class="lst">${!q ? '<div class="lbl">אחרונים</div>' : ''}${items.map((it, i) => it.create
      ? `<div class="it new ${i === act ? 'act' : ''}" data-i="${i}"><span class="ck">${ic('plus')}</span><span>נושא חדש: ${esc(it.create)}</span></div>`
      : `<div class="it ${it.t.parent ? 'child' : ''} ${i === act ? 'act' : ''}" data-i="${i}"><span>${esc(it.t.name)}</span></div>`).join('')}</div></div>`;
    pop.className = 'on'; pop.dataset.owner = pid;
    const r = inp.getBoundingClientRect(), w = pop.firstElementChild.offsetWidth, h = pop.firstElementChild.offsetHeight;
    let left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    let top = r.bottom + 4; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
    pop.style.cssText = `left:${left}px;top:${top}px`;
    pop.querySelectorAll('.it').forEach(el => el.addEventListener('pointerdown', ev => { ev.preventDefault(); choose(+el.dataset.i); }));
  };
  const choose = i => {
    const it = items[i]; if (!it) return;
    let tid;
    if (it.create) { const t = { id: uid(), name: it.create, idea: '', parent: null }; P.topics.push(t); tid = t.id; }
    else tid = it.t.id;
    const n0 = P.paras.length;
    const targets = selP.has(pid) && (selP.size > 1 || cut) ? materialize() : [pid];
    targets.forEach(x => assign(x, tid)); save(); act = 0; close();
    if (P.paras.length !== n0) { clearSel(); render(); }
    else { targets.filter(x => x !== pid).forEach(x => refreshMargin(x)); refreshMargin(pid, true); }
    if (targets.length > 1) toast(`${targets.length} פסקאות שויכו ל"${tname(tid)}"`);
    if (selP.size) clearSel();
  };
  inp.addEventListener('focus', () => {
    act = 0; wantRecent = false; if (activePid !== pid) setActive(pid, false);
    const ts = prevTopics(pid).filter(t => !para(pid).a.includes(t));
    inp.placeholder = ts.length ? `Enter = ${ts.map(tname).join(', ')}` : (para(pid).a.length ? '+ נושא' : 'נושא…');
    show();
  });
  inp.addEventListener('blur', () => { inp.placeholder = para(pid)?.a.length ? '+ נושא' : 'נושא…'; });
  inp.addEventListener('input', () => { act = 0; wantRecent = false; show(); });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.dataset?.tin !== pid) close(); }, 120));
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!items.length) { wantRecent = true; act = 0; } else act = Math.min(act + 1, items.length - 1); show(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(act - 1, 0); show(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (inp.value.trim() || items.length) choose(act);
      else {
        const ts = prevTopics(pid), n0 = P.paras.length, targets = selP.has(pid) && (selP.size > 1 || cut) ? materialize() : [pid];
        let n = 0; targets.forEach(x => ts.forEach(t => { if (!para(x).a.includes(t)) { assign(x, t); n++; } }));
        if (n || P.paras.length !== n0) { save(); close(); if (P.paras.length !== n0) { clearSel(); render(); } else { targets.filter(x => x !== pid).forEach(x => refreshMargin(x)); refreshMargin(pid, true); if (targets.length > 1) clearSel(); } }
      }
    }
    else if (e.key === 'Backspace' && !inp.value) {
      const p = para(pid); if (!p.a.length) return;
      e.preventDefault(); const tid = p.a[p.a.length - 1], snap = clone(P), nm = tname(tid);
      unassign(pid, tid); save(); refreshMargin(pid, true);
      toast(`השיוך ל"${nm}" בוטל`, () => { P = snap; save(); render(); });
    }
    else if (e.key === 'Tab') {
      e.preventDefault(); close();
      const rows = $$('.para:not(.h)'); const k = rows.findIndex(x => x.dataset.id === pid);
      const nx = rows[k + (e.shiftKey ? -1 : 1)];
      if (nx) { scrollLockUntil = Date.now() + 900; nx.querySelector('.tin').focus({ preventScroll: true }); nx.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
    else if (e.key === 'Escape') { close(); placeCaret(row.querySelector('.txt'), true); }
  });
}

function bindParas(root, structural) {
  $$('.txt', root).forEach(el => {
    const pid = el.closest('[data-id]').dataset.id;
    el.addEventListener('input', () => { const p = para(pid); p.html = clean(el.innerHTML); save(); sideSoon(); });
    el.addEventListener('focus', () => { el._orig = para(pid)?.html; if (structural && activePid !== pid) setActive(pid, false); });
    el.addEventListener('blur', () => setTimeout(() => {                 // מחקת את כל הטקסט = מחקת את הפסקה
      const p = para(pid); if (!p || p.del || plain(p.html).trim() || document.activeElement === el) return;
      const orig = el._orig && plain(el._orig).trim() ? el._orig : null;
      p.del = true; if (orig) p.html = orig; save(); render();
      toast('הפסקה נמחקה', () => { p.del = false; save(); render(); });
    }));
    el.addEventListener('paste', e => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); document.execCommand('insertText', false, t.replace(/\r?\n+/g, ' ')); });
    el.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) return;
      if (e.key === 'Escape' && structural) { el.blur(); setActive(pid, true); }
      else if (e.key === 'Tab' && !e.shiftKey && structural) { const t = el.closest('.para')?.querySelector('.tin'); if (t) { e.preventDefault(); t.focus(); } }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (structural) splitPara(pid, el); }
      else if (e.key === 'Backspace' && structural && caretAtStart(el)) { if (mergeUp(pid)) e.preventDefault(); }
    });
  });
  $$('[data-add]', root).forEach(b => b.onclick = () => picker(b, b.dataset.add));
  $$('[data-un]', root).forEach(b => b.onclick = () => { const t = tname(b.dataset.un); withUndo(`השיוך ל"${t}" בוטל`, () => unassign(b.dataset.pid, b.dataset.un)); });
  $$('[data-go]', root).forEach(b => b.onclick = () => go('topic', b.dataset.go));
  $$('[data-pm]', root).forEach(b => b.onclick = () => paraMenu(b, b.dataset.pm));
  $$('[data-ctx]', root).forEach(b => b.onclick = () => go('read', null, b.dataset.ctx));
  $$('[data-also]', root).forEach(b => b.onclick = () => {
    const p = para(b.dataset.also), cur = b.dataset.cur;
    const pop = openPop(b, `<div class="menu"><div class="lbl" style="font-size:12px;color:var(--mute);padding:6px 10px">מופיע גם ב:</div>${p.a.filter(a => a !== cur).map(a => `<button data-to="${a}">${esc(tname(a))}</button>`).join('')}</div>`);
    pop.onclick = e => { const to = e.target.closest('button')?.dataset.to; closePop(); if (to) go('topic', to); };
  });
}


function offsetIn(el, node, off) { const r = document.createRange(); r.selectNodeContents(el); try { r.setEnd(node, off); } catch { return 0; } return r.toString().length; }
function pointAt(el, off) {                                      // DOM position for a character offset
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, acc = 0;
  while ((n = w.nextNode())) { if (acc + n.nodeValue.length >= off) return { node: n, off: off - acc }; acc += n.nodeValue.length; }
  return { node: el, off: el.childNodes.length };
}
function splitAtOffset(pid, off) {                               // second part becomes a new paragraph with the same topics; returns its id
  const p = para(pid); if (!p) return null;
  const el = document.createElement('div'); el.innerHTML = p.html;
  const total = el.textContent.length; if (off <= 0 || off >= total) return null;
  const pt = pointAt(el, off);
  const r1 = document.createRange(); r1.selectNodeContents(el); r1.setEnd(pt.node, pt.off);
  const r2 = document.createRange(); r2.selectNodeContents(el); r2.setStart(pt.node, pt.off);
  const d1 = document.createElement('div'), d2 = document.createElement('div');
  d1.append(r1.cloneContents()); d2.append(r2.cloneContents());
  const h1 = clean(d1.innerHTML).trim(), h2 = clean(d2.innerHTML).replace(/^(\s|<br>)+/, '');
  if (!plain(h1).trim() || !plain(h2).trim()) return null;
  p.html = h1;
  const np = { id: uid(), t: 'p', lvl: 0, html: h2, del: false, a: [...p.a], o: p.o };
  if (p.ck != null) np.ck = p.ck; if (p.q) np.q = true;
  cardsOnSplit(pid, np.id, off + (d2.textContent.length - plain(h2).replace(/\n/g, '').length));
  P.paras.splice(P.paras.indexOf(p) + 1, 0, np);
  for (const tid of p.a) { const o = P.order[tid]; if (o) { const i = o.indexOf(pid); if (i >= 0) o.splice(i + 1, 0, np.id); } }
  return np.id;
}

function caretAtStart(el) {
  const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
  const r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(s.anchorNode, s.anchorOffset);
  return r.toString().length === 0 && !r.cloneContents().querySelector?.('br');
}
function placeCaret(el, atEnd) {
  el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(!atEnd);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function splitPara(pid, el) {
  const s = getSelection(); if (!s.rangeCount) return;
  const r = s.getRangeAt(0); r.deleteContents();
  const tail = document.createRange(); tail.selectNodeContents(el); tail.setStart(r.endContainer, r.endOffset);
  const box = document.createElement('div'); box.append(tail.extractContents());
  const p = para(pid);
  const a = clean(el.innerHTML).trim(), b = clean(box.innerHTML).replace(/^(\s|<br>)+/, '');
  if (!plain(b).trim()) { el.innerHTML = p.html; return; }
  const snap = clone(P);
  p.html = a || '';
  const np = { id: uid(), t: p.t === 'h' ? 'p' : 'p', lvl: 0, html: b, del: false, a: [...p.a], o: p.o };
  P.paras.splice(P.paras.indexOf(p) + 1, 0, np);
  for (const tid of p.a) { const o = P.order[tid]; if (o) { const i = o.indexOf(pid); if (i >= 0) o.splice(i + 1, 0, np.id); } }
  if (!plain(p.html).trim()) { P.paras.splice(P.paras.indexOf(p), 1); }
  save(); render();
  const ne = $(`.para[data-id="${np.id}"] .txt`); if (ne) { ne.contentEditable = 'true'; placeCaret(ne, false); }
  toast('הפסקה פוצלה', () => { P = snap; save(); render(); });
}
function mergeUp(pid) {
  const L = live(); const i = L.findIndex(p => p.id === pid); if (i <= 0) return false;
  const prev = L[i - 1], cur = L[i];
  if (prev.t !== cur.t) return false;
  const snap = clone(P);
  const mark = '<span id="cm"></span>';
  { const t = document.createElement('div'); t.innerHTML = prev.html; cardsOnMerge(cur.id, prev.id, t.textContent.length + (plain(prev.html).endsWith(' ') || !plain(prev.html) ? 0 : 1)); }
  const joined = prev.html + (plain(prev.html).endsWith(' ') || !plain(prev.html) ? '' : ' ') + mark + cur.html;
  prev.html = clean(joined.replace(mark, '⁣'));
  for (const a of cur.a) if (!prev.a.includes(a)) {
    prev.a.push(a); const o = P.order[a]; if (o) { const k = o.indexOf(cur.id); if (k >= 0) o[k] = prev.id; }
  }
  for (const k in P.order) P.order[k] = P.order[k].filter((x, j, arr) => x !== cur.id && arr.indexOf(x) === j);
  P.paras.splice(P.paras.indexOf(cur), 1);
  render();
  const el = $(`.para[data-id="${prev.id}"] .txt`);
  if (el) {
    el.contentEditable = 'true';
    // place caret at junction marker (U+2063), then remove it
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const k = n.nodeValue.indexOf('⁣'); if (k >= 0) { n.nodeValue = n.nodeValue.replace('⁣', ''); el.focus(); const r = document.createRange(); r.setStart(n, k); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); break; } }
  }
  prev.html = prev.html.replace(/⁣/g, '');
  save();
  toast('הפסקאות אוחדו', () => { P = snap; save(); render(); });
  return true;
}

function paraMenu(btn, pid) {
  const p = para(pid);
  const orig = p.o != null && P.original[p.o] ? P.original[p.o].html : null;
  const changed = orig != null && orig !== p.html;
  const pop = openPop(btn, `<div class="menu">
    ${view.mode === 'read' ? '<button data-a="ed">עריכת הטקסט</button>' : ''}
    ${p.t === 'p' ? '<button data-a="h">הפיכה לכותרת</button>' : '<button data-a="p">הפיכה לפסקה</button>'}
    ${changed ? '<button data-a="orig">הצגת הנוסח המקורי</button>' : ''}
    ${p.ck != null && P.cl ? '<button data-a="raw">בתמלול הגולמי</button>' : ''}
    <button data-a="del" class="dz">מחיקת ${p.t === 'h' ? 'הכותרת' : 'הפסקה'}</button></div>`);
  pop.onclick = e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'orig') {
      pop.innerHTML = `<div class="menu"><div class="orig">${orig}</div><button data-a="restore">שחזור הנוסח המקורי</button></div>`;
      pop.onclick = ev => { if (ev.target.closest('[data-a="restore"]')) { closePop(); withUndo('הנוסח המקורי שוחזר', () => { p.html = orig; }); } };
      return;
    }
    closePop();
    if (a === 'raw') rawView(pid);
    if (a === 'ed') { const t = $(`.para[data-id="${pid}"] .txt`); if (t) startEdit(t); }
    if (a === 'h') withUndo('הפסקה הפכה לכותרת', () => { p.t = 'h'; p.lvl = 2; });
    if (a === 'p') withUndo('הכותרת הפכה לפסקה', () => { p.t = 'p'; p.lvl = 0; });
    if (a === 'del') withUndo('נמחק – אפשר לשחזר מ"פסקאות שנמחקו"', () => { p.del = true; });
  };
}


/* ---------- mobile: bottom topic bar with voice ---------- */
const NARROW = () => innerWidth <= 640;
const TAB = () => !NARROW() && matchMedia('(pointer:coarse)').matches;
function deviceClass() { document.body.classList.toggle('tab', TAB()); }
let barPid = null, barQ = '';
function openBar(pid) {
  barPid = pid; barQ = '';
  $$('.para.act').forEach(x => x.classList.remove('act'));
  const row = $(`.para[data-id="${pid}"]`); row?.classList.add('act');
  drawBar();
  requestAnimationFrame(() => {
    const bar = $('#mbar'), main = $('#main'); if (!row || !bar) return;
    const r = row.getBoundingClientRect(), barTop = bar.getBoundingClientRect().top;
    if (r.bottom > barTop - 8 || r.top < main.getBoundingClientRect().top) main.scrollBy({ top: r.top - main.getBoundingClientRect().top - 12, behavior: 'smooth' });
  });
}
function closeBar() { barPid = null; $('#mbar')?.remove(); $$('.para.act').forEach(x => x.classList.remove('act')); $('#main')?.classList.remove('withbar'); }
function barStep(d) {
  const rows = $$('.para:not(.h)'); const k = rows.findIndex(x => x.dataset.id === barPid);
  const nx = rows[k + d]; if (nx) openBar(nx.dataset.id);
}
function drawBar() {
  const p = para(barPid); if (!p) return closeBar();
  let bar = $('#mbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'mbar'; $('.proj').append(bar); }
  $('#main').classList.add('withbar');
  const n = numbers()[p.id];
  const q = barQ.trim();
  const all = treeOrder();
  let opts;
  if (q) {
    opts = all.filter(t => t.name.includes(q) && !p.a.includes(t.id)).map(t => ({ t }));
    if (!P.topics.some(t => t.name === q)) opts.push({ create: q });
  } else {
    const rec = P.recent.map(topic).filter(Boolean);
    opts = [...rec, ...all.filter(t => !rec.includes(t))].filter(t => !p.a.includes(t.id)).map(t => ({ t }));
  }
  const hasSR = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  bar.innerHTML = `
    <div class="mb-top">
      <button class="ib" id="mbPrev" aria-label="הפסקה הקודמת">${ic('back')}</button>
      <span class="mb-n">פסקה ${n}</span>
      <button class="ib" id="mbNext" aria-label="הפסקה הבאה" style="transform:scaleX(-1)">${ic('back')}</button>
      <span style="flex:1"></span>
      <button class="ib" id="mbMore" data-pop aria-label="אפשרויות פסקה">${ic('more')}</button>
      <button class="ib" id="mbClose" aria-label="סגירה">${ic('x')}</button>
    </div>
    <div class="mb-chips">${p.a.length ? p.a.map(a => `<span class="mchip on"><span data-go="${a}">${esc(tname(a))}</span><button data-un="${a}" aria-label="ביטול שיוך">${ic('x')}</button></span>`).join('') : '<span class="mb-empty">עדיין בלי נושא</span>'}</div>
    <div class="mb-in">
      <button class="mic" id="mbMic" aria-label="הקלטת נושא בקול">${MIC}</button>
      <input id="mbInput" placeholder="${hasSR ? 'אמור או הקלד נושא' : 'הקלד נושא'}" value="${esc(barQ)}" autocomplete="off" enterkeyhint="done">
    </div>
    <div class="mb-opts">${!q && prevTopics(p.id).some(t => !p.a.includes(t)) ? `<button class="mchip same" id="mbSame">כמו הקודמת: ${esc(prevTopics(p.id).filter(t => !p.a.includes(t)).map(tname).join(', '))}</button>` : ''}${opts.map((o, i) => o.create
      ? `<button class="mchip new" data-i="${i}">+ נושא חדש: ${esc(o.create)}</button>`
      : `<button class="mchip" data-i="${i}">${esc(o.t.name)}</button>`).join('') || '<span class="mb-empty">אין עוד נושאים</span>'}</div>`;
  const inp = $('#mbInput', bar);
  const pick = i => { const o = opts[i]; if (!o) return; let tid; if (o.create) { const t = { id: uid(), name: o.create, idea: '', parent: null }; P.topics.push(t); tid = t.id; } else tid = o.t.id; assign(barPid, tid); barQ = ''; save(); refreshRow(barPid); renderSide(); drawBar(); };
  $$('.mb-opts [data-i]', bar).forEach(b => b.onclick = () => pick(+b.dataset.i));
  $$('[data-un]', bar).forEach(b => b.onclick = () => { const tid = b.dataset.un, nm = tname(tid), snap = clone(P); unassign(barPid, tid); save(); refreshRow(barPid); renderSide(); drawBar(); toast(`השיוך ל"${nm}" בוטל`, () => { P = snap; save(); render(); }); });
  $$('[data-go]', bar).forEach(b => b.onclick = () => { closeBar(); go('topic', b.dataset.go); });
  inp.oninput = () => { barQ = inp.value; const pos = inp.selectionStart; drawBar(); const ni = $('#mbInput'); ni.focus(); ni.setSelectionRange(pos, pos); };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (barQ.trim()) { pick(0); setTimeout(() => $('#mbInput')?.focus(), 0); } } };
  if ($('#mbSame', bar)) $('#mbSame', bar).onclick = () => { copyPrev(barPid); refreshRow(barPid); renderSide(); drawBar(); };
  $('#mbPrev', bar).onclick = () => barStep(-1);
  $('#mbNext', bar).onclick = () => barStep(1);
  $('#mbClose', bar).onclick = closeBar;
  $('#mbMore', bar).onclick = () => paraMenu($('#mbMore'), barPid);
  $('#mbMic', bar).onclick = () => listen(inp);
}
function refreshRow(pid) {
  const row = $(`.para[data-id="${pid}"]`), p = para(pid); if (!row || !p) return;
  row.classList.toggle('un', p.t === 'p' && !p.a.length);
  const t = row.querySelector('.mtags'); if (t) t.textContent = p.a.map(tname).join(' · ');
}
const MIC = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
let rec = null;
function norm(s) { return s.replace(/[.,!?;:"'״׳\-–]/g, '').replace(/\s+/g, ' ').trim(); }
function lev(a, b) { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
function bestTopic(phrase) {
  const ph = norm(phrase); let best = null, score = 0;
  for (const t of P.topics) {
    const nm = norm(t.name); if (!nm) continue;
    const s = nm === ph ? 1 : 1 - lev(nm, ph) / Math.max(nm.length, ph.length);
    if (s > score) { score = s; best = t; }
  }
  return score >= 0.8 ? best : null;
}
function listen(inp) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { inp.focus(); toast('אפשר להשתמש במיקרופון של המקלדת'); return; }
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'he-IL'; rec.interimResults = true; rec.maxAlternatives = 1;
  const mic = $('#mbMic'); mic?.classList.add('rec');
  let final = '';
  rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; final = t; const i = $('#mbInput'); if (i) i.value = t; };
  rec.onerror = e => { if (e.error === 'not-allowed') toast('צריך לאשר גישה למיקרופון'); else if (e.error !== 'no-speech' && e.error !== 'aborted') toast('הזיהוי הקולי נכשל'); };
  rec.onend = () => {
    rec = null; $('#mbMic')?.classList.remove('rec');
    const ph = norm(final); if (!ph || !barPid) return;
    const t = bestTopic(ph);
    if (t) { if (!para(barPid).a.includes(t.id)) { assign(barPid, t.id); save(); refreshRow(barPid); renderSide(); } barQ = ''; drawBar(); toast(`שויך ל"${t.name}"`); }
    else { barQ = ph; drawBar(); }      // נושא חדש – מוצג כהצעה לאישור בנגיעה
  };
  try { rec.start(); } catch { rec = null; mic?.classList.remove('rec'); }
}
let lastLayout = '';
addEventListener('resize', () => { const l = NARROW() ? 'n' : TAB() ? 't' : 'd'; deviceClass(); if (l !== lastLayout) { lastLayout = l; if (P && view.mode === 'read') render(); } });


/* ---------- tablet (iPad): quiet marginalia + voice pill ---------- */
let pill = { pid: null, mode: 'idle', text: '', choices: [] };
function tabLabels(p, active) {
  if (!p.a.length) return active ? '' : '<span class="tdot" aria-label="ללא נושא"></span>';
  return p.a.map(a => `<span class="tl"><span data-go="${a}">${esc(tname(a))}</span>${active ? `<button class="tlx" data-un="${a}" aria-label="ביטול שיוך">${ic('x')}</button>` : ''}</span>`).join('');
}
function pillTargets() { return selP.size > 1 && selP.has(pill.pid) ? live().filter(p => selP.has(p.id)).map(p => p.id) : [pill.pid]; }
function openPill(pid) {
  if (pill.pid && pill.pid !== pid) { const old = pill.pid; pill = { pid: null }; drawTabRow(old); }
  if (rec) { try { rec.abort(); } catch {} rec = null; }
  if (!selP.has(pid) && selP.size) clearSel();
  pill = { pid, mode: 'idle', text: '', choices: [] };
  activePid = pid;
  drawTabRow(pid);
}
function closePill() { const old = pill.pid; pill = { pid: null, mode: 'idle' }; if (rec) { try { rec.abort(); } catch {} rec = null; } if (old) drawTabRow(old); clearSel(); }
function drawTabRow(pid) {
  const row = $(`.para[data-id="${pid}"]`), p = para(pid); if (!row || !p) return;
  const active = pill.pid === pid;
  row.classList.toggle('act', active); row.classList.toggle('un', p.t === 'p' && !p.a.length);
  const m = row.querySelector('.tmg'); if (!m) return;
  if (!active) { m.innerHTML = tabLabels(p, false); bindTabLabels(m); return; }
  const prev = prevTopics(pid).filter(t => !p.a.includes(t));
  const n = pillTargets().length;
  let body = '';
  if (pill.mode === 'listen') body = `<div class="pbubble">${esc(pill.text) || 'מקשיב…'}</div>`;
  else if (pill.mode === 'choose') body = `<div class="pchoices">${pill.choices.map((c, i) => `<button class="pc ${c.create ? 'new' : ''}" data-c="${i}">${c.create ? '+ ' + esc(c.create) : esc(tname(c.id))}</button>`).join('')}<button class="pc ghost" data-c="x">ביטול</button></div>`;
  else if (pill.mode === 'type') body = `<input class="pin" placeholder="שם נושא" value="${esc(pill.text)}" autocomplete="off" enterkeyhint="done"><div class="pchoices" id="psug"></div>`;
  m.innerHTML = `<div class="pill">
      ${n > 1 ? `<div class="pn">${n} פסקאות מסומנות</div>` : ''}
      <div class="pbtns">
        <button class="pmic ${pill.mode === 'listen' ? 'rec' : ''}" data-act="mic" aria-label="אמירת נושא">${MIC}</button>
        <button class="pkey" data-act="type" aria-label="הקלדת נושא">${KBD}</button>
        <button class="pkey" data-act="more" data-pop aria-label="אפשרויות פסקה">${ic('more')}</button>
      </div>
      ${body}
      ${pill.mode === 'idle' && prev.length ? `<button class="psame" data-act="same">כמו הקודמת: ${esc(prev.map(tname).join(', '))}</button>` : ''}
    </div>${tabLabels(p, true)}`;
  bindTabLabels(m);
  m.querySelector('[data-act="mic"]').onclick = e => { e.stopPropagation(); pill.mode === 'listen' ? rec?.stop() : tabListen(); };
  m.querySelector('[data-act="type"]').onclick = e => { e.stopPropagation(); pill.mode = 'type'; pill.text = ''; drawTabRow(pid); m.querySelector('.pin')?.focus(); };
  m.querySelector('[data-act="more"]').onclick = e => { e.stopPropagation(); paraMenu(e.currentTarget, pid); };
  const same = m.querySelector('[data-act="same"]'); if (same) same.onclick = e => { e.stopPropagation(); pillAssign(prev); };
  $$('[data-c]', m).forEach(b => b.onclick = e => {
    e.stopPropagation(); const c = b.dataset.c;
    if (c === 'x') { pill.mode = 'idle'; drawTabRow(pid); return; }
    const ch = pill.choices[+c]; pillAssign([ch.create ? newTopic(ch.create) : ch.id]);
  });
  const inp = m.querySelector('.pin');
  if (inp) {
    const sug = () => {
      const q = norm(inp.value); pill.text = inp.value;
      const pool = treeOrder().filter(t => !p.a.includes(t.id));
      const list = q ? pool.filter(t => norm(t.name).includes(q)).slice(0, 5).map(t => ({ id: t.id })) : P.recent.map(topic).filter(t => t && !p.a.includes(t.id)).slice(0, 5).map(t => ({ id: t.id }));
      if (q && !P.topics.some(t => norm(t.name) === q)) list.push({ create: inp.value.trim() });
      pill.choices = list;
      $('#psug').innerHTML = list.map((c, i) => `<button class="pc ${c.create ? 'new' : ''}" data-s="${i}">${c.create ? '+ ' + esc(c.create) : esc(tname(c.id))}</button>`).join('');
      $$('#psug [data-s]').forEach(b => b.addEventListener('pointerdown', ev => { ev.preventDefault(); const ch = list[+b.dataset.s]; pillAssign([ch.create ? newTopic(ch.create) : ch.id]); }));
    };
    inp.oninput = sug; inp.onclick = e => e.stopPropagation();
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const ch = pill.choices[0]; if (ch) pillAssign([ch.create ? newTopic(ch.create) : ch.id]); } if (e.key === 'Escape') { pill.mode = 'idle'; drawTabRow(pid); } };
    sug();
  }
}
function bindTabLabels(m) {
  $$('[data-go]', m).forEach(b => b.onclick = e => { e.stopPropagation(); if (pill.pid) closePill(); go('topic', b.dataset.go); });
  $$('[data-un]', m).forEach(b => b.onclick = e => {
    e.stopPropagation(); const pid = b.closest('.para').dataset.id, tid = b.dataset.un, nm = tname(tid), snap = clone(P);
    unassign(pid, tid); save(); drawTabRow(pid); renderSide();
    toast(`השיוך ל"${nm}" בוטל`, () => { P = snap; save(); render(); });
  });
}
function newTopic(name) { const t = { id: uid(), name: name.trim(), idea: '', parent: null }; P.topics.push(t); return t.id; }
function pillAssign(tids) {
  const targets = pillTargets(), snap = clone(P); let n = 0;
  targets.forEach(x => tids.forEach(t => { if (!para(x).a.includes(t)) { assign(x, t); n++; } }));
  if (document.activeElement?.classList.contains('pin')) document.activeElement.blur();
  pill.mode = 'idle'; pill.text = '';
  if (n) save();
  const many = targets.length > 1;
  if (many) { clearSel(); targets.forEach(drawTabRow); } else drawTabRow(pill.pid);
  renderSide();
  if (n) toast(many ? `${targets.length} פסקאות שויכו ל"${tids.map(tname).join(', ')}"` : `שויך ל"${tids.map(tname).join(', ')}"`, () => { P = snap; save(); render(); });
}
const SAME_RE = /^(אותו נושא|אותו דבר|כמו הקודמת|כמו קודם|אותו הדבר|כנ"ל|כנל)$/;
function topChoices(ph) {
  const scored = P.topics.map(t => { const nm = norm(t.name); return { id: t.id, s: nm === ph ? 1 : Math.max(1 - lev(nm, ph) / Math.max(nm.length, ph.length), nm.includes(ph) || ph.includes(nm) ? 0.7 : 0) }; }).sort((x, y) => y.s - x.s);
  return scored.filter(x => x.s >= 0.5).slice(0, 3);
}
function tabListen() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const pid = pill.pid;
  const fallback = msg => { pill.mode = 'type'; pill.text = ''; drawTabRow(pid); $(`.para[data-id="${pid}"] .pin`)?.focus(); if (msg) toast(msg); };
  if (!SR) return fallback('הזיהוי הקולי לא זמין כאן – אפשר להכתיב במיקרופון של המקלדת');
  rec = new SR(); rec.lang = 'he-IL'; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
  pill.mode = 'listen'; pill.text = ''; drawTabRow(pid);
  let final = '', failed = false;
  rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; final = t; pill.text = t; const b = $(`.para[data-id="${pid}"] .pbubble`); if (b) b.textContent = t; };
  rec.onerror = e => { failed = true; if (e.error === 'no-speech' || e.error === 'aborted') return; fallback(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'אין גישה לזיהוי קולי – אפשר להכתיב במיקרופון של המקלדת' : 'הזיהוי הקולי נכשל – אפשר להכתיב במקלדת'); };
  rec.onend = () => {
    rec = null; if (pill.pid !== pid) return;
    const ph = norm(final);
    if (!ph) { if (pill.mode === 'listen') { pill.mode = 'idle'; drawTabRow(pid); } return; }
    if (SAME_RE.test(ph)) { const pv = prevTopics(pid); if (pv.length) return pillAssign(pv); }
    const t = bestTopic(ph); if (t) return pillAssign([t.id]);
    pill.choices = [{ create: ph }, ...topChoices(ph).map(c => ({ id: c.id }))];
    pill.mode = 'choose'; drawTabRow(pid);
  };
  try { rec.start(); } catch { rec = null; fallback('הזיהוי הקולי לא הופעל – אפשר להכתיב במקלדת'); }
}
const KBD = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>';
function bindTablet() {
  const col = $('#col');
  $$('.para', col).forEach(row => {
    if (row.classList.contains('h')) return;
    bindTabLabels(row.querySelector('.tmg'));
    row.addEventListener('click', e => {
      if (e.target.closest('.pill, .tl, input, button')) return;
      if (row.querySelector('.txt').isContentEditable) return;
      if (!getSelection().isCollapsed) return;
      if (pill.pid === row.dataset.id && !selP.size) { closePill(); return; }
      openPill(row.dataset.id);
    });
  });
  if (pill.pid && $(`.para[data-id="${pill.pid}"]`)) drawTabRow(pill.pid); else pill = { pid: null, mode: 'idle' };
  if (!col._tabsel) {
    col._tabsel = 1; let t;
    document.addEventListener('selectionchange', () => {
      if (!TAB() || view.mode !== 'read') return;
      clearTimeout(t); t = setTimeout(() => {
        const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
        if ($('#col .txt[contenteditable=true]')) return;
        const hit = $$('#col .para:not(.h)').filter(r => s.containsNode(r, true));
        if (hit.length < 2) return;                     // פסקה אחת – סימון טקסט רגיל
        selP.clear(); hit.forEach(r => selP.add(r.dataset.id)); applySel();
        s.removeAllRanges();
        const last = hit[hit.length - 1].dataset.id; pill = { pid: null }; openPill(last);
      }, 700);
    });
  }
}

/* ---------- topic view ---------- */
function fragHTML(p, n, group, opts = {}) {
  const others = p.a.filter(a => a !== group);
  return `<div class="frag ${p.q ? 'q' : ''}" data-id="${p.id}" data-topic="${group}">
    <div class="txt" contenteditable="true" dir="rtl">${p.html}</div>
    <div class="mg"><div class="num"><span>${n}</span>
      ${opts.nodrag ? '' : `<span class="ib grip" aria-label="גרירה">${ic('grip')}</span>`}
      <button class="ib" data-ctx="${p.id}" title="בהקשר" aria-label="מעבר למקום בטקסט">${ic('ctx')}</button>
      ${group && !opts.nodrag ? `<button class="ib" data-un="${group}" data-pid="${p.id}" title="ביטול השיוך לנושא הזה" aria-label="ביטול שיוך">${ic('x')}</button>` : ''}</div>
      ${others.length && group ? `<span class="also" data-pop data-also="${p.id}" data-cur="${group}" title="מופיע גם ב: ${esc(others.map(tname).join(', '))}">${ic('link')} ${others.length}</span>` : ''}
      ${opts.add ? `<button class="addc" data-pop data-add="${p.id}">+ שיוך</button>` : ''}
      ${opts.restore ? `<button class="addc" data-restore="${p.id}">שחזור</button>` : ''}
    </div></div>`;
}
function renderTopic(tid) {
  const t = topic(tid), nums = numbers();
  const ks = kids(tid);
  let h = `<h1 class="th" contenteditable="plaintext-only" spellcheck="false">${esc(t.name)}</h1><div class="tstat" id="twc">${topicStat(tid)}</div>
    <div class="idea" contenteditable="plaintext-only" data-ph="הרעיון במשפט אחד…">${esc(t.idea || '')}</div>`;
  const own = fragsOf(tid);
  h += `<div id="dz">`;
  h += own.map(p => fragHTML(p, nums[p.id], tid)).join('');
  if (!own.length && !ks.length) h += `<div class="hint">עדיין לא שויכו פסקאות לנושא הזה. במצב "טקסט", לחיצה על "+ שיוך" ליד פסקה.</div>`;
  for (const k of ks) {
    const fr = fragsOf(k.id);
    h += `<div class="sec" data-topic="${k.id}" data-sec="1"><div class="sn" data-go="${k.id}">${esc(k.name)}</div>
      <div class="sidea" contenteditable="plaintext-only" data-kid="${k.id}" data-ph="הרעיון במשפט אחד…">${esc(k.idea || '')}</div></div>`;
    h += fr.map(p => fragHTML(p, nums[p.id], k.id)).join('');
    if (!fr.length) h += `<div class="ghostsec">אין עדיין חומר. אפשר לגרור לכאן קטע.</div>`;
  }
  h += `</div>`;
  $('#col').innerHTML = h;
  const th = $('.th'), idea = $('.idea');
  th.oninput = () => { t.name = th.textContent.trim() || 'ללא שם'; save(); renderSide(); };
  th.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); idea.focus(); } };
  idea.oninput = () => { t.idea = idea.textContent.trim(); save(); };
  idea.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); idea.blur(); } };
  $$('.sidea').forEach(el => { el.oninput = () => { topic(el.dataset.kid).idea = el.textContent.trim(); save(); }; el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } }; });
  bindParas($('#col'), false);
  sortable($('#dz'), '.frag,.sec', '.grip', (el, tgt, before) => {
    const pid = el.dataset.id, from = el.dataset.topic;
    const to = tgt.dataset.topic;
    withUndo(from === to ? 'הסדר עודכן' : `הועבר ל"${tname(to)}"`, () => {
      if (from !== to) { unassign(pid, from); assign(pid, to); }
      const ord = fragsOf(to).map(p => p.id).filter(x => x !== pid);
      let i;
      if (tgt.dataset.sec) i = 0;
      else { i = ord.indexOf(tgt.dataset.id); if (i < 0) i = ord.length; else if (!before) i++; }
      ord.splice(i, 0, pid); P.order[to] = ord;
    });
  });
}
function renderList(kind) {
  const nums = numbers();
  if (kind === 'un') {
    const L = live().filter(p => p.t === 'p' && !p.a.length);
    $('#col').innerHTML = `<h1 class="th">לא משויך</h1><div class="hint">פסקאות שעדיין לא שויכו לאף נושא.</div>` +
      (L.length ? L.map(p => fragHTML(p, nums[p.id], '', { nodrag: true, add: true })).join('') : '<div class="empty">הכול משויך.</div>');
  } else {
    const L = P.paras.filter(p => p.del);
    $('#col').innerHTML = `<h1 class="th">פסקאות שנמחקו</h1><div class="hint">פסקאות שנמחקו נשמרות כאן עם השיוכים שלהן. שחזור מחזיר אותן למקומן.</div>` +
      (L.length ? L.map(p => fragHTML(p, '–', '', { nodrag: true, restore: true })).join('') : '<div class="empty">אין פסקאות שנמחקו.</div>');
    $$('[data-ctx]').forEach(b => b.remove());
  }
  bindParas($('#col'), false);
  $$('[data-add]').forEach(b => b.onclick = () => picker(b, b.dataset.add));
  $$('[data-restore]').forEach(b => b.onclick = () => withUndo('הפסקה שוחזרה', () => { para(b.dataset.restore).del = false; }));
}

/* ---------- drag engine (mouse + touch) ---------- */
function sortable(container, itemSel, handleSel, onDrop) {
  if (!container) return;
  container.addEventListener('pointerdown', e => {
    const h = e.target.closest(handleSel); if (!h || !container.contains(h)) return;
    const el = h.closest(itemSel); if (!el) return;
    e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('dragging');
    let target = null, before = true, raf = null, lastY = e.clientY;
    const scroller = container.closest('.main, .side') || document.scrollingElement;
    const clear = () => $$('.drop-before,.drop-after', container).forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const find = y => {
      clear(); target = null;
      for (const x of $$(itemSel, container)) {
        if (x === el) continue;
        const r = x.getBoundingClientRect();
        if (y >= r.top - 4 && y <= r.bottom + 4) { target = x; before = y < r.top + r.height / 2; if (x.dataset.sec) before = false; x.classList.add(before ? 'drop-before' : 'drop-after'); break; }
      }
    };
    const tick = () => {
      const r = scroller.getBoundingClientRect ? scroller.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      if (lastY < r.top + 60) scroller.scrollTop -= 12; else if (lastY > r.bottom - 60) scroller.scrollTop += 12;
      find(lastY); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = ev => { lastY = ev.clientY; };
    const up = () => {
      cancelAnimationFrame(raf); h.removeEventListener('pointermove', move);
      el.classList.remove('dragging'); clear();
      if (target) onDrop(el, target, before);
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up, { once: true });
    h.addEventListener('pointercancel', () => { target = null; up(); }, { once: true });
  });
}

/* ---------- Word export ---------- */
const FONT = 'David';
const FNSZ = { size: 20, sizeComplexScript: 20 };
let FN = null;                                                       // הערות שוליים של הייצוא הנוכחי: [טקסט בסוגריים מרובעים]
function runsFromHtml(html, extra = {}) {
  const D = docx; const runs = [];
  const d = document.createElement('div'); d.innerHTML = html;
  const full = d.textContent, notes = FN ? [...full.matchAll(/\[([^\[\]]*)\]/g)].filter(m => m[1].trim()) : [];
  let pos = 0, ni = 0, buf = null;                                   // buf: ריצות שנאספות לתוך הערה פתוחה
  const mk = (text, st, ex = extra) => new D.TextRun({ text, rightToLeft: true, bold: st.b, boldComplexScript: st.b, italics: st.i, italicsComplexScript: st.i, underline: st.u ? {} : undefined, ...ex });
  const emitText = (text, st) => {
    while (text) {
      const m = notes[ni];
      if (buf) {                                                     // בתוך הערה – עד הסוגר
        const end = m.index + m[0].length - 1 - pos;
        if (end >= text.length) { buf.push(mk(text, st, FNSZ)); pos += text.length; return; }
        if (end > 0) buf.push(mk(text.slice(0, end), st, FNSZ));
        const id = FN.n++; FN.notes[id] = { children: [new D.Paragraph({ bidirectional: true, children: buf.length ? buf : [mk(m[1], st, FNSZ)] })] };
        runs.push(new D.FootnoteReferenceRun(id));
        buf = null; ni++; text = text.slice(end + 1); pos += end + 1; continue;
      }
      if (!m) { runs.push(mk(text, st)); pos += text.length; return; }
      const start = m.index - pos;
      if (start >= text.length) { runs.push(mk(text, st)); pos += text.length; return; }
      const before = text.slice(0, start).replace(/\s+$/, '');      // בלי רווח לפני מספר ההערה
      if (before) runs.push(mk(before, st));
      buf = []; text = text.slice(start + 1); pos += start + 1;
    }
  };
  const walk = (n, st) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue) emitText(c.nodeValue, st); }
      else if (c.tagName === 'BR') { if (!buf) runs.push(new D.TextRun({ break: 1, rightToLeft: true })); pos += 0; }
      else walk(c, { b: st.b || c.tagName === 'B', i: st.i || c.tagName === 'I', u: st.u || c.tagName === 'U' });
    }
  };
  walk(d, { b: false, i: false, u: false });
  return runs;
}
function srcStyle(rFont) {                                            // סגנון "מקור" ב־Word לפי ההגדרה במסכת
  const s = (typeof edPref !== 'undefined' && edPref.src) || { size: 90, indent: 1 };
  const f = s.font ? { ascii: s.font, hAnsi: s.font, cs: s.font, eastAsia: s.font } : rFont;
  const sz = Math.round(24 * (s.size || 100) / 100);
  return { id: 'Source', name: 'מקור', basedOn: 'Normal', next: 'Normal', quickFormat: true,
    run: { font: f, size: sz, sizeComplexScript: sz, italics: !!s.italic, italicsComplexScript: !!s.italic },
    paragraph: { bidirectional: true, indent: { start: [0, 567, 1134][s.indent ?? 1] } } };
}
function docShell(children, comments) {
  const D = docx;
  const rFont = { ascii: FONT, hAnsi: FONT, cs: FONT, eastAsia: FONT };
  const hstyle = (id, name, size, before) => ({ id, name, basedOn: 'Normal', next: 'Normal', quickFormat: true,
    run: { font: rFont, size, sizeComplexScript: size, bold: true, boldComplexScript: true, color: '222222' },
    paragraph: { spacing: { before, after: 120 }, bidirectional: true, keepNext: true } });
  return new D.Document({
    creator: 'מסכת', title: P.title,
    comments: { children: comments },
    footnotes: FN ? FN.notes : {},
    styles: {
      default: { document: { run: { font: rFont, size: 24, sizeComplexScript: 24, rightToLeft: true }, paragraph: { bidirectional: true, spacing: { line: 360, after: 160 } } } },
      paragraphStyles: [hstyle('Heading1', 'heading 1', 34, 360), hstyle('Heading2', 'heading 2', 28, 280), hstyle('Heading3', 'heading 3', 25, 200),
        srcStyle(rFont),
        { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: rFont, size: 44, sizeComplexScript: 44, bold: true, boldComplexScript: true }, paragraph: { bidirectional: true, spacing: { after: 300 } } }],
    },
    sections: [{ properties: { page: { margin: { top: 1300, bottom: 1300, left: 1300, right: 1300 } } }, children }],
  });
}
function makeCommenter() {
  const comments = []; let id = 0;
  const para = (runs, note, opts = {}) => {
    const D = docx;
    if (!note) return new D.Paragraph({ bidirectional: true, alignment: D.AlignmentType.BOTH, ...opts, children: runs });
    const cid = id++;
    comments.push({ id: cid, author: 'מסכת', initials: 'מ', date: new Date(), children: [new D.Paragraph({ bidirectional: true, children: [new D.TextRun({ text: note, rightToLeft: true })] })] });
    return new D.Paragraph({ bidirectional: true, alignment: D.AlignmentType.BOTH, ...opts, children: [new D.CommentRangeStart(cid), ...runs, new D.CommentRangeEnd(cid), new D.TextRun({ children: [new D.CommentReference(cid)] })] });
  };
  return { comments, para };
}
async function exportDoc(children, comments, suffix) {
  try {
    FN ||= { n: 1, notes: {} };
    const blob = await docx.Packer.toBlob(docShell(children, comments));
    download(blob, `${P.title} – ${suffix}.docx`);
  } catch (e) { toast('הייצוא נכשל: ' + e.message); }
  FN = null;
}
function exportSkeleton() {
  const D = docx, nums = numbers(), C = makeCommenter(), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  const frag = (p, tid) => {
    const others = p.a.filter(a => a !== tid).map(tname);
    out.push(C.para(runsFromHtml(p.html, p.q ? { highlight: 'yellow' } : {}), `פסקה ${nums[p.id]}` + (others.length ? ` · מופיע גם ב: ${others.join(', ')}` : '') + (cardNotes(p) ? '\n' + cardNotes(p) : ''), p.q ? { indent: { start: 720 } } : {}));
  };
  const idea = t => t.idea && out.push(new D.Paragraph({ bidirectional: true, spacing: { after: 220 }, children: [new D.TextRun({ text: t.idea, rightToLeft: true, italics: true, italicsComplexScript: true, color: '555555' })] }));
  for (const t of tops()) {
    out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, children: [new D.TextRun({ text: t.name, rightToLeft: true })] }));
    idea(t); fragsOf(t.id).forEach(p => frag(p, t.id));
    for (const k of kids(t.id)) {
      out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, bidirectional: true, children: [new D.TextRun({ text: k.name, rightToLeft: true })] }));
      idea(k); fragsOf(k.id).forEach(p => frag(p, k.id));
    }
  }
  const un = live().filter(p => p.t === 'p' && !p.a.length);
  if (un.length) {
    out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, children: [new D.TextRun({ text: 'נספח: חומר שלא שויך', rightToLeft: true })] }));
    un.forEach(p => out.push(C.para(runsFromHtml(p.html), `פסקה ${nums[p.id]}`)));
  }
  exportDoc(out, C.comments, 'שלד');
}
function exportFlow() {
  const D = docx, C = makeCommenter(), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, children: [new D.TextRun({ text: P.title, rightToLeft: true })] }));
  const HL = [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3];
  for (const p of live()) {
    if (p.t === 'h') out.push(new D.Paragraph({ heading: HL[Math.max(0, Math.min(2, (p.lvl || 1) - 1))], bidirectional: true, children: runsFromHtml(p.html) }));
    else out.push(C.para(runsFromHtml(p.html, p.q ? { highlight: 'yellow' } : {}), [p.a.length ? 'נושאים: ' + p.a.map(tname).join(', ') : '', cardNotes(p)].filter(Boolean).join('\n') || null, p.q ? { indent: { start: 720 } } : {}));
  }
  exportDoc(out, C.comments, 'טקסט עם נושאים');
}

/* ---------- boot ---------- */
(async function boot() {
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r));
  if ((typeof CLEAN_V === 'undefined' || CLEAN_V !== BUILD || typeof EDITOR_V === 'undefined' || EDITOR_V !== BUILD) && !sessionStorage.getItem('mHeal' + BUILD)) {   // קובץ ישן מהמטמון – מנקים ומרעננים פעם אחת
    sessionStorage.setItem('mHeal' + BUILD, 1);
    try { for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope.includes('/masechet/')) await r.unregister(); for (const k of await caches.keys()) if (k.startsWith('masechet-')) await caches.delete(k); } catch {}
    try { await Promise.all(['./', 'index.html', 'app.js', 'style.css', 'clean.js', 'editor.js', 'topics.js', 'segs.js', 'terms-seed.js'].map(f => fetch(f, { cache: 'reload' }))); } catch {}   // מרענן גם את מטמון הדפדפן
    location.reload(); return;
  }
  await DB.open(); deviceClass(); lastLayout = NARROW() ? 'n' : TAB() ? 't' : 'd';
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !sessionStorage.getItem('mReloaded')) { sessionStorage.setItem('mReloaded', 1); Promise.resolve(flush()).then(() => location.reload()); } }); }
  const id = decodeURIComponent(location.hash.slice(1));
  if (id.startsWith('f:')) curFolder = id.slice(2);
  if (id && await DB.get(id)) openProject(id); else home();
  if (Sync.key) Sync.schedule(200);
  setTimeout(resumeCleaning, 1500);
  checkUpdate(); setInterval(checkUpdate, 90000); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
})();
async function checkUpdate() {
  if (!location.protocol.startsWith('http')) return;
  try {
    const t = await fetch('app.js?nc=' + Date.now(), { cache: 'no-store' }).then(r => r.text());
    const v = (t.match(/BUILD = '([^']+)'/) || [])[1];
    if (v && v !== BUILD && !$('#upd')) {
      const b = document.createElement('button'); b.id = 'upd'; b.className = 'updbar';
      b.textContent = 'גרסה חדשה של מסכת מוכנה – לחיצה לעדכון';
      b.onclick = async () => { await flush(); try { await Promise.all(['./', 'index.html', 'app.js', 'style.css'].map(f => fetch(f, { cache: 'reload' }))); } catch {} location.reload(); };
      document.body.append(b);
    }
  } catch {}
}
