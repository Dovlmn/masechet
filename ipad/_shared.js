'use strict';
/* ===== מסכת — כלי מיפוי נושאים לעריכה ===== */

const APP_VERSION = 1;
const BUILD = 'ipad-2026-12-03.1';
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
    const p = await r.json(); if (!p) return;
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
    if (changedHome && !P && $('.home')) home();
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

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button>ביטול</button>' : '');
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('on'); };
  t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3000);
}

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
    <label>קובץ Word</label><input type="file" id="nf" accept=".docx">
    <div class="or">או הדבקת טקסט (כל שורה – פסקה)</div>
    <textarea id="nx" placeholder="הדבק כאן את הטקסט"></textarea>
    <div class="row"><button class="btn pri" id="ngo">יצירה</button><button class="btn" id="nc">ביטול</button><span id="nerr" style="color:var(--danger);font-size:13px"></span></div>`);
  $('#nc', w).onclick = closeDlg;
  $('#nf', w).onchange = () => { const f = $('#nf', w).files[0]; if (f && !$('#nt', w).value) $('#nt', w).value = f.name.replace(/\.docx$/i, ''); };
  $('#ngo', w).onclick = async () => {
    const f = $('#nf', w).files[0], txt = $('#nx', w).value;
    let blocks = [];
    try { blocks = f ? await blocksFromDocx(f) : blocksFromText(txt); }
    catch (e) { $('#nerr', w).textContent = 'לא הצלחתי לקרוא את הקובץ'; return; }
    if (!blocks.length) { $('#nerr', w).textContent = 'צריך לבחור קובץ או להדביק טקסט'; return; }
    const p = newProject($('#nt', w).value.trim(), blocks);
    await DB.put(p); requestPersist(); closeDlg(); openProject(p.id);
  };
}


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
    toast(`שוחזרו ${added} חדשים, ${newer} עודכנו, ${skipped} כבר עדכניים`);
    home();
  } catch { toast('קובץ הגיבוי לא תקין'); }
}
async function requestPersist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {}
}

function norm(s) { return s.replace(/[.,!?;:"'״׳\-–]/g, '').replace(/\s+/g, ' ').trim(); }
function lev(a, b) { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }

const FONT = 'David';
function runsFromHtml(html, extra = {}) {
  const D = docx; const runs = [];
  const d = document.createElement('div'); d.innerHTML = html;
  const walk = (n, st) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue) runs.push(new D.TextRun({ text: c.nodeValue, rightToLeft: true, bold: st.b, boldComplexScript: st.b, italics: st.i, italicsComplexScript: st.i, underline: st.u ? {} : undefined, ...extra })); }
      else if (c.tagName === 'BR') runs.push(new D.TextRun({ break: 1, rightToLeft: true }));
      else walk(c, { b: st.b || c.tagName === 'B', i: st.i || c.tagName === 'I', u: st.u || c.tagName === 'U' });
    }
  };
  walk(d, { b: false, i: false, u: false });
  return runs;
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
    styles: {
      default: { document: { run: { font: rFont, size: 24, sizeComplexScript: 24, rightToLeft: true }, paragraph: { bidirectional: true, spacing: { line: 360, after: 160 } } } },
      paragraphStyles: [hstyle('Heading1', 'heading 1', 34, 360), hstyle('Heading2', 'heading 2', 28, 280), hstyle('Heading3', 'heading 3', 25, 200),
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
    const blob = await docx.Packer.toBlob(docShell(children, comments));
    download(blob, `${P.title} – ${suffix}.docx`);
  } catch (e) { toast('הייצוא נכשל: ' + e.message); }
}