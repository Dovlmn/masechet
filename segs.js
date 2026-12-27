/* מסכת – קריאה במקטעים: שיעור שלם, מתחילתו ועד סופו, מקטע אחרי מקטע, ובסוף כל מקטע עצירה לכתיבת פתקים.
   הטקסט של השיעור לא משתנה. הכול נשמר ב־P.rd = {on, i, ends:[מזהה הפסקה האחרונה בכל מקטע], notes:[{id,pid,who,t,at}], claim}. */
'use strict';
const SEGS_V = '2026-12-27.77';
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
const segDone = s => s.notes.some(n => n.t.trim());
const segMin = w => Math.max(1, Math.round(w / 150));
function segGo(i) { const S = segList(); P.rd.i = Math.max(0, Math.min(S.length - 1, i)); save(); $('.proj')?.classList.remove('drawer'); render(); $('#main').scrollTop = 0; }

const segWho = n => n.who === 'me' ? 'אני חושב' : 'הרב אומר';
const segNoteHTML = (n, k) => `<div class="sgnote" data-n="${n.id}"><div class="sgnh"><div class="seg" role="group" aria-label="של מי הרעיון"><button data-who="rav" class="${n.who !== 'me' ? 'on' : ''}" aria-pressed="${n.who !== 'me'}">הרב אומר</button><button data-who="me" class="${n.who === 'me' ? 'on' : ''}" aria-pressed="${n.who === 'me'}">אני חושב</button></div><span class="sp"></span>${n.t || k ? '<button class="lnk" data-rm>מחיקה</button>' : ''}</div>
  <textarea dir="rtl" rows="4" placeholder="רעיון אחד, במילים שלך, כאילו אתה מסביר לחבר" aria-label="פתק ${k + 1}">${esc(n.t)}</textarea></div>`;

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
  if (!s.notes.length) { const n = { id: uid(), pid: s.paras[s.paras.length - 1]?.id, i, who: 'rav', t: '', at: Date.now() }; r.notes.push(n); s.notes.push(n); }
  const prev = i ? S[i - 1].notes.filter(n => n.t.trim()) : [];
  let meta = true;
  const text = s.paras.map(p => {
    const t = ptext(p), l = hLevel(t);
    if (l) return `<p class="h${l}" data-id="${p.id}">${esc(l === 1 ? uName(t) : hName(t))}</p>`;
    const m = meta && isMeta(t); meta = false;
    return m ? `<p class="meta">${esc(t.replace(/,?\s*https?:\S+/g, ''))}</p>` : `<p class="${p.q ? 'q' : ''}" data-id="${p.id}">${segMarks(p, t)}</p>`;
  }).join('');
  col.innerHTML = `<div class="sghd"><b>מקטע ${i + 1} מתוך ${S.length}</b><span>${fmt(s.w)} מילים, כ־${segMin(s.w)} דקות</span></div>
    ${prev.length ? `<section class="sgprev"><h2>מה כתבת במקטע הקודם</h2>${prev.map(n => `<p><i>${segWho(n)}:</i> ${esc(n.t)}</p>`).join('')}</section>` : ''}
    <div id="rd" class="ed rd sgtext" dir="rtl">${text}</div>
    <section class="sgstop" id="sgstop"><h2>עוצרים כאן וכותבים</h2>
      <p>פתק אחד עד שלושה, 3–5 משפטים כל אחד. מה הוא אמר כאן, ומה תפס אותך או הפריע לך?</p>
      <div id="sgnotes">${s.notes.map(segNoteHTML).join('')}</div>
      <button class="btn" data-add>פתק נוסף</button>
      ${last ? `<div class="sgclaim"><h2>${isSeries(P) ? 'סיימת את השיעור' : 'סיימת לקרוא'}</h2><p>מה הטענה ${isSeries(P) ? 'של השיעור כולו' : 'של הדברים כולם'}? משפט אחד עד שלושה.</p><textarea id="sgclaim" dir="rtl" rows="3" aria-label="הטענה">${esc(r.claim || '')}</textarea></div>` : ''}
      <p class="sgwarn" id="sgwarn" role="status" hidden>עוד לא כתבת פתק למקטע הזה. עכשיו הוא הכי טרי.</p>
      <div class="sgnav">${last ? '<span id="sgnx"></span><button class="btn" data-copy>העתקת כל הפתקים</button>' : '<button class="btn pri" data-next>למקטע הבא</button>'}${i ? '<button class="btn" data-prev>למקטע הקודם</button>' : ''}${last ? '' : '<button class="lnk" data-copy>העתקת הפתקים</button>'}</div>
    </section>`;
  applyPref(); modeBar();
  if (last) segNextLesson().then(p => { const x = $('#sgnx'); if (x && p) x.outerHTML = `<button class="btn pri" data-lesson="${p.id}" data-l="${esc('לשיעור הבא: ' + p.title)}">לשיעור הבא: ${esc(p.title)}</button>`; });
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  $$('textarea', col).forEach(t => { grow(t); t.addEventListener('input', () => {
    grow(t); if (t.id === 'sgclaim') r.claim = t.value; else { const n = r.notes.find(x => x.id === t.closest('[data-n]').dataset.n); if (n) { n.t = t.value; n.at = Date.now(); } }
    $('#sgwarn').hidden = true; const nb = $('[data-lesson],[data-next]', col); if (nb) nb.textContent = nb.dataset.l || 'למקטע הבא'; save(); segSideSoon(); }); });
  col.onclick = e => {
    const q = x => e.target.closest(x), box = q('[data-n]'), n = box && r.notes.find(x => x.id === box.dataset.n);
    if (q('[data-who]') && n) { n.who = q('[data-who]').dataset.who; $$('[data-who]', box).forEach(b => { const on = b.dataset.who === n.who; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return save(); }
    if (q('[data-rm]') && n) { const k = r.notes.indexOf(n); r.notes.splice(k, 1); save(); segRedraw(); return toast('הפתק נמחק', () => { P.rd.notes.splice(k, 0, n); save(); segRedraw(); }); }
    if (q('[data-add]')) { const x = { id: uid(), pid: s.paras[s.paras.length - 1].id, i, who: 'rav', t: '', at: Date.now() }; r.notes.push(x); segRedraw(); $(`[data-n="${x.id}"] textarea`)?.focus(); return; }
    if (q('[data-next]')) { const w = $('#sgwarn'); if (!segDone(s) && w.hidden) { w.hidden = false; q('[data-next]').textContent = 'להמשיך בלי לכתוב'; $('textarea', col)?.focus({ preventScroll: true }); return; } return segGo(i + 1); }
    if (q('[data-lesson]')) {
      const b = q('[data-lesson]'), w = $('#sgwarn'), miss = !segDone(s) ? 'עוד לא כתבת פתק למקטע הזה. עכשיו הוא הכי טרי.' : !(r.claim || '').trim() ? 'עוד לא כתבת מה הטענה של השיעור כולו.' : '';
      if (miss && w.hidden) { w.textContent = miss; w.hidden = false; b.textContent = 'להמשיך בלי לכתוב'; (segDone(s) ? $('#sgclaim') : $('textarea', col))?.focus({ preventScroll: true }); return; }
      r.done = true; r.on = true; P.updated = Date.now(); const cur = P; return DB.put(cur).then(() => segOpen(b.dataset.lesson));
    }
    if (q('[data-prev]')) return segGo(i - 1);
    if (q('[data-copy]')) return segCopy();
    if (q('[data-cut]')) return segCut(q('[data-cut]').dataset.cut);
    const p = q('.sgtext p[data-id]');                             // לחיצה על פסקה: אפשר לסיים בה את המקטע
    $('.sgcut')?.remove(); if (!p || !getSelection().isCollapsed || p.dataset.id === s.paras[s.paras.length - 1].id || /^h/.test(p.className)) return;
    p.insertAdjacentHTML('afterend', `<div class="sgcut"><button class="btn" data-cut="${p.dataset.id}">לעצור כאן ולכתוב</button></div>`);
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
  const S = segList(), L = [P.title, ''];
  S.forEach((s, i) => { const N = s.notes.filter(n => n.t.trim()); if (!N.length) return; const f = s.paras.find(p => p.t === 'p' && !isMeta(ptext(p)));
    L.push(`מקטע ${i + 1} מתוך ${S.length} (מתחיל ב: "${ptext(f || s.paras[0]).trim().split(/\s+/).slice(0, 7).join(' ')}…")`); N.forEach(n => L.push(`${segWho(n)}: ${n.t.trim()}`)); L.push(''); });
  if ((P.rd.claim || '').trim()) L.push('הטענה: ' + P.rd.claim.trim());
  return L.join('\n').trim();
}
async function segCopy() {
  if (!P.rd.notes.some(n => n.t.trim()) && !(P.rd.claim || '').trim()) return toast('עוד אין פתקים בשיעור הזה');
  try { await navigator.clipboard.writeText(segText()); toast('הפתקים הועתקו'); } catch { toast('ההעתקה נכשלה. אפשר לסמן את הטקסט ולהעתיק ידנית'); }
}
let segST; const segSideSoon = () => { clearTimeout(segST); segST = setTimeout(() => P && view.mode === 'seg' && renderSide(), 500); };
function segSide(side) {                                           // בצד: רק המקטעים, בלי נושאים וטיעונים, כדי לקרוא לפני שמישהו מסכם
  const S = segList(), i = segNo();
  side.innerHTML = `<div class="sk-hd"><b>המקטעים</b><span>${S.filter(segDone).length} מתוך ${S.length} עם פתקים</span></div>
    <ol class="sk">${S.map((s, k) => `<li><button class="sk-t${k === i ? ' here' : ''}" data-sg="${k}"${k === i ? ' aria-current="true"' : ''}><span class="nm">מקטע ${k + 1}${segDone(s) ? `<small class="sgok">${(n => n === 1 ? 'פתק אחד' : n + ' פתקים')(s.notes.filter(n => n.t.trim()).length)}</small>` : ''}</span><span class="w">${fmt(s.w)}</span></button></li>`).join('')}</ol>
    <p class="sk-help">כדי לסיים מקטע במקום אחר, לוחצים על הפסקה שבה רוצים לעצור.</p>`;
  side.onclick = e => { const b = e.target.closest('[data-sg]'); if (b) segGo(+b.dataset.sg); };
}
function segCard(p) {                                              // שורה בכרטיס השיעור במסך הפתיחה
  if (!p.rd?.on || !p.rd.ends?.length) return '';
  const n = (p.rd.notes || []).filter(x => (x.t || '').trim()).length;
  return `<div class="hm-seg">מקטע ${Math.min(p.rd.i + 1, p.rd.ends.length)} מתוך ${p.rd.ends.length} · ${n === 0 ? 'עוד אין פתקים' : n === 1 ? 'פתק אחד' : n + ' פתקים'}</div>`;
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
