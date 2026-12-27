/* מסכת – קריאה במקטעים: שיעור שלם, מתחילתו ועד סופו, מקטע אחרי מקטע, ובסוף כל מקטע עצירה לכתיבת פתקים.
   הטקסט של השיעור לא משתנה. הכול נשמר ב־P.rd = {on, i, ends:[מזהה הפסקה האחרונה בכל מקטע], notes:[{id,pid,who,t,at}], claim}. */
'use strict';
const SEGS_V = '2026-12-27.80';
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
const segMade = s => { const N = s.notes.filter(n => n.t.trim()), j = N.filter(n => n.jot).length, k = N.length - j; return [k ? cntT(k, 'פתק אחד', 'פתקים') : '', j ? cntT(j, 'רישום אחד', 'רישומים') : ''].filter(Boolean).join(', '); };
const segDone = s => s.notes.some(n => n.t.trim());
const segMin = w => Math.max(1, Math.round(w / 150));
function segGo(i) { const S = segList(); P.rd.i = Math.max(0, Math.min(S.length - 1, i)); save(); $('.proj')?.classList.remove('drawer'); render(); $('#main').scrollTop = 0; }

const segWho = n => n.who === 'me' ? 'אני חושב' : 'הרב אומר';
const segNoteHTML = (n, k) => `<div class="sgnote" data-n="${n.id}"><div class="sgnh"><div class="seg" role="group" aria-label="של מי הרעיון"><button data-who="rav" class="${n.who !== 'me' ? 'on' : ''}" aria-pressed="${n.who !== 'me'}">הרב אומר</button><button data-who="me" class="${n.who === 'me' ? 'on' : ''}" aria-pressed="${n.who === 'me'}">אני חושב</button></div><span class="sp"></span>${n.t || k ? '<button class="lnk" data-rm>מחיקה</button>' : ''}</div>
  <textarea dir="rtl" rows="2" placeholder="מה תפס אותך, או מה הפריע לך" aria-label="${n.jot ? 'רישום' : 'פתק'} ${k + 1}">${esc(n.t)}</textarea></div>`;

function segMarks(p, t) {                                         // ספקות בניקוי: קו מקווקו עדין, ובו מה שנשמע בתמלול. רק בפסקה בלי עיצוב פנימי
  const C = (P.cards || []).filter(c => c.pid === p.id && !c.st && c.e > c.s && t.slice(c.s, c.e) === c.a).sort((a, b) => a.s - b.s);
  if (!C.length || /<(?!br)/.test(p.html) || plain(p.html) !== t) return p.html;
  let o = '', at = 0; for (const c of C) { if (c.s < at) continue; o += esc(t.slice(at, c.s)) + `<span class="sgdb" title="${esc('בתמלול: ' + (c.heard || '') + (c.note ? '. ' + c.note : ''))}">${esc(c.a)}</span>`; at = c.e; }
  return o + esc(t.slice(at));
}
function renderSegs() {
  const fresh = !P.rd?.on, r = segInit(), S = segList(), i = segNo(), s = S[i], col = $('#col'), last = i === S.length - 1;
  if (panes.m === 'draft') setPanes('src');
  if (fresh) { r.on = true; save(); }
  for (const n of s.notes) if (!n.t.trim() && n.id !== notesNew) n.jot = true;   // מה שעוד לא נכתב מתחיל כרישום
  if (!s.notes.length) { const n = { id: uid(), pid: s.paras[s.paras.length - 1]?.id, i, who: 'rav', t: '', jot: true, at: Date.now() }; r.notes.push(n); s.notes.push(n); }
  const prev = i ? S[i - 1].notes.filter(n => n.t.trim()) : [];
  let meta = true;
  const text = s.paras.map(p => {
    const t = ptext(p), l = hLevel(t);
    if (l) return `<p class="h${l}" data-id="${p.id}">${esc(l === 1 ? uName(t) : hName(t))}</p>`;
    const m = meta && isMeta(t); meta = false;
    return m ? `<p class="meta">${esc(t.replace(/,?\s*https?:\S+/g, ''))}</p>` : `<p class="${p.q ? 'q' : ''}" data-id="${p.id}">${segMarks(p, t)}</p>`;
  }).join('');
  col.innerHTML = `${nowHTML(true)}<div class="sghd"><b>מקטע ${i + 1} מתוך ${S.length}</b><span>${fmt(s.w)} מילים, כ־${segMin(s.w)} דקות</span></div>
    ${prev.length ? `<section class="sgprev"><h2>מה רשמת במקטע הקודם</h2>${prev.map(n => `<p><i>${segWho(n)}:</i> ${esc(n.t)}</p>`).join('')}</section>` : ''}
    <div id="rd" class="ed rd sgtext" dir="rtl">${text}</div>
    <section class="sgstop" id="sgstop"><h2>עוצרים כאן ורושמים</h2>
      <p>שורה או שתיים, בלי לנסח. בפעם הבאה הן ייעשו פתק.</p>
      <div id="sgnotes">${s.notes.map(segNoteHTML).join('')}</div>
      <button class="btn" data-add>רישום נוסף</button>
      ${last ? `<div class="sgclaim"><h2>${isSeries(P) ? 'סיימת את השיעור' : 'סיימת לקרוא'}</h2><p>מה הטענה ${isSeries(P) ? 'של השיעור כולו' : 'של הדברים כולם'}? משפט אחד עד שלושה.</p><textarea id="sgclaim" dir="rtl" rows="3" aria-label="הטענה">${esc(r.claim || '')}</textarea></div>` : ''}
      <p class="sgwarn" id="sgwarn" role="status" hidden>עוד לא רשמת כלום על המקטע הזה. עכשיו הוא הכי טרי.</p>
      <div class="sgnav">${last ? '<span id="sgnx"></span><button class="btn" data-copy>העתקת כל הפתקים</button>' : '<button class="btn pri" data-next>למקטע הבא</button>'}${i ? '<button class="btn" data-prev>למקטע הקודם</button>' : ''}${last ? '' : '<button class="lnk" data-copy>העתקת הפתקים</button>'}</div>
    </section>`;
  applyPref(); modeBar();
  if (last) segNextLesson().then(p => { const x = $('#sgnx'); if (x && p) x.outerHTML = `<button class="btn pri" data-lesson="${p.id}" data-l="${esc('לשיעור הבא: ' + p.title)}">לשיעור הבא: ${esc(p.title)}</button>`; });
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  $$('textarea', col).forEach(t => { grow(t); t.addEventListener('input', () => {
    grow(t); if (t.id === 'sgclaim') r.claim = t.value; else { const n = r.notes.find(x => x.id === t.closest('[data-n]').dataset.n); if (n) { n.t = t.value; n.at = Date.now(); } }
    $('#sgwarn').hidden = true; const nb = $('[data-lesson],[data-next]', col); if (nb) nb.textContent = nb.dataset.l || 'למקטע הבא'; save(); segSideSoon(); }); });
  col.onclick = e => {
    if (nowClick(e, segRedraw)) return;
    const q = x => e.target.closest(x), box = q('[data-n]'), n = box && r.notes.find(x => x.id === box.dataset.n);
    if (q('[data-who]') && n) { n.who = q('[data-who]').dataset.who; $$('[data-who]', box).forEach(b => { const on = b.dataset.who === n.who; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return save(); }
    if (q('[data-rm]') && n) { const k = r.notes.indexOf(n); r.notes.splice(k, 1); save(); segRedraw(); return toast('הפתק נמחק', () => { P.rd.notes.splice(k, 0, n); save(); segRedraw(); }); }
    if (q('[data-add]')) { const x = { id: uid(), pid: s.paras[s.paras.length - 1].id, i, who: 'rav', t: '', jot: true, at: Date.now() }; r.notes.push(x); segRedraw(); $(`[data-n="${x.id}"] textarea`)?.focus(); return; }
    if (q('[data-next]')) { const w = $('#sgwarn'); if (!segDone(s) && w.hidden) { w.hidden = false; q('[data-next]').textContent = 'להמשיך בלי לרשום'; $('textarea', col)?.focus({ preventScroll: true }); return; } return segGo(i + 1); }
    if (q('[data-lesson]')) {
      const b = q('[data-lesson]'), w = $('#sgwarn'), miss = !segDone(s) ? 'עוד לא רשמת כלום על המקטע הזה. עכשיו הוא הכי טרי.' : !(r.claim || '').trim() ? 'עוד לא כתבת מה הטענה של השיעור כולו.' : '';
      if (miss && w.hidden) { w.textContent = miss; w.hidden = false; b.textContent = 'להמשיך בלי לרשום'; (segDone(s) ? $('#sgclaim') : $('textarea', col))?.focus({ preventScroll: true }); return; }
      r.done = true; r.on = true; P.updated = Date.now(); const cur = P; return DB.put(cur).then(() => segOpen(b.dataset.lesson));
    }
    if (q('[data-prev]')) return segGo(i - 1);
    if (q('[data-copy]')) return segCopy();
    if (q('[data-cut]')) return segCut(q('[data-cut]').dataset.cut);
    const p = q('.sgtext p[data-id]');                             // לחיצה על פסקה: אפשר לסיים בה את המקטע
    $('.sgcut')?.remove(); if (!p || !getSelection().isCollapsed || p.dataset.id === s.paras[s.paras.length - 1].id || /^h/.test(p.className)) return;
    p.insertAdjacentHTML('afterend', `<div class="sgcut"><button class="btn" data-cut="${p.dataset.id}">לעצור כאן ולרשום</button></div>`);
  };
}
function segRedraw() { const m = $('#main'), y = m.scrollTop; renderSegs(); renderSide(); m.scrollTop = y; }
function segCut(pid) {                                             // הזזת סוף המקטע; ההמשך עובר למקטע הבא
  const S = segList(), i = segNo(), end = S[i].paras[S[i].paras.length - 1].id, old = clone(P.rd), last = i === S.length - 1;
  P.rd.ends = S.map(s => s.paras[s.paras.length - 1].id);
  if (last) P.rd.ends.splice(i, 0, pid); else P.rd.ends[i] = pid;
  for (const n of S[i].notes) n.pid = pid;
  save(); segRedraw(); $('#sgstop').scrollIntoView({ block: 'start' });
  toast('המקטע מסתיים כאן, וההמשך עבר למקטע הבא', () => { P.rd.ends = old.ends; for (const n of P.rd.notes) if (n.pid === pid) n.pid = end; save(); segRedraw(); });
}
function segText() {
  const A = notesAll().filter(x => x.n.t.trim()), C = chainsNow(A), inC = new Set(C.flatMap(x => x.N.map(y => y.n.id))), L = [P.title, ''];
  const put = ({ n, i }) => { L.push(`${segWho(n)} (מקטע ${i + 1}): ${n.t.trim()}`); for (const l of P.rd.links || []) { const o = (l.a === n.id || l.b === n.id) && P.rd.notes.find(x => x.id === (l.a === n.id ? l.b : l.a)); if (o && o.t.trim()) L.push(`  ← קשור ל"${noteCut(o)}"${l.why ? ': ' + l.why : ''}`); } };
  if ((P.rd.claim || '').trim()) L.push('הטענה: ' + P.rd.claim.trim(), '');
  C.forEach(({ c, N }, k) => { L.push(`שרשרת ${k + 1}: ${c.claim.trim() || '(עוד בלי טענה)'}`); N.forEach(put); L.push(''); });
  const F = A.filter(x => !x.n.jot && !inC.has(x.n.id)), J = A.filter(x => x.n.jot);
  if (F.length) { if (C.length || J.length) L.push('פתקים פנויים'); F.forEach(put); L.push(''); }
  if (J.length) { L.push('רישומים'); J.forEach(put); }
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
    <ol class="sk">${S.map((s, k) => `<li><button class="sk-t${k === i ? ' here' : ''}" data-sg="${k}"${k === i ? ' aria-current="true"' : ''}><span class="nm">מקטע ${k + 1}${segDone(s) ? `<small class="sgok">${segMade(s)}</small>` : ''}</span><span class="w">${fmt(s.w)}</span></button></li>`).join('')}</ol>
    <p class="sk-help">כדי לסיים מקטע במקום אחר, לוחצים על הפסקה שבה רוצים לעצור.</p>`;
  side.onclick = e => { const b = e.target.closest('[data-sg]'); if (!b) return; if (view.mode === 'notes') { P.rd.i = +b.dataset.sg; save(); setMode('seg'); } else segGo(+b.dataset.sg); };
}

/* ---------- הפתקים: כל מה שנכתב בפרויקט, במקום אחד ----------
   בסוף מקטע נכתב רישום קצר (jot:true). בעיבוד הוא נעשה פתק, והרישום המקורי נשמר ב־n.src.
   פתקים מצטרפים לשרשרות: P.rd.chains = [{id, claim, ids:[מזהי פתקים לפי הסדר], done}]. פתק נמצא בשרשרת אחת לכל היותר.
   קשרים בין פתקים רחוקים: P.rd.links = [{a, b, why}], והקשר דו־כיווני. */
let notesNew = null;
const CH_N = 5, JOT_OLD = 3 * 36e5, SKIP_T = 12 * 36e5;            // כמה פתקים לפני טענה וכתיבה; ממתי רישום הוא "מהפעם הקודמת"; לכמה זמן "לא עכשיו"
const cntT = (n, one, many) => n === 1 ? one : `${n} ${many}`;
const noteCut = n => { const w = n.t.trim().split(/\s+/); return w.slice(0, 9).join(' ') + (w.length > 9 ? '…' : ''); };
function notesAll() { const L = []; segList().forEach((s, i) => s.notes.forEach(n => { if (n.t.trim() || n.id === notesNew) L.push({ n, i }); })); return L; }
const noteLinks = ids => (P.rd.links ||= []).filter(l => ids.has(l.a) && ids.has(l.b));
const chainOf = id => (P.rd.chains || []).find(c => c.ids.includes(id));
function chainsNow(L) {                                            // שרשרות עם הפתקים שקיימים בפועל; פתק שנמחק פשוט אינו מוצג
  const by = new Map(L.filter(x => !x.n.jot).map(x => [x.n.id, x]));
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
  const S = segList(), L = notesAll().filter(x => x.n.t.trim()), J = L.filter(x => x.n.jot), C = chainsNow(L), sk = P.rd.skip || {}, t = Date.now();
  const on = k => !(sk[k] && t - sk[k] < SKIP_T);
  const free = L.filter(x => !x.n.jot && !x.n.free && !chainOf(x.n.id));
  if (J.length && (J.length >= 6 || J.some(x => t - x.n.at > JOT_OLD)) && on('jot')) return { k: 'jot', key: 'jot', h: `לעבד ${cntT(J.length, 'רישום אחד', 'רישומים')} לפתקים`, p: 'לפני שקוראים הלאה. על כל רישום שתי שאלות: מה הוא טוען, ואת מה הוא ממשיך או סותר?', b: 'לרישומים' };
  for (const { c, N } of C) if (N.length >= CH_N && !c.claim.trim() && on('c' + c.id)) return { k: 'claim', key: 'c' + c.id, id: c.id, h: 'לכתוב מה השרשרת טוענת', p: `יש בה כבר ${N.length} פתקים. משפט אחד. אם הוא לא יוצא, אולי אלה שתי שרשרות.`, b: 'לשרשרת' };
  for (const { c, N } of C) if (N.length >= CH_N && c.claim.trim() && !c.done && on('w' + c.id)) return { k: 'write', key: 'w' + c.id, id: c.id, h: 'לכתוב עמוד', p: `מתוך השרשרת "${c.claim.trim()}". כותבים מחדש מול הפתקים, לא מעתיקים אותם.`, b: 'לטיוטה' };
  if (free.length >= CH_N && on('free')) return { k: 'free', key: 'free', h: `לחבר ${free.length} פתקים פנויים`, p: 'איזה פתק ממשיך פתק אחר? מה שלא מתחבר, משאירים פנוי בכוונה.', b: 'לפתקים הפנויים' };
  const at = S.findIndex((s, i) => i >= (P.rd.i || 0) && !segDone(s)), i = at >= 0 ? at : S.findIndex(s => !segDone(s));
  if (i >= 0) return on('read') ? { k: 'read', key: 'read', i, h: `לקרוא את מקטע ${i + 1}`, p: `כ־${cntT(segMin(S[i].w), 'דקה', 'דקות')}. בסופו רושמים שורה או שתיים.`, b: 'לקריאה' } : null;
  return on('end') ? { k: 'end', key: 'end', h: 'לסדר את השרשרות', p: 'כל המקטעים נקראו. איזו שרשרת צריכה לבוא לפני איזו, ומה עוד חסר ביניהן?', b: 'לשרשרות' } : null;
}
function nowHTML(inSeg) {
  const t = nowTask(); if (inSeg && t && t.k === 'read' && t.i === segNo()) return '';   // כבר במקום הנכון, אין מה להוסיף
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
  const el = t.k === 'jot' ? $('#ntjots') : t.k === 'free' ? $('#ntfree') : t.k === 'claim' ? $(`[data-c="${t.id}"]`) : $('.ch');
  el?.scrollIntoView({ block: 'start' }); $('textarea', el || document.body)?.focus({ preventScroll: true }); return true;
}
function toDraft() { if (innerWidth <= 640) { setMode('flow'); setPanes('draft'); } else setPanes('both'); notesGrow(); }
function notesGrow() { if (view.mode === 'notes') $$('#col textarea').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }); }
addEventListener('resize', () => { if (P) notesGrow(); });

function renderNotes() {
  const col = $('#col'), has = P.rd?.ends?.length; if (panes.m === 'draft') setPanes('src');
  const L = has ? notesAll() : [];
  if (!L.length && !(P.rd?.claim || '').trim()) {
    col.innerHTML = `<div class="nt-empty"><h2>כאן יהיו כל הפתקים של הפרויקט</h2><p>בסוף כל מקטע רושמים שורה או שתיים. כאן מעבדים את הרישומים לפתקים, ומחברים אותם לשרשרות שמהן כותבים.</p><button class="btn pri" data-start>לקריאה במקטעים</button></div>`;
    col.onclick = e => { if (e.target.closest('[data-start]')) { lastPid = null; setMode('seg'); } };
    return modeBar();
  }
  const by = new Map(L.map(x => [x.n.id, x])), K = noteLinks(new Set(by.keys())), of = id => K.filter(l => l.a === id || l.b === id);
  const J = L.filter(x => x.n.jot), C = chainsNow(L), inC = new Set(C.flatMap(x => x.N.map(y => y.n.id))), F = L.filter(x => !x.n.jot && !inC.has(x.n.id));
  const head = ({ n, i }) => `<button class="lnk" data-who title="לחיצה מחליפה">${segWho(n)}</button><button class="lnk" data-sgo="${i}">מקטע ${i + 1}</button><span class="sp"></span>`;
  const jot = x => `<article class="nt jot" data-n="${x.n.id}"><div class="nt-h">${head(x)}<button class="lnk nt-rm" data-rm>מחיקה</button></div>
    <p class="nt-src">${esc(x.n.t)}</p>
    <textarea dir="rtl" rows="1" data-draft placeholder="מה זה טוען? משפטים שלמים, כאילו למי שלא קרא" aria-label="הפתק שנולד מהרישום">${esc(x.n.draft || '')}</textarea>
    <div class="nt-b"><button class="btn pri" data-ok>לשמור כפתק</button><button class="btn" data-okc>לשמור ולצרף לשרשרת</button></div></article>`;
  const card = (x, ch) => { const n = x.n; return `<article class="nt" data-n="${n.id}"><div class="nt-h">${ch ? '<button class="nt-g" data-grip aria-label="שינוי מקום בשרשרת: גרירה, או חצים למעלה ולמטה">⠿</button>' : ''}${head(x)}${n.free && !ch ? '<span class="nt-free">נשאר פנוי</span>' : ''}<button class="ib" data-more data-pop aria-label="אפשרויות לפתק">${ic('more')}</button></div>
    <textarea dir="rtl" rows="1" data-t aria-label="פתק ממקטע ${x.i + 1}">${esc(n.t)}</textarea>
    ${of(n.id).map(l => { const o = by.get(l.a === n.id ? l.b : l.a).n; return `<div class="nt-l"><button data-to="${o.id}"><b>${esc(noteCut(o))}</b>${l.why ? `<small>${esc(l.why)}</small>` : ''}</button><button class="ib" data-un="${o.id}" aria-label="ביטול הקשר">×</button></div>`; }).join('')}
    <div class="nt-b"><button class="lnk nt-add" data-cont>להמשיך מכאן</button>${ch ? '' : '<button class="lnk nt-add" data-join>לצרף לשרשרת</button>'}</div></article>`; };
  col.innerHTML = `${nowHTML()}<div class="nt-top"><b>${L.length > J.length ? cntT(L.length - J.length, 'פתק אחד', 'פתקים') : ''}</b><span class="sp"></span><button class="lnk" data-new>פתק חדש</button><button class="lnk" data-copy>העתקת הכול</button></div>
    ${(P.rd.claim || '').trim() ? `<div class="nt-claim"><b>הטענה של הדברים כולם</b><p>${esc(P.rd.claim)}</p></div>` : ''}
    ${J.length ? `<section class="nt-sec" id="ntjots"><h2>רישומים שמחכים לעיבוד (${J.length})</h2>${J.map(jot).join('')}</section>` : ''}
    ${C.length ? `<section class="nt-sec"><h2>שרשרות (${C.length})</h2>${C.map(({ c, N }) => `<div class="ch" data-c="${c.id}"><div class="ch-h"><textarea dir="rtl" rows="1" data-claim placeholder="מה השרשרת הזאת טוענת? משפט אחד" aria-label="הטענה של השרשרת">${esc(c.claim)}</textarea><div class="ch-i"><span>${segNotesT(N.length)}</span><button class="lnk" data-write>לטיוטה</button><label><input type="checkbox" data-done${c.done ? ' checked' : ''}> נכתב ממנה</label></div></div>${N.map(x => card(x, c)).join('')}</div>`).join('')}</section>` : ''}
    ${F.length ? `<section class="nt-sec" id="ntfree"><h2>פתקים פנויים (${F.length})</h2>${F.map(x => card(x)).join('')}</section>` : ''}`;
  modeBar();
  const again = () => { const m = $('#main'), y = m.scrollTop; renderNotes(); renderSide(); m.scrollTop = y; };
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }, N = id => P.rd.notes.find(x => x.id === id);
  $$('textarea', col).forEach(t => { grow(t); t.oninput = () => {
    grow(t); if ('claim' in t.dataset) { P.rd.chains.find(c => c.id === t.closest('[data-c]').dataset.c).claim = t.value; return save(); }
    const n = N(t.closest('[data-n]').dataset.n); if (!n) return;
    if ('draft' in t.dataset) n.draft = t.value; else { n.t = t.value; n.at = Date.now(); if (n.id === notesNew && n.t.trim()) notesNew = null; } save(); }; });
  $$('[data-grip]', col).forEach(g => noteGrip(g, again));
  col.onchange = e => { if ('done' in e.target.dataset) { P.rd.chains.find(c => c.id === e.target.closest('[data-c]').dataset.c).done = e.target.checked; save(); again(); } };
  const add = (pid, i, after) => { const x = { id: uid(), pid, i, who: 'me', t: '', at: Date.now() }; notesNew = x.id; P.rd.notes.push(x); after?.(x); save(); again(); const f = $(`[data-n="${x.id}"] textarea`); f?.scrollIntoView({ block: 'center' }); f?.focus({ preventScroll: true }); };
  col.onclick = e => {
    if (nowClick(e, again)) return;
    const q = x => e.target.closest(x), id = q('[data-n]')?.dataset.n, n = id && N(id);
    if (q('[data-copy]')) return segCopy();
    if (q('[data-new]')) { const s = segList()[segNo()]; return add(s.paras[s.paras.length - 1].id, segNo()); }
    if (q('[data-write]')) return toDraft();
    if (!n) return;
    if (q('[data-sgo]')) { P.rd.i = +q('[data-sgo]').dataset.sgo; save(); return setMode('seg'); }
    if (q('[data-who]')) { n.who = n.who === 'me' ? 'rav' : 'me'; save(); q('[data-who]').textContent = segWho(n); return; }
    if (q('[data-ok]') || q('[data-okc]')) {
      const d = (n.draft || '').trim(), old = clone(n); if (d) { n.src = n.t; n.t = d; } delete n.draft; delete n.jot; n.at = Date.now(); save(); const join = q('[data-okc]'); again();
      if (join) return chainDialog(n, again); return toast(d ? 'הפתק נשמר' : 'הרישום נשמר כפתק כמו שהוא', () => { const k = P.rd.notes.indexOf(n); P.rd.notes[k] = old; save(); again(); }); }
    if (q('[data-cont]')) return add(n.pid, n.i, x => { const c = chainOf(n.id) || chainPut([n.id], null); c.ids.splice(c.ids.indexOf(n.id) + 1, 0, x.id); c.done = false; });
    if (q('[data-join]')) return chainDialog(n, again);
    if (q('[data-to]')) return noteFlash(q('[data-to]').dataset.to);
    if (q('[data-un]')) { const o = q('[data-un]').dataset.un, old = P.rd.links; P.rd.links = old.filter(l => !((l.a === id && l.b === o) || (l.b === id && l.a === o))); save(); again(); return toast('הקשר בוטל', () => { P.rd.links = old; save(); again(); }); }
    const rm = () => { const k = P.rd.notes.indexOf(n), ch = clone(P.rd.chains || []); P.rd.notes.splice(k, 1); for (const c of P.rd.chains || []) c.ids = c.ids.filter(x => x !== n.id); save(); again(); toast('נמחק', () => { P.rd.notes.splice(k, 0, n); P.rd.chains = ch; save(); again(); }); };
    if (q('[data-rm]')) return rm();
    if (q('[data-more]')) {
      const c = chainOf(id), pop = openPop(q('[data-more]'), `<div class="menu">${n.src ? `<div class="orig">${esc('הרישום המקורי: ' + n.src)}</div>` : ''}<button data-a="link">קישור לפתק במקום אחר</button>${c ? '<button data-a="move">העברה לשרשרת אחרת</button><button data-a="out">הוצאה מהשרשרת</button>' : `<button data-a="free">${n.free ? 'להחזיר לפתקים שמחכים לחיבור' : 'להשאיר פנוי בכוונה'}</button>`}<button data-a="rm" class="dz">מחיקה</button></div>`);
      pop.onclick = ev => { const a = ev.target.closest('button')?.dataset.a; if (!a) return; closePop();
        if (a === 'link') return noteLinkDialog(n, L.filter(x => !x.n.jot), again); if (a === 'move') return chainDialog(n, again); if (a === 'rm') return rm();
        if (a === 'free') { if (n.free) delete n.free; else n.free = true; }
        if (a === 'out') { c.ids = c.ids.filter(x => x !== id); P.rd.chains = P.rd.chains.filter(x => x.ids.length); }
        save(); again(); };
    }
  };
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
  const L = notesAll().filter(x => x.n.t.trim() && !x.n.jot), cur = chainOf(n.id), C = chainsNow(L).filter(x => x.c !== cur), F = L.filter(x => x.n.id !== n.id && !chainOf(x.n.id));
  if (!C.length && !F.length) return toast('עוד אין פתק אחר להתחבר אליו');
  const w = dlg(`<h2>את מה הפתק הזה ממשיך?</h2><p class="nt-q">${esc(noteCut(n))}</p>
    ${C.length ? `<b class="nt-s">שרשרת קיימת</b><div class="fl">${C.map(({ c, N }) => `<button class="fl-i" data-c="${c.id}"><span>${esc(c.claim.trim() || noteCut(N[N.length - 1].n))}<small>${segNotesT(N.length)}${c.claim.trim() ? '' : ', עוד בלי טענה. זה הפתק האחרון בה'}</small></span></button>`).join('')}</div>` : ''}
    ${F.length ? `<b class="nt-s">פתק פנוי, ויחד שרשרת חדשה</b><div class="fl">${F.map(x => `<button class="fl-i" data-o="${x.n.id}"><span>${esc(x.n.t.trim().slice(0, 160))}<small>${segWho(x.n)}, מקטע ${x.i + 1}</small></span></button>`).join('')}</div>` : ''}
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
    <div class="fl">${O.map(x => `<button class="fl-i" data-o="${x.n.id}"><span>${esc(x.n.t.trim().slice(0, 160))}<small>${segWho(x.n)}, מקטע ${x.i + 1}</small></span></button>`).join('')}</div>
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
async function segOpen(id) { await openProject(id); if (P && view.mode !== 'seg') { lastPid = null; setMode('seg'); } $('#main').scrollTop = 0; }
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
