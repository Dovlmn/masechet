/* מסכת – קריאה במקטעים: שיעור שלם, מתחילתו ועד סופו, מקטע אחרי מקטע, ובסוף כל מקטע עצירה לכתיבת פתקים.
   הטקסט של השיעור לא משתנה. הכול נשמר ב־P.rd = {on, i, ends:[מזהה הפסקה האחרונה בכל מקטע], notes:[{id,pid,who,t,at}], claim}. */
'use strict';
const SEGS_V = '2026-12-31.82';
const SEG_W = 1700;                                                // אורך רצוי של מקטע, במילים
const segRows = () => P.paras.filter(p => !p.del && plain(p.html).trim());

function segPlan() {                                               // עצירות במעברי נושא, במקטעים שווים ככל האפשר, בלי להפריד שאלה מתשובה
  const R = segRows(), W = [0]; R.forEach(p => W.push(W[W.length - 1] + (p.t === 'p' && !isMeta(ptext(p)) ? pWords(p) : 0)));
  const total = W[W.length - 1], k = Math.max(1, Math.round(total / SEG_W)), goal = total / k;
  if (k === 1) return R.length ? [R[R.length - 1].id] : [];
  const top = p => (P.tp?.as?.[p.id] || [])[0] || '';
  const ask = p => /^(שואלת?|המראיינת?|המנחה|מהקהל|שאלה)\s*[^:]{0,14}:/.test(ptext(p).trim());
  const cost = j => {                                              // מחיר עצירה לפני הפסקה ה־j
    const a = R[j - 1], b = R[j];
    if (a.t === 'h') return 9;
    return (b.t === 'h' ? 0 : P.tp ? (top(a) !== top(b) ? 0 : .12) : .03) + (ask(a) ? .5 : 0);
  };
  const n = R.length, best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity)), from = best.map(r => r.map(() => 0)); best[0][0] = 0;
  for (let s = 1; s <= k; s++) for (let j = 1; j <= n; j++) for (let i = 0; i < j; i++) {
    if (best[s - 1][i] === Infinity) continue;
    const d = (W[j] - W[i] - goal) / goal, c = best[s - 1][i] + d * d * 2 + (j < n ? cost(j) : 0);
    if (c < best[s][j]) { best[s][j] = c; from[s][j] = i; }
  }
  const out = []; for (let s = k, j = n; s > 0; j = from[s][j], s--) out.unshift(R[j - 1].id);
  return out;
}
function segInit() {
  const r = P.rd ||= { on: true, i: 0, ends: [], notes: [], claim: '' };
  r.notes ||= []; if (!r.ends?.length) r.ends = segPlan();
  return r;
}
function segList() {                                               // [{paras,w,notes}] – מחושב מחדש, כדי שעריכה של הטקסט לא תשבור כלום
  const r = segInit(), R = segRows(), at = new Map(R.map((p, i) => [p.id, i]));
  const ends = [...new Set(r.ends.map(id => at.get(id)).filter(i => i != null))].sort((a, b) => a - b).filter(i => i < R.length - 1); ends.push(R.length - 1);
  let a = 0; const S = ends.map(e => { const x = { paras: R.slice(a, e + 1), notes: [] }; a = e + 1; x.w = x.paras.reduce((n, p) => n + (p.t === 'p' && !isMeta(ptext(p)) ? pWords(p) : 0), 0); return x; });
  for (const n of r.notes) { const i = at.get(n.pid); (S.find(s => i != null && s.paras.some(p => p.id === n.pid)) || S[Math.min(n.i || 0, S.length - 1)]).notes.push(n); }
  return S;
}
const segNo = () => Math.max(0, Math.min((P.rd?.i || 0), segList().length - 1));
const segN = s => s.notes.filter(n => n.t.trim()).length;
const segDone = s => (P.rd.seen || []).includes(s.paras[s.paras.length - 1].id);   // נקרא: עברו ממנו הלאה
const segMin = w => Math.max(1, Math.round(w / 150));
function segGo(i) { const S = segList(); P.rd.i = Math.max(0, Math.min(S.length - 1, i)); save(); $('.proj')?.classList.remove('drawer'); render(); $('#main').scrollTop = 0; }

function segMarks(p, t) {                                         // ספקות בניקוי: קו מקווקו עדין, ובו מה שנשמע בתמלול. רק בפסקה בלי עיצוב פנימי
  const C = (P.cards || []).filter(c => c.pid === p.id && !c.st && c.e > c.s && t.slice(c.s, c.e) === c.a).sort((a, b) => a.s - b.s);
  if (!C.length || /<(?!br)/.test(p.html) || plain(p.html) !== t) return p.html;
  let o = '', at = 0; for (const c of C) { if (c.s < at) continue; o += esc(t.slice(at, c.s)) + `<span class="sgdb" title="${esc('בתמלול: ' + (c.heard || '') + (c.note ? '. ' + c.note : ''))}">${esc(c.a)}</span>`; at = c.e; }
  return o + esc(t.slice(at));
}
/* ---------- פתק מפסקה: אייקון בסוף כל פסקה, ושדה ריק מתחתיה ---------- */
const pnOf = pid => (P.rd?.notes || []).filter(n => n.pid === pid && !n.own && n.t.trim()).length;
const pnBtn = pid => { const k = pnOf(pid); return `<button class="pn${k ? ' on' : ''}" data-pn="${pid}" aria-label="${k ? cntT(k, 'פתק אחד', 'פתקים') + ' על הפסקה' : 'פתק חדש על הפסקה'}">${ic('note')}${k > 1 ? `<i>${k}</i>` : ''}</button>`; };
const growT = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
function pnMark(pid) { $$(`#col [data-pn="${pid}"]`).forEach(b => { b.outerHTML = pnBtn(pid); }); }
function pnDrop(n) { const k = P.rd.notes.indexOf(n); if (k >= 0) P.rd.notes.splice(k, 1); for (const c of P.rd.chains || []) c.ids = c.ids.filter(x => x !== n.id); if (P.rd.chains) P.rd.chains = P.rd.chains.filter(c => c.ids.length); return k; }
function pnBox(pid, focusNew) {                                    // הפתקים של הפסקה, פתוחים מתחתיה
  const p = $(`#rd p[data-id="${pid}"]`); if (!p) return; const old = p.nextElementSibling?.classList.contains('pnb') ? p.nextElementSibling : null;
  if (old && !focusNew) { old.remove(); return; }
  let N = P.rd.notes.filter(n => n.pid === pid && !n.own); if (focusNew || !N.length) { const n = { id: uid(), pid, i: segNo(), t: '', at: Date.now() }; P.rd.notes.push(n); N = [...N.filter(x => x.t.trim()), n]; focusNew = true; }
  old?.remove(); const b = document.createElement('div'); b.className = 'pnb';
  b.innerHTML = N.map(n => `<div data-n="${n.id}"><textarea dir="rtl" rows="1" aria-label="פתק">${esc(n.t)}</textarea><button class="ib" data-rm aria-label="מחיקת הפתק">×</button></div>`).join('') + '<div class="pnb-f"><button class="lnk" data-more1>פתק נוסף</button><button class="lnk" data-x>סגירה</button></div>';
  p.after(b); const note = el => P.rd.notes.find(n => n.id === el.closest('[data-n]')?.dataset.n);
  $$('textarea', b).forEach(t => { growT(t); t.oninput = () => { growT(t); const n = note(t); if (!n) return; n.t = t.value; n.at = Date.now(); save(); pnMark(pid); segSideSoon(); }; });
  b.onclick = e => { e.stopPropagation();
    if (e.target.closest('[data-more1]')) return pnBox(pid, true);
    if (e.target.closest('[data-x]')) { P.rd.notes = P.rd.notes.filter(n => n.pid !== pid || n.t.trim()); save(); return b.remove(); }
    if (e.target.closest('[data-rm]')) { const n = note(e.target), ch = clone(P.rd.chains || []), k = pnDrop(n), had = n.t.trim(); save(); pnMark(pid); segSideSoon(); e.target.closest('[data-n]').remove(); if (!$('[data-n]', b)) b.remove();
      if (had) toast('הפתק נמחק', () => { P.rd.notes.splice(k, 0, n); P.rd.chains = ch; save(); segRedraw(); }); } };
  const tx = $$('textarea', b); if (focusNew) tx[tx.length - 1]?.focus();
}
const segPs = (paras, mark) => { let meta = true; return paras.map(p => {
  const t = ptext(p), l = hLevel(t);
  if (l) return `<p class="h${l}" data-id="${p.id}">${esc(l === 1 ? uName(t) : hName(t))}</p>`;
  const m = meta && isMeta(t); meta = false;
  return m ? `<p class="meta">${esc(t.replace(/,?\s*https?:\S+/g, ''))}</p>` : `<p class="${p.q ? 'q' : ''}" data-id="${p.id}">${segMarks(p, t)}${mark ? pnBtn(p.id) : ''}</p>`;
}).join(''); };
function renderSegs() {
  const fresh = !P.rd?.on, r = segInit(), S = segList(), i = segNo(), s = S[i], col = $('#col'), last = i === S.length - 1;
  if (panes.m === 'draft') setPanes('src');
  r.notes = r.notes.filter(n => n.t.trim()); if (fresh) { r.on = true; save(); }
  col.innerHTML = `${nowHTML(true)}<div class="sghd"><b>מקטע ${i + 1} מתוך ${S.length}</b><span>${fmt(s.w)} מילים, כ־${segMin(s.w)} דקות</span></div>
    <div id="rd" class="ed rd sgtext" dir="rtl">${segPs(s.paras, true)}</div>
    <div class="sgnav" id="sgstop">${last ? '<span id="sgnx"></span><button class="btn pri" data-end>לפתקים</button>' : '<button class="btn pri" data-next>המקטע הבא</button>'}</div>`;
  applyPref(); modeBar();
  if (last) segNextLesson().then(p => { const x = $('#sgnx'); if (x && p) { x.outerHTML = `<button class="btn pri" data-lesson="${p.id}">לשיעור הבא: ${esc(p.title)}</button>`; $('[data-end]')?.classList.remove('pri'); } });
  const seen = () => { const e = s.paras[s.paras.length - 1].id; r.seen ||= []; if (!r.seen.includes(e)) r.seen.push(e); if (last) r.done = true; };
  col.onclick = e => {
    if (nowClick(e, segRedraw)) return;
    const q = x => e.target.closest(x);
    if (q('[data-pn]')) return pnBox(q('[data-pn]').dataset.pn);
    if (q('[data-next]')) { seen(); return segGo(i + 1); }
    if (q('[data-end]')) { seen(); save(); return setMode('notes'); }
    if (q('[data-lesson]')) { seen(); r.on = true; P.updated = Date.now(); const cur = P, id = q('[data-lesson]').dataset.lesson; return DB.put(cur).then(() => segOpen(id)); }
  };
}
function segRedraw() { const m = $('#main'), y = m.scrollTop; renderSegs(); renderSide(); m.scrollTop = y; }
function segText() {
  const A = notesAll().filter(x => x.n.t.trim()), C = chainsNow(A), inC = new Set(C.flatMap(x => x.N.map(y => y.n.id))), L = [P.title, ''];
  const put = ({ n, i }) => { L.push(`• ${n.t.trim()} (מקטע ${i + 1}${n.own ? ', בלי פסקה' : ''})`); for (const l of P.rd.links || []) { const o = (l.a === n.id || l.b === n.id) && P.rd.notes.find(x => x.id === (l.a === n.id ? l.b : l.a)); if (o && o.t.trim()) L.push(`  ← קשור ל"${noteCut(o)}"${l.why ? ': ' + l.why : ''}`); } };
  if ((P.rd.claim || '').trim()) L.push('הטענה: ' + P.rd.claim.trim(), '');
  C.forEach(({ c, N }, k) => { L.push(`שרשרת ${k + 1}: ${c.claim.trim() || '(עוד בלי טענה)'}`); N.forEach(put); L.push(''); });
  const F = A.filter(x => !inC.has(x.n.id));
  if (F.length) { if (C.length) L.push('פתקים פנויים'); F.forEach(put); }
  return L.join('\n').trim();
}
async function segCopy() {
  if (!P.rd.notes.some(n => n.t.trim()) && !(P.rd.claim || '').trim()) return toast('עוד אין פתקים בשיעור הזה');
  try { await navigator.clipboard.writeText(segText()); toast('הפתקים הועתקו'); } catch { toast('ההעתקה נכשלה. אפשר לסמן את הטקסט ולהעתיק ידנית'); }
}
let segST; const segSideSoon = () => { clearTimeout(segST); segST = setTimeout(() => P && view.mode === 'seg' && renderSide(), 500); };
function segSide(side) {                                           // בצד: רק המקטעים, בלי נושאים וטיעונים, כדי לקרוא לפני שמישהו מסכם
  const S = segList(), i = segNo();
  side.innerHTML = `<div class="sk-hd"><b>המקטעים</b><span>${S.filter(segDone).length} מתוך ${S.length} נקראו</span></div>
    <ol class="sk">${S.map((s, k) => `<li><button class="sk-t${k === i ? ' here' : ''}" data-sg="${k}"${k === i ? ' aria-current="true"' : ''}><span class="nm">מקטע ${k + 1}${segN(s) ? `<small class="sgok">${segNotesT(segN(s))}</small>` : ''}</span><span class="w">${segDone(s) ? 'נקרא' : fmt(s.w)}</span></button></li>`).join('')}</ol>`;
  side.onclick = e => { const b = e.target.closest('[data-sg]'); if (!b) return; if (view.mode === 'notes') { P.rd.i = +b.dataset.sg; save(); setMode('seg'); } else segGo(+b.dataset.sg); };
}

/* ---------- הפתקים: כל מה שנכתב בפרויקט, במקום אחד ----------
   פתק נולד מפסקה (pid), או בלי פסקה (own:true) כשהוא ממשיך פתק אחר או עומד לעצמו.
   פתקים מצטרפים לשרשרות: P.rd.chains = [{id, claim, ids:[מזהי פתקים לפי הסדר], done}]. פתק נמצא בשרשרת אחת לכל היותר.
   קשרים בין פתקים רחוקים: P.rd.links = [{a, b, why}], והקשר דו־כיווני. */
let notesNew = null;
const CH_N = 5, OLD = 3 * 36e5, SKIP_T = 12 * 36e5;            // כמה פתקים לפני טענה וכתיבה; ממתי פתק הוא "מהפעם הקודמת"; לכמה זמן "לא עכשיו"
const cntT = (n, one, many) => n === 1 ? one : `${n} ${many}`;
const noteCut = n => { const w = n.t.trim().split(/\s+/); return w.slice(0, 9).join(' ') + (w.length > 9 ? '…' : ''); };
function notesAll() { const L = []; segList().forEach((s, i) => s.notes.forEach(n => { if (n.t.trim() || n.id === notesNew) L.push({ n, i }); })); return L; }
const noteLinks = ids => (P.rd.links ||= []).filter(l => ids.has(l.a) && ids.has(l.b));
const chainOf = id => (P.rd.chains || []).find(c => c.ids.includes(id));
function chainsNow(L) {                                            // שרשרות עם הפתקים שקיימים בפועל; פתק שנמחק פשוט אינו מוצג
  const by = new Map(L.map(x => [x.n.id, x]));
  return (P.rd.chains || []).map(c => ({ c, N: c.ids.map(id => by.get(id)).filter(Boolean) })).filter(x => x.N.length);
}
function chainPut(ids, target) {                                   // מוציא מהשרשרת הקודמת ומצרף: target הוא מזהה שרשרת, או null לשרשרת חדשה
  const C = P.rd.chains ||= []; for (const c of C) c.ids = c.ids.filter(x => !ids.includes(x));
  let c = target && C.find(x => x.id === target); if (!c) { c = { id: uid(), claim: '', ids: [] }; C.push(c); }
  c.ids.push(...ids); c.done = false; for (const n of P.rd.notes) if (ids.includes(n.id)) delete n.free;
  P.rd.chains = C.filter(x => x.ids.length); return c;
}

/* ---------- עכשיו: משימה אחת, לפי מה שכבר נכתב ---------- */
function nowTask() {
  const S = segList(), L = notesAll().filter(x => x.n.t.trim()), C = chainsNow(L), sk = P.rd.skip || {}, t = Date.now();
  const on = k => !(sk[k] && t - sk[k] < SKIP_T);
  const free = L.filter(x => !x.n.free && !chainOf(x.n.id));
  if (free.length >= 2 && (free.length >= 8 || free.some(x => t - x.n.at > OLD)) && on('free')) return { k: 'free', key: 'free', h: `לעבור על ${free.length} פתקים ולחבר`, p: 'לפני שקוראים הלאה. איזה פתק ממשיך פתק אחר, או סותר אותו? מה שלא מתחבר, משאירים פנוי בכוונה.', b: 'לפתקים' };
  for (const { c, N } of C) if (N.length >= CH_N && !c.claim.trim() && on('c' + c.id)) return { k: 'claim', key: 'c' + c.id, id: c.id, h: 'לכתוב מה השרשרת טוענת', p: `יש בה כבר ${N.length} פתקים. משפט אחד. אם הוא לא יוצא, אולי אלה שתי שרשרות.`, b: 'לשרשרת' };
  for (const { c, N } of C) if (N.length >= CH_N && c.claim.trim() && !c.done && on('w' + c.id)) return { k: 'write', key: 'w' + c.id, id: c.id, h: 'לכתוב עמוד', p: `מתוך השרשרת "${c.claim.trim()}". כותבים מחדש מול הפתקים, לא מעתיקים אותם.`, b: 'לטיוטה' };
  if (!P.rd.tested && S.filter(segDone).length >= 4 && L.length >= 4 && on('test')) return { k: 'test', key: 'test', h: 'לקרוא את הפתקים בלי המקור', p: 'קראת ארבעה מקטעים. האם הפתקים מובנים גם בלי הפסקה שלידם? מה שלא, כדאי לנסח מחדש.', b: 'לפתקים, בלי המקור' };
  const at = S.findIndex((s, i) => i >= (P.rd.i || 0) && !segDone(s)), i = at >= 0 ? at : S.findIndex(s => !segDone(s));
  if (i >= 0) return on('read') ? { k: 'read', key: 'read', i, h: `לקרוא את מקטע ${i + 1}`, p: `כ־${cntT(segMin(S[i].w), 'דקה', 'דקות')}.`, b: 'לקריאה' } : null;
  return on('end') ? { k: 'end', key: 'end', h: 'לסדר את השרשרות', p: 'כל המקטעים נקראו. איזו שרשרת צריכה לבוא לפני איזו, ומה עוד חסר ביניהן?', b: 'לשרשרות' } : null;
}
function nowHTML(inSeg) {
  const t = nowTask(); if (inSeg && t && t.k === 'read') return '';   // כבר קוראים, אין מה להוסיף
  if (!t) return inSeg ? '' : '<section class="now off"><span>אין משימה כרגע.</span><button class="lnk" data-nowback>מה עכשיו?</button></section>';
  return `<section class="now" aria-label="מה עושים עכשיו"><small>עכשיו</small><h2>${esc(t.h)}</h2><p>${esc(t.p)}</p><div><button class="btn pri" data-now>${t.b}</button><button class="lnk" data-later>לא עכשיו</button></div></section>`;
}
function nowClick(e, again) {
  if (e.target.closest('[data-nowback]')) { P.rd.skip = {}; save(); again(); return true; }
  const go = e.target.closest('[data-now]'), later = e.target.closest('[data-later]'); if (!go && !later) return false;
  const t = nowTask(); if (!t) { again(); return true; }
  if (later) { (P.rd.skip ||= {})[t.key] = Date.now(); save(); again(); return true; }
  if (t.k === 'read') { P.rd.i = t.i; save(); if (view.mode !== 'seg') setMode('seg'); else segGo(t.i); return true; }
  if (view.mode !== 'notes') setMode('notes');
  if (t.k === 'write') { toDraft(); return true; }
  if (t.k === 'test') { P.rd.tested = true; LS.set('ntSrc', false); save(); render(); $('#main').scrollTop = 0; return true; }
  const el = t.k === 'free' ? $('#ntfree') : t.k === 'claim' ? $(`[data-c="${t.id}"]`) : $('.ch');
  el?.scrollIntoView({ block: 'start' }); if (t.k === 'claim') $('textarea', el)?.focus({ preventScroll: true }); return true;
}
function toDraft() { if (innerWidth <= 640) { setMode('flow'); setPanes('draft'); } else setPanes('both'); notesGrow(); }
function notesGrow() {                                             // שינוי רוחב: המקור נפתח לצד הפתקים או נסגר, והשדות נמתחים מחדש
  if (view.mode !== 'notes' || !$('.ntw')) return;
  if (($('#main').clientWidth >= 760 && LS.get('ntSrc', true)) !== !!$('#ntsrc') && !document.activeElement?.matches('#col textarea')) return renderNotes();
  $$('#col textarea').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }); }
addEventListener('resize', () => { if (P) notesGrow(); });

function renderNotes() {
  const col = $('#col'), has = P.rd?.ends?.length; if (panes.m === 'draft') setPanes('src');
  const L = has ? notesAll() : [];
  if (!L.length && !(P.rd?.claim || '').trim()) {
    col.innerHTML = `<div class="nt-empty"><h2>כאן יהיו כל הפתקים של הפרויקט</h2><p>כותבים אותם ב"מקטעים": מסמנים מילים ולוחצים "פתק", או מהאייקון שבשוליים ליד כל פסקה, או ב־Ctrl+Alt+M. ובסוף כל מקטע – פתק על המקטע כולו. כאן רואים אותם מול המקור, ומחברים אותם לשרשרות שמהן כותבים.</p><button class="btn pri" data-start>למקטעים</button></div>`;
    col.onclick = e => { if (e.target.closest('[data-start]')) { lastPid = null; setMode('seg'); } };
    return modeBar();
  }
  const by = new Map(L.map(x => [x.n.id, x])), K = noteLinks(new Set(by.keys())), of = id => K.filter(l => l.a === id || l.b === id);
  const C = chainsNow(L), inC = new Set(C.flatMap(x => x.N.map(y => y.n.id))), F = L.filter(x => !inC.has(x.n.id));
  const wide = $('#main').clientWidth >= 760, src = wide && LS.get('ntSrc', true), PM = new Map(P.paras.map(p => [p.id, p]));
  const head = ({ n, i }) => n.own || !PM.get(n.pid) ? '<span class="nt-free">בלי פסקה</span><span class="sp"></span>' : `<button class="lnk" data-src>${src ? '' : 'הפסקה, '}מקטע ${i + 1}</button><span class="sp"></span>`;
  const card = (x, ch) => { const n = x.n; return `<article class="nt" data-n="${n.id}"><div class="nt-h">${ch ? '<button class="nt-g" data-grip aria-label="שינוי מקום בשרשרת: גרירה, או חצים למעלה ולמטה">⠿</button>' : ''}${head(x)}${n.free && !ch ? '<span class="nt-free">נשאר פנוי</span>' : ''}<button class="ib" data-more data-pop aria-label="אפשרויות לפתק">${ic('more')}</button></div>
    ${n.q ? `<blockquote class="nt-qt">${esc(n.q)}</blockquote>` : ''}<textarea dir="rtl" rows="1" data-t aria-label="פתק">${esc(n.t)}</textarea>
    ${of(n.id).map(l => { const o = by.get(l.a === n.id ? l.b : l.a).n; return `<div class="nt-l"><button data-to="${o.id}"><b>${esc(noteCut(o))}</b>${l.why ? `<small>${esc(l.why)}</small>` : ''}</button><button class="ib" data-un="${o.id}" aria-label="ביטול הקשר">×</button></div>`; }).join('')}
    <div class="nt-b"><button class="lnk nt-add" data-cont>להמשיך מכאן</button>${ch ? '' : '<button class="lnk nt-add" data-join>לצרף לשרשרת</button>'}</div></article>`; };
  const y0 = $('#ntsrc')?.scrollTop;
  col.innerHTML = `<div class="ntw${src ? ' on' : ''}"><div class="ntn">${nowHTML()}<div class="nt-top"><b>${L.length ? segNotesT(L.length) : ''}</b><span class="sp"></span>${wide ? `<button class="lnk" data-tgl>${src ? 'להסתיר את המקור' : 'להציג את המקור'}</button>` : ''}<button class="lnk" data-new>פתק חדש</button><button class="lnk" data-copy>העתקת הכול</button></div>
    ${(P.rd.claim || '').trim() ? `<div class="nt-claim"><b>הטענה של הדברים כולם</b><p>${esc(P.rd.claim)}</p></div>` : ''}
    ${C.length ? `<section class="nt-sec"><h2>שרשרות (${C.length})</h2>${C.map(({ c, N }) => `<div class="ch" data-c="${c.id}"><div class="ch-h"><textarea dir="rtl" rows="1" data-claim placeholder="מה השרשרת הזאת טוענת? משפט אחד" aria-label="הטענה של השרשרת">${esc(c.claim)}</textarea><div class="ch-i"><span>${segNotesT(N.length)}</span><button class="lnk" data-write>לטיוטה</button><label><input type="checkbox" data-done${c.done ? ' checked' : ''}> נכתב ממנה</label></div></div>${N.map(x => card(x, c)).join('')}</div>`).join('')}</section>` : ''}
    ${F.length ? `<section class="nt-sec" id="ntfree"><h2>פתקים פנויים (${F.length})</h2>${F.map(x => card(x)).join('')}</section>` : ''}</div>${src ? `<div class="nts" id="ntsrc" aria-label="המקור"><div id="rd" class="ed rd sgtext" dir="rtl">${segPs(segRows(), true)}</div></div>` : ''}</div>`;
  applyPref(); modeBar(); col.classList.toggle('ntwide', !!src); if (src && y0) $('#ntsrc').scrollTop = y0;
  const again = () => { const m = $('#main'), y = m.scrollTop; renderNotes(); renderSide(); m.scrollTop = y; };
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }, N = id => P.rd.notes.find(x => x.id === id);
  $$('textarea', col).forEach(t => { grow(t); t.oninput = () => {
    grow(t); if ('claim' in t.dataset) { P.rd.chains.find(c => c.id === t.closest('[data-c]').dataset.c).claim = t.value; return save(); }
    const n = N(t.closest('[data-n]').dataset.n); if (!n) return;
    n.t = t.value; n.at = Date.now(); if (n.id === notesNew && n.t.trim()) notesNew = null; save(); }; t.onfocus = () => { const n = N(t.closest('[data-n]')?.dataset.n); if (n && src) srcTo(n); }; });
  $$('[data-grip]', col).forEach(g => noteGrip(g, again));
  col.onchange = e => { if ('done' in e.target.dataset) { P.rd.chains.find(c => c.id === e.target.closest('[data-c]').dataset.c).done = e.target.checked; save(); again(); } };
  const add = (pid, i, after, own = true) => { P.rd.notes = P.rd.notes.filter(n => n.t.trim()); const x = { id: uid(), pid, i, t: '', at: Date.now() }; if (own) x.own = true; notesNew = x.id; P.rd.notes.push(x); after?.(x); save(); again(); const f = $(`[data-n="${x.id}"] textarea`); f?.scrollIntoView({ block: 'center' }); f?.focus({ preventScroll: true }); };
  col.onclick = e => {
    if (nowClick(e, again)) return;
    const q = x => e.target.closest(x), id = q('[data-n]')?.dataset.n, n = id && N(id);
    if (q('[data-copy]')) return segCopy();
    if (q('[data-tgl]')) { LS.set('ntSrc', !LS.get('ntSrc', true)); return again(); }
    if (q('[data-pn]')) { const pid = q('[data-pn]').dataset.pn, has = P.rd.notes.find(n => n.pid === pid && !n.own && n.t.trim()); if (has) return noteFlash(has.id); return add(pid, segList().findIndex(s => s.paras.some(p => p.id === pid)), null, false); }
    if (q('[data-new]')) { const s = segList()[segNo()]; return add(s.paras[s.paras.length - 1].id, segNo()); }
    if (q('[data-write]')) return toDraft();
    if (!n) return;
    if (q('[data-src]')) { if (src) return srcTo(n); const c = q('[data-n]'), o = $('.nt-p', c); if (o) return o.remove(); const p = PM.get(n.pid); $('.nt-h', c).insertAdjacentHTML('afterend', `<blockquote class="nt-p">${segMarks(p, ptext(p))}<button class="lnk" data-go>לקריאה במקום</button></blockquote>`); return; }
    if (q('[data-go]')) { P.rd.i = Math.max(0, segList().findIndex(s => s.paras.some(p => p.id === n.pid))); save(); setMode('seg'); rowTo(n.pid); return; }
    if (q('[data-cont]')) return add(n.pid, n.i, x => { const c = chainOf(n.id) || chainPut([n.id], null); c.ids.splice(c.ids.indexOf(n.id) + 1, 0, x.id); c.done = false; });
    if (q('[data-join]')) return chainDialog(n, again);
    if (q('[data-to]')) return noteFlash(q('[data-to]').dataset.to);
    if (q('[data-un]')) { const o = q('[data-un]').dataset.un, old = P.rd.links; P.rd.links = old.filter(l => !((l.a === id && l.b === o) || (l.b === id && l.a === o))); save(); again(); return toast('הקשר בוטל', () => { P.rd.links = old; save(); again(); }); }
    const rm = () => { const k = P.rd.notes.indexOf(n), ch = clone(P.rd.chains || []); pnDrop(n); save(); again(); toast('הפתק נמחק', () => { P.rd.notes.splice(k, 0, n); P.rd.chains = ch; save(); again(); }); };
    if (q('[data-more]')) {
      const c = chainOf(id), pop = openPop(q('[data-more]'), `<div class="menu"><button data-a="link">קישור לפתק במקום אחר</button>${c ? '<button data-a="move">העברה לשרשרת אחרת</button><button data-a="out">הוצאה מהשרשרת</button>' : `<button data-a="free">${n.free ? 'להחזיר לפתקים שמחכים לחיבור' : 'להשאיר פנוי בכוונה'}</button>`}<button data-a="rm" class="dz">מחיקה</button></div>`);
      pop.onclick = ev => { const a = ev.target.closest('button')?.dataset.a; if (!a) return; closePop();
        if (a === 'link') return noteLinkDialog(n, L, again); if (a === 'move') return chainDialog(n, again); if (a === 'rm') return rm();
        if (a === 'free') { if (n.free) delete n.free; else n.free = true; }
        if (a === 'out') { c.ids = c.ids.filter(x => x !== id); P.rd.chains = P.rd.chains.filter(x => x.ids.length); }
        save(); again(); };
    }
  };
}
function srcTo(n) {                                                // הפסקה של הפתק, מודגשת בחלון המקור
  const box = $('#ntsrc'); if (!box) return; $$('.hit', box).forEach(x => x.classList.remove('hit')); if (n.own) return;
  const p = $(`p[data-id="${n.pid}"]`, box); if (!p) return; box.scrollTop += p.getBoundingClientRect().top - box.getBoundingClientRect().top - 24; p.classList.add('hit');
}
function noteFlash(id) { const t = $(`.nt[data-n="${id}"]`); t?.scrollIntoView({ block: 'center', behavior: 'smooth' }); t?.classList.add('hit'); setTimeout(() => t?.classList.remove('hit'), 1600); }
function noteGrip(g, done) {                                       // שינוי סדר בשרשרת: גרירה בעכבר או באצבע, וחצים במקלדת
  const el = g.closest('.nt'), box = el.closest('.ch'), c = P.rd.chains.find(x => x.id === box.dataset.c);
  const keep = () => { const o = [...box.querySelectorAll('.nt')].map(x => x.dataset.n); c.ids = [...o, ...c.ids.filter(x => !o.includes(x))]; save(); };
  g.onkeydown = e => { const up = e.key === 'ArrowUp', dn = e.key === 'ArrowDown'; if (!up && !dn) return; e.preventDefault(); const L = [...box.querySelectorAll('.nt')], k = L.indexOf(el), o = L[k + (up ? -1 : 1)]; if (!o) return; if (up) o.before(el); else o.after(el); keep(); g.focus(); };
  g.onpointerdown = e => {
    if (e.button) return; e.preventDefault(); el.classList.add('drag'); let moved = false;   // מאזינים לחלון: הזזת הפתק בדף מנתקת את האחיזה מהכפתור עצמו
    const move = ev => { const m = $('#main'), r = m.getBoundingClientRect(); if (ev.clientY < r.top + 70) m.scrollTop -= 14; else if (ev.clientY > r.bottom - 50) m.scrollTop += 14;
      for (const o of [...box.querySelectorAll('.nt')]) { if (o === el) continue; const b = o.getBoundingClientRect(), mid = b.top + b.height / 2, before = el.compareDocumentPosition(o) & 2;
        if (before && ev.clientY < mid) { o.before(el); moved = true; break; } if (!before && ev.clientY > mid) { o.after(el); moved = true; } } };
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); el.classList.remove('drag'); if (moved) { keep(); done(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
}
function chainDialog(n, done) {
  const L = notesAll().filter(x => x.n.t.trim()), cur = chainOf(n.id), C = chainsNow(L).filter(x => x.c !== cur), F = L.filter(x => x.n.id !== n.id && !chainOf(x.n.id));
  if (!C.length && !F.length) return toast('עוד אין פתק אחר להתחבר אליו');
  const w = dlg(`<h2>את מה הפתק הזה ממשיך?</h2><p class="nt-q">${esc(noteCut(n))}</p>
    ${C.length ? `<b class="nt-s">שרשרת קיימת</b><div class="fl">${C.map(({ c, N }) => `<button class="fl-i" data-c="${c.id}"><span>${esc(c.claim.trim() || noteCut(N[N.length - 1].n))}<small>${segNotesT(N.length)}${c.claim.trim() ? '' : ', עוד בלי טענה. זה הפתק האחרון בה'}</small></span></button>`).join('')}</div>` : ''}
    ${F.length ? `<b class="nt-s">פתק פנוי, ויחד שרשרת חדשה</b><div class="fl">${F.map(x => `<button class="fl-i" data-o="${x.n.id}"><span>${esc(x.n.t.trim().slice(0, 160))}<small>מקטע ${x.i + 1}</small></span></button>`).join('')}</div>` : ''}
    <div class="row"><button class="btn" id="nc">ביטול</button></div>`);
  $('#nc', w).onclick = closeDlg;
  const fin = f => { const old = clone(P.rd.chains || []); f(); save(); closeDlg(); done(); noteFlash(n.id); toast('הפתק צורף', () => { P.rd.chains = old; save(); done(); }); };
  $$('[data-c]', w).forEach(b => b.onclick = () => fin(() => chainPut([n.id], b.dataset.c)));
  $$('[data-o]', w).forEach(b => b.onclick = () => fin(() => chainPut([b.dataset.o, n.id], null)));
}
function noteLinkDialog(n, L, done) {
  const linked = new Set((P.rd.links || []).flatMap(l => l.a === n.id ? [l.b] : l.b === n.id ? [l.a] : [])), O = L.filter(x => x.n.id !== n.id && !linked.has(x.n.id) && x.n.t.trim());
  if (!n.t.trim()) return toast('קודם כותבים משהו בפתק'); if (!O.length) return toast('הפתק כבר מקושר לכל האחרים');
  const w = dlg(`<h2>לאיזה פתק זה מתקשר?</h2><p class="nt-q">${esc(noteCut(n))}</p>
    <label for="nwhy">מה הקשר? (לא חובה, אבל זה מה שייזכר)</label><input type="text" id="nwhy" placeholder="למשל: אותו רעיון מהצד השני">
    ${O.length > 8 ? '<input type="search" id="nfind" placeholder="חיפוש בפתקים" aria-label="חיפוש בפתקים">' : ''}
    <div class="fl">${O.map(x => `<button class="fl-i" data-o="${x.n.id}"><span>${esc(x.n.t.trim().slice(0, 160))}<small>מקטע ${x.i + 1}</small></span></button>`).join('')}</div>
    <div class="row"><button class="btn" id="nc">ביטול</button></div>`);
  $('#nc', w).onclick = closeDlg; const f = $('#nfind', w);
  if (f) f.oninput = () => O.forEach(x => { $(`[data-o="${x.n.id}"]`, w).hidden = !x.n.t.includes(f.value.trim()); });
  $$('[data-o]', w).forEach(b => b.onclick = () => { (P.rd.links ||= []).push({ a: n.id, b: b.dataset.o, why: $('#nwhy', w).value.trim() }); save(); closeDlg(); done(); toast('הפתקים קושרו'); });
}

/* ---------- סדר הקריאה: מסלול בין שיעורים שלמים, עם המשך מהמקום שבו עצרו ---------- */
const PATHS = [{ pre: 'levL', stages: [['קודם', [3, 6, 7, 36, 35, 25, 2]], ['אחר כך', [5, 4, 1, 10, 8]], ['לצד הכתיבה', null]] }];   // null: כל השאר, לפי מספר
const segPid = (d, n) => d.pre + String(n).padStart(2, '0');
function segPath(list) {                                           // [{name, L:[שיעורים]}], או null כשאין לתיקייה סדר קריאה
  for (const d of PATHS) {
    const by = new Map(list.filter(p => String(p.id).startsWith(d.pre)).map(p => [p.id, p])); if (by.size < 2) continue;
    const named = new Set(d.stages.flatMap(s => s[1] || []).map(n => segPid(d, n)));
    return d.stages.map(([name, N]) => ({ name, L: N ? N.map(n => by.get(segPid(d, n))).filter(Boolean) : [...by.values()].filter(p => !named.has(p.id)).sort((a, b) => a.id < b.id ? -1 : 1) })).filter(s => s.L.length);
  }
  return null;
}
const segFull = p => !!(p.rd && (p.rd.done || (p.rd.claim || '').trim()));
const segNotesN = p => (p.rd?.notes || []).filter(n => (n.t || '').trim()).length;
const segBegun = p => !!(p.rd && (p.rd.i > 0 || segNotesN(p)));
const segTotal = p => p.rd?.ends?.length || Math.max(1, Math.round(p.paras.reduce((n, x) => { if (x.del) return n; const t = ptext(x); return n + (x.t === 'p' && !isMeta(t) && t.trim() ? pWords(x) : 0); }, 0) / SEG_W));
const segNotesT = n => n === 1 ? 'פתק אחד' : n + ' פתקים';
const segNext = path => { const L = path.flatMap(s => s.L); return L.find(p => !segFull(p) && segBegun(p)) || L.find(p => !segFull(p)); };
const segAt = p => `מקטע ${Math.min((p.rd?.i || 0) + 1, segTotal(p))} מתוך ${segTotal(p)}`;
function segContHTML(path) {                                       // כפתור אחד: להמשיך מכאן
  const p = segNext(path); if (!p) return '<p class="rp-all">קראת את כל השיעורים שבסדר הקריאה.</p>';
  return `<button class="rp-go" data-rp="${p.id}"><small>${path.flatMap(s => s.L).some(x => segBegun(x) || segFull(x)) ? 'להמשיך לקרוא' : 'להתחיל לקרוא'}</small><b>${esc(p.title)}</b><span>${segAt(p)}</span></button>`;
}
function segPathHTML(path) {
  let k = 0; const now = segNext(path), all = path.flatMap(s => s.L), n = all.reduce((a, p) => a + segNotesN(p), 0);
  const row = p => { const c = segNotesN(p), st = [segFull(p) ? 'נקרא' : segBegun(p) ? segAt(p) : (t => t === 1 ? 'מקטע אחד' : t + ' מקטעים')(segTotal(p)), c ? segNotesT(c) : ''].filter(Boolean).join(' · ');
    return `<li><button class="rp-i${segFull(p) ? ' ok' : ''}${p === now ? ' here' : ''}" data-rp="${p.id}"${p === now ? ' aria-current="true"' : ''}><i>${++k}</i><span>${esc(p.title)}<small>${st}</small></span></button></li>`; };
  return `<section class="rp" aria-label="סדר הקריאה"><div class="hm-sec"><h2>סדר הקריאה</h2><span>${all.filter(segFull).length} מתוך ${all.length} נקראו</span>${n ? `<button class="hm-link hm-nf" data-rpcopy>העתקת כל הפתקים (${n})</button>` : ''}</div>
    ${segContHTML(path)}
    ${path.map((s, j) => { const L = `<ol>${s.L.map(row).join('')}</ol>`; return j < path.length - 1 || s.L.includes(now) ? `<h3>${s.name}</h3>${L}` : `<details><summary>${s.name} (${s.L.length} שיעורים)</summary>${L}</details>`; }).join('')}</section>`;
}
async function segOpen(id) { await openProject(id); if (P) { lastPid = null; setMode('seg'); } }
function segPathBind(path) {
  $$('[data-rp]').forEach(b => b.onclick = () => segOpen(b.dataset.rp));
  const c = $('[data-rpcopy]'); if (c) c.onclick = async () => {
    const out = []; for (const p of path.flatMap(s => s.L)) if (segNotesN(p) || (p.rd?.claim || '').trim()) { P = p; out.push(segText()); } P = null;
    try { await navigator.clipboard.writeText(out.join('\n\n———\n\n')); toast('כל הפתקים הועתקו'); } catch { toast('ההעתקה נכשלה'); }
  };
}
async function segNextLesson() {                                   // השיעור הבא בסדר, אחרי השיעור הפתוח
  const path = segPath((await DB.all()).filter(p => !String(p.id).startsWith('__'))); if (!path) return null;
  const L = path.flatMap(s => s.L), k = L.findIndex(p => p.id === P?.id); if (k < 0) return null;
  return [...L.slice(k + 1), ...L.slice(0, k)].find(p => !segFull(p)) || null;
}


/* ---------- מקטעים בתוך העורך: קו עצירה בסוף כל מקטע, ופתקים על פסקה ----------
   הטקסט נשאר רצף אחד שאפשר לערוך. המקטעים מחושבים מחדש מ־P.rd.ends בכל ציור, כך שעריכה לא שוברת אותם.
   פתק על פסקה: {pid}. פתק על המקטע כולו (מקו העצירה): {own:true, pid: הפסקה האחרונה במקטע}. ציטוט מהטקסט המסומן: n.q */
const segIdx = pid => Math.max(0, segList().findIndex(s => s.paras.some(p => p.id === pid)));
function segDeco() {
  $('#sgov')?.remove(); const ed = $('#ed'), col = $('#col');
  if (!ed || !col || view.mode !== 'read' || !P) { $('#sgcss')?.remove(); return; }
  const r = segInit(); r.notes = r.notes.filter(n => n.t.trim() || n.q || n.id === notePopId);
  const S = segList(), cur = segNo(), ov = document.createElement('div'); ov.id = 'sgov'; ov.className = 'sgov';
  let css = '';
  S.forEach((s, k) => {
    const end = s.paras[s.paras.length - 1]; if (!end) return;
    css += `#ed>p[data-id="${end.id}"]{margin-bottom:84px!important}`;
    const n = segN(s), done = segDone(s);
    ov.insertAdjacentHTML('beforeend', `<div class="sgend${done ? ' ok' : ''}${k === cur ? ' here' : ''}" data-for="${end.id}" data-k="${k}" contenteditable="false"><span class="ln"></span><b>${k === S.length - 1 ? 'סוף השיעור' : `סוף מקטע ${k + 1} מתוך ${S.length}`}</b><button class="lnk" data-sgn="${k}">${n ? segNotesT(n) + ' במקטע' : 'פתק על המקטע'}</button><button class="lnk" data-sgok="${k}">${done ? 'נקרא ✓' : 'קראתי עד כאן'}</button><span class="ln"></span></div>`);
  });
  const by = {}; for (const n of r.notes) if (!n.own && (n.t.trim() || n.q)) by[n.pid] = (by[n.pid] || 0) + 1;
  for (const [pid, k] of Object.entries(by)) ov.insertAdjacentHTML('beforeend', `<button class="pnm on" data-for="${pid}" data-pnm="${pid}" title="${cntT(k, 'פתק אחד', 'פתקים')} על הפסקה" aria-label="${cntT(k, 'פתק אחד', 'פתקים')} על הפסקה">${ic('note')}${k > 1 ? `<i>${k}</i>` : ''}</button>`);
  ov.insertAdjacentHTML('beforeend', `<button class="pnm add" id="pnh" hidden title="פתק חדש על הפסקה (Ctrl+Alt+M)" aria-label="פתק חדש על הפסקה">${ic('note')}<b>+</b></button>`);
  let st = $('#sgcss'); if (!st) { st = document.createElement('style'); st.id = 'sgcss'; document.head.append(st); } st.textContent = css;
  col.append(ov);
  ov.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };
  ov.onclick = e => {
    const q = x => e.target.closest(x);
    if (q('[data-pnm]')) return notePop(q('[data-pnm]'), { pid: q('[data-pnm]').dataset.pnm });
    if (q('#pnh')) return notePop(q('#pnh'), { pid: q('#pnh').dataset.for, add: true });
    if (q('[data-sgn]')) return notePop(q('[data-sgn]'), { seg: +q('[data-sgn]').dataset.sgn });
    if (q('[data-sgok]')) { const k = +q('[data-sgok]').dataset.sgok, s = S[k], id = s.paras[s.paras.length - 1].id; r.seen ||= []; const was = r.seen.includes(id);
      if (was) r.seen = r.seen.filter(x => x !== id); else { r.seen.push(id); r.i = Math.min(S.length - 1, k + 1); if (k === S.length - 1) r.done = true; } save(); segDeco(); renderSide(); }
  };
  if (!ed.dataset.pnh) { ed.dataset.pnh = 1; ed.addEventListener('mousemove', e => {
    const p = e.target.closest?.('#ed > p[data-id]'), h = $('#pnh'); if (!h) return;
    if (!p || $(`#sgov [data-pnm="${p.dataset.id}"]`)) { h.hidden = true; return; }
    if (h.dataset.for !== p.dataset.id) { h.dataset.for = p.dataset.id; h.hidden = false; segPlace(); } });
    new ResizeObserver(() => segPlace()).observe(ed); }
  segPlace(); requestAnimationFrame(segPlace);
}
function segPlace() {                                              // מיקום הקווים והאייקונים לפי הפסקאות (אחרי עריכה, שינוי גודל וכו')
  const ov = $('#sgov'), col = $('#col'); if (!ov || !col) return; const base = col.getBoundingClientRect().top;
  for (const d of ov.children) { const b = d.dataset.for && $(`#ed > p[data-id="${d.dataset.for}"]`); if (!b) { if (d.id !== 'pnh') d.hidden = true; continue; }
    const r = b.getBoundingClientRect();
    if (d.classList.contains('sgend')) { d.hidden = false; d.style.top = (r.bottom - base + 22) + 'px'; } else d.style.top = (r.top - base + 4) + 'px'; }
}
let notePopId = null;
function notePop(anchor, o) {                                      // הפתקים של פסקה או של מקטע, בחלונית ליד המקום
  const r = segInit(), S = segList();
  const list = () => o.seg != null ? (segList()[o.seg]?.notes || []) : r.notes.filter(n => n.pid === o.pid && !n.own);
  let fresh = null;
  if (o.add || o.q || o.seg != null || !list().some(n => n.t.trim() || n.q)) {
    const s = o.seg != null ? S[o.seg] : null;
    fresh = { id: uid(), pid: s ? s.paras[s.paras.length - 1].id : o.pid, i: o.seg ?? segIdx(o.pid), t: '', at: Date.now() };
    if (s) fresh.own = true; if (o.q) fresh.q = o.q; r.notes.push(fresh); notePopId = fresh.id;
  }
  const N = list().filter(n => n.t.trim() || n.q || n === fresh), PM = new Map(P.paras.map(p => [p.id, p]));
  const pop = openPop(anchor, `<div class="menu npop" dir="rtl"><div class="npop-h">${o.seg != null ? `פתקים במקטע ${o.seg + 1}` : 'פתקים על הפסקה'}</div>
    ${N.map(n => `<div class="npn" data-n="${n.id}">${o.seg != null && !n.own && PM.get(n.pid) ? `<small>על: ${esc(ptext(PM.get(n.pid)).split(/\s+/).slice(0, 8).join(' '))}…</small>` : ''}${n.q ? `<blockquote>${esc(n.q)}</blockquote>` : ''}<div class="npr"><textarea dir="rtl" rows="2" aria-label="פתק" placeholder="מה עולה כאן?">${esc(n.t)}</textarea><button class="ib" data-rm aria-label="מחיקת הפתק">×</button></div></div>`).join('')}
    <div class="npop-f"><button class="lnk" data-add>פתק נוסף</button><span class="sp"></span><button class="lnk" data-all>לכל הפתקים</button></div></div>`);
  const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(260, t.scrollHeight + 2) + 'px'; };
  const nOf = el => r.notes.find(n => n.id === el.closest('[data-n]')?.dataset.n);
  $$('textarea', pop).forEach(t => { grow(t); t.oninput = () => { grow(t); const n = nOf(t); if (!n) return; n.t = t.value; n.at = Date.now(); save(); modeBar(); }; });
  const tx = $$('textarea', pop); if (fresh) tx[tx.length - 1]?.focus(); 
  pop.onclick = e => { e.stopPropagation(); const q = x => e.target.closest(x);
    if (q('[data-add]')) { closePop(); return notePop(anchor, { ...o, add: true, q: null }); }
    if (q('[data-all]')) { closePop(); notePopId = null; return setMode('notes'); }
    if (q('[data-rm]')) { const n = nOf(q('[data-rm]')); if (!n) return; const k = r.notes.indexOf(n), ch = clone(r.chains || []), had = n.t.trim(); pnDrop(n); save(); q('[data-n]').remove(); segDeco(); modeBar();
      if (had) toast('הפתק נמחק', () => { r.notes.splice(k, 0, n); r.chains = ch; save(); segDeco(); modeBar(); }); if (!$('[data-n]', pop)) closePop(); }
  };
  const cleanup = () => { notePopId = null; setTimeout(() => { if (!$('#pop.on .npop')) segDeco(); }, 0); };
  new MutationObserver((m, obs) => { if (!$('#pop')?.classList.contains('on') || !$('#pop .npop')) { obs.disconnect(); cleanup(); } }).observe($('#pop'), { attributes: true, childList: true });
}
const blockOf = node => { const ed = $('#ed'); while (node && node.parentNode !== ed) node = node.parentNode; return node?.nodeType === 1 && node.dataset.id ? node : null; };
function noteHere() {                                              // Ctrl+Alt+M, או כפתור "פתק" ליד הסימון
  const s = getSelection(); if (!s.rangeCount || !$('#ed')?.contains(s.anchorNode)) return toast('קודם עומדים בפסקה או מסמנים בה מילים');
  const b = blockOf(s.anchorNode); if (!b) return toast('קודם עומדים בפסקה או מסמנים בה מילים');
  syncEd(); const q = String(s).trim().replace(/\s+/g, ' ').slice(0, 240);
  const rect = s.getRangeAt(0).getBoundingClientRect(), r0 = rect.width || rect.height ? rect : b.getBoundingClientRect();
  $('#pnf')?.remove(); notePop({ getBoundingClientRect: () => r0 }, { pid: b.dataset.id, add: true, q: q || null });
}
let pnfT; document.addEventListener('selectionchange', () => { clearTimeout(pnfT); pnfT = setTimeout(() => {      // כפתור "פתק" קטן ליד טקסט מסומן
  const s = getSelection(), ed = $('#ed'); let f = $('#pnf');
  if (!ed || view.mode !== 'read' || !s.rangeCount || s.isCollapsed || !ed.contains(s.anchorNode) || String(s).trim().length < 2 || $('#pop.on')) { f?.remove(); return; }
  const rc = s.getRangeAt(0).getBoundingClientRect(); if (!rc.width) { f?.remove(); return; }
  if (!f) { f = document.createElement('button'); f.id = 'pnf'; f.className = 'pnf'; f.innerHTML = `${ic('note')}<span>פתק</span>`; f.title = 'פתק על הטקסט המסומן (Ctrl+Alt+M)';
    f.onmousedown = e => e.preventDefault(); f.onclick = () => noteHere(); document.body.append(f); }
  f.style.top = Math.max(60, rc.top - 40) + 'px'; f.style.left = Math.min(innerWidth - 90, Math.max(8, rc.left + rc.width / 2 - 34)) + 'px';
}, 180); });
document.addEventListener('scroll', e => { if (e.target.id === 'main') $('#pnf')?.remove(); }, true);
