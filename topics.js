/* מסכת – סדרה: קריאה רצופה, חלוקה לנושאים וטיעון לכל נושא. החלוקה והטיעונים נעשים על ידי Claude; הטקסט עצמו לא משתנה.
   שלבים: 1. כל שיעור מחולק ליחידות רעיון  2. מכל היחידות של הסדרה נבנית רשימת נושאים  3. לכל נושא נכתב טיעון מתוך הפסקאות שלו.
   התוצאה ב־P.tp = {status, model, topics:[{id,name,claim}], as:{מזהה פסקה: [מזהי נושאים]}, usage}. תוצאות הביניים ברשומה __tp_… עד הסיום. */
'use strict';
const TOPICS_V = '2026-12-31.82';
const TP_BLOCK = 5000, TP_MAX = 35000;
const tpKey = id => 'tp:' + id, tpRid = id => '__tp_' + id;
const lecN = p => (p?.paras || []).filter(x => lecName(ptext(x))).length;
const isSeries = p => !!p && !p.cl && (lecN(p) > 1 || !!p.tp);      // גם שיעור אחד שיש לו שלד רעיוני מוצג לפי נושאים
const uName = t => hName(t).replace(/\s*\|\s*/, ' – ');

function tpLectures(p) {                                            // [{id,name,paras}] – בלי כותרות ובלי שורת הפרטים
  const out = []; let cur = null;
  for (const x of p.paras) {
    const t = ptext(x), l = hLevel(t);
    if (l === 1) { cur = { id: x.id, name: uName(t), paras: [] }; out.push(cur); continue; }
    if (l || !t.trim()) continue;
    if (!cur) { cur = { id: '', name: '', paras: [] }; out.push(cur); }
    if (!cur.paras.length && isMeta(t)) continue;
    cur.paras.push(x);
  }
  return out.filter(l => l.paras.length);
}
const tpWords = p => tpLectures(p).reduce((a, l) => a + l.paras.reduce((b, x) => b + pWords(x), 0), 0);

/* ---------- ההנחיות ---------- */
const TP_FAITH = `כללים קבועים:
- עובדים רק עם מה שנאמר בטקסט. לא מוסיפים ידע, מקור, דוגמה או מסקנה מבחוץ, גם אם הם נכונים.
- הטקסט הוא תמלול של שיעורים וריאיונות של רב, ולפעמים הוא גולמי ומשובש. מבינים שיבוש לפי ההקשר, ולא בונים טענה על מילה מסופקת.
- בריאיון מבחינים בין דברי הרב לדברי המראיין או בן השיח. עמדת הרב היא רק מה שהרב אמר או הסכים לו במפורש.
- עברית פשוטה ומדויקת, בלי מליצות ובלי ניסוחים שיווקיים.`;
const TP_S1 = `אתה מנתח שיעור לקראת עריכת ספר. תקבל קטע משיעור, בפסקאות ממוספרות. חלק אותו ליחידות רעיון: רצף פסקאות שעוסק במחשבה אחת.

${TP_FAITH}

הפלט: שורה לכל יחידה, לפי הסדר, ושום דבר נוסף:
מספר ראשון-מספר אחרון | משפט אחד שאומר מה נטען או נשאל שם
דוגמה למבנה: 4-9 | ...
- המשפט אומר את התוכן עצמו ("המדינה היא ...") ולא מתאר אותו ("הרב מדבר על ...").
- כל פסקה חייבת להופיע ביחידה אחת לפחות. פסקה ארוכה שיש בה שני רעיונות יכולה להופיע בשתי יחידות.
- יחידה היא בדרך כלל 150–900 מילים. לא מפצלים דוגמה מהרעיון שהיא מדגימה, ולא שאלה מתשובתה.
- פסקאות בלי תוכן רעיוני (ברכות, הצגת הדובר, הודעות, עניינים טכניים) מקבלות במקום המשפט קו: 1-2 | -`;
const TP_S2 = `אתה בונה שלד רעיוני לספר מתוך סדרת שיעורים של רב אחד. תקבל את כל יחידות הרעיון של הסדרה, לפי סדר השיעורים. קבע את הנושאים שהסדרה באמת עוסקת בהם, ושייך כל יחידה לנושא שלה.

${TP_FAITH}

איך קובעים נושאים:
- הנושאים צומחים מהחומר: שאלות וטענות שהרב חוזר אליהן ומפתח אותן. לא כופים כותרות ולא מבנה שהחומר לא נושא.
- נושא מאחד יחידות מכל השיעורים שעוסקות באותו עניין. הוא לא סיכום של שיעור אחד, אלא אם העניין נדון רק שם.
- בסדרה רגילה יש 6–14 נושאים. נושא דק מאוד מצטרף לנושא הקרוב, ונושא שתופס יותר מרבע מהחומר בדרך כלל מכיל שניים.
- סדר הנושאים הוא סדר לוגי: מה שצריך להבין קודם בא קודם, וכל נושא נשען על הקודמים לו. זה לא סדר השיעורים.
- שם הנושא הוא שאלה או טענה קצרה, עד 9 מילים, קרובה ללשון השיעורים וברורה בלי הסבר. בלי נקודתיים ובלי כותרות מליציות.
- כל יחידה משויכת לנושא אחד. לשניים רק כשהיא באמת נחוצה בשניהם. יחידה שאינה שייכת לאף נושא נכנסת תחת "# -", ולא נדחסת לנושא לא מתאים.

הפלט, ושום דבר נוסף:
# שם הנושא
u3, u4, u17
# שם הנושא הבא
u1, u9
# -
u2`;
const TP_S3 = `אתה כותב שלד לוגי לספר מתוך שיעורים של רב. תקבל נושא אחד, את רשימת כל הנושאים בשלד, ואת כל הפסקאות ששויכו לנושא. כתוב את הטיעון המגובש של הנושא: תמצית של מה שנאמר בפסקאות, בנויה כטיעון רצוף ולא כסיכום לפי סדר האמירה.

${TP_FAITH}

איך כותבים:
- 2–4 פסקאות קצרות, 120–280 מילים לפי כמות החומר. נושא דל מקבל טיעון קצר.
- פותחים בטענה או בשאלה עצמה. אחר כך ההנמקה: על מה היא נשענת, אילו הבחנות ומקורות מחזיקים אותה, ומה נובע ממנה. מקור מוזכר רק אם הוא נושא חלק מהטיעון.
- כותבים את הטיעון בגוף הדברים, בלי "הרב אומר", "בשיעור נאמר" או "הפסקאות עוסקות".
- אם בפסקאות יש מתח, הסתייגות או שתי עמדות של הרב, אומרים את זה ולא מחליקים. קפיצה לוגית שלא הוסברה בחומר לא משלימים.
- לא נכנסים לתחום של נושאים אחרים ברשימה מעבר למה שנחוץ להבנה.
- רק פסקאות רגילות: בלי כותרת, בלי רשימות, בלי הדגשות ובלי הערות.`;

/* ---------- ההרצה ---------- */
async function tpAsk(key, slot, model, system, user, parse, usage) {
  let last;
  for (let a = 0; a < 4; a++) {
    try {
      const res = await callAI({ model: AI_MODELS[model]?.id || AI_MODELS.sonnet.id, system, user, onDelta: n => { if (Clean.prog[key]) Clean.prog[key][slot] = n; tpSoon(); } });
      const u = res.usage || {}; usage.in += u.input_tokens || 0; usage.out += u.output_tokens || 0; usage.cw += u.cache_creation_input_tokens || 0; usage.cr += u.cache_read_input_tokens || 0;
      if (res.stop === 'max_tokens') throw new Error('התשובה נקטעה באמצע');
      return parse(res.text);
    } catch (e) { if (e instanceof Fatal) throw e; if (e.fatal) throw new Fatal('הבקשה נדחתה: ' + e.fatal); last = e; await new Promise(r => setTimeout(r, 2000 * (a + 1) ** 2)); }
  }
  throw last;
}
async function tpPool(n, skip, fn) {
  let i = 0, bad = null;
  await Promise.all(Array.from({ length: CONC }, async () => { while (!bad && i < n) { const k = i++; if (skip(k)) continue; try { await fn(k); } catch (e) { bad = e; } } }));
  if (bad) throw bad;
}
function tpParseUnits(text, pids) {
  const out = [], seen = new Set();
  for (const l of text.split('\n')) {
    const m = l.match(/^\s*\[?(\d+)\]?(?:\s*[-–—]\s*\[?(\d+)\]?)?\s*\|\s*(.+)$/); if (!m) continue;
    const a = +m[1], b = +(m[2] || m[1]); if (a < 1 || b > pids.length || a > b) continue;
    for (let i = a; i <= b; i++) seen.add(i);
    const t = m[3].trim(); out.push({ p: pids.slice(a - 1, b), t: /^[-–—]+$/.test(t) ? '' : t });
  }
  if (seen.size < pids.length * .85) throw new Error('החלוקה לא כיסתה את כל הפסקאות');
  return out;
}
function tpParseTopics(text, n) {
  const topics = [], seen = new Set(); let cur = null;
  for (const l of text.split('\n')) {
    const h = l.match(/^\s*#+\s*(.+)$/);
    if (h) { const name = h[1].trim().replace(/^\d+[.)]\s*/, ''); cur = { name: /^[-–—]+$/.test(name) ? '' : name, u: [] }; topics.push(cur); continue; }
    if (cur) for (const m of l.matchAll(/u(\d+)/g)) { const k = +m[1]; if (k >= 1 && k <= n) { cur.u.push(k - 1); seen.add(k); } }
  }
  if (seen.size < n * .9) throw new Error('חלק מהיחידות לא שויכו');
  const T = topics.filter(t => t.name && t.u.length); if (!T.length) throw new Error('לא התקבלו נושאים');
  return T;
}
function tpHeir(p, drop) {                                          // ניקוי שיעור אחרי החלוקה: כל פסקה נקייה יורשת את הנושאים של הגולמית הקרובה לה
  if (!p.tp) return () => {};
  const bag = x => new Set(words(ptext(x)).map(nrm).filter(w => w.length > 2)), raw = p.paras.filter(x => drop.has(x.id) && p.tp.as[x.id]).map(x => ({ as: p.tp.as[x.id], w: bag(x), n: pWords(x) }));
  let c = 0; for (const r of raw) { r.at = c + r.n / 2; c += r.n; } const total = c || 1;
  return add => {
    const all = add.reduce((a, x) => a + pWords(x), 0) || 1; let d = 0;
    for (const x of add) {
      const n = pWords(x), at = (d + n / 2) / all, w = bag(x); d += n; let best = null, bs = -1;
      for (const r of raw) { let k = 0; for (const q of w) if (r.w.has(q)) k++; const s = k / Math.sqrt(w.size + 1) - Math.abs(r.at / total - at) * 6; if (s > bs || !best) { bs = s; best = r; } }
      if (best) p.tp.as[x.id] = [...best.as];
    }
    for (const id of drop) delete p.tp.as[id];
  };
}
async function tpStart(model, claimsOnly) {
  syncEd(); const id = P.id, blocks = [];
  tpLectures(P).forEach((l, li) => { let cur = null, n = 0; for (const x of l.paras) { const w = pWords(x); if (!cur || n + w > TP_BLOCK) { cur = { l: li, name: l.name, p: [] }; blocks.push(cur); n = 0; } cur.p.push(x.id); n += w; } });
  await DB.put({ id: tpRid(id), title: '', updated: Date.now(), model, blocks, units: {}, claims: {}, topics: null, usage: { in: 0, out: 0, cw: 0, cr: 0 } });
  if (claimsOnly) {                                                  // החלוקה קיימת; חסרים רק הטיעונים
    const r = await DB.get(tpRid(id)); r.only = true; r.topics = tpData().T.map(t => ({ id: t.id, name: t.name, p: t.rows.map(x => x.p.id), u: [] })).filter(t => t.p.length); await DB.put(r);
  }
  P.tpj = { status: 'run', dev: DEV_ID, only: !!claimsOnly };        // החלוקה הקודמת נשארת עד שהחדשה מוכנה
  await save(true); requestPersist(); tpDraw(); runTopics(id);
}
async function runTopics(id) {
  const key = tpKey(id); if (Clean.running.has(key)) return; Clean.running.add(key); Clean.prog[key] = {};
  const put = fn => lecPutP(id, fn).then(tpDraw); let rec;
  try {
    rec = await lecRec2(tpRid(id)); if (!rec?.blocks) throw new Error('נתוני החלוקה עוד לא הגיעו למכשיר הזה');
    await put(p => { p.tpj = { status: 'run', dev: DEV_ID, only: !!rec.only }; });
    const txt = new Map((await peek(id)).paras.map(x => [x.id, ptext(x)])), wd = pid => words(txt.get(pid) || '').length;
    const keep = async () => { rec.updated = Date.now(); await DB.put(clone(rec)); }, info = Clean.prog[key];
    const B = rec.blocks; info.step = 1; info.n = B.length; info.k = () => Object.keys(rec.units).length;
    if (!rec.only) await tpPool(B.length, k => rec.units[k], async k => {
      const b = B[k], body = b.p.map((pid, i) => `[${i + 1}] ${txt.get(pid) || '(נמחק)'}`).join('\n');
      rec.units[k] = await tpAsk(key, 'a' + k, rec.model, TP_S1, `השיעור: ${b.name}\n\n${body}`, t => tpParseUnits(t, b.p), rec.usage); await keep(); tpSoon();
    });
    const U = rec.only ? [] : B.flatMap((b, k) => rec.units[k].map(u => ({ ...u, name: b.name }))).filter(u => u.t);
    if (!rec.only && !U.length) throw new Error('לא נמצא בטקסט תוכן לחלוקה');
    info.step = 2; tpDraw();
    if (!rec.topics) {
      let last = '', list = ''; U.forEach((u, i) => { if (u.name !== last) { list += `\n${u.name}\n`; last = u.name; } list += `u${i + 1} (${u.p.reduce((a, x) => a + wd(x), 0)} מילים): ${u.t}\n`; });
      const T = await tpAsk(key, 'b', rec.model, TP_S2, `שם הסדרה: ${(await peek(id)).title}\n${list}`, t => tpParseTopics(t, U.length), rec.usage);
      const pos = new Map((await peek(id)).paras.map((x, i) => [x.id, i]));
      rec.topics = T.map(t => ({ id: uid(), name: t.name, p: [...new Set(t.u.flatMap(k => U[k].p))].filter(x => pos.has(x)).sort((a, b) => pos.get(a) - pos.get(b)), u: t.u })).filter(t => t.p.length); await keep();
    }
    const T = rec.topics; info.step = 3; info.n = T.length; info.k = () => Object.keys(rec.claims).length; tpDraw();
    const lec = new Map(); for (const b of B) for (const x of b.p) lec.set(x, b.name);
    await tpPool(T.length, k => rec.claims[k], async k => {
      const t = T[k]; let body = '', last = '', n = 0; const rest = [];
      for (const x of t.p) { n += wd(x); if (n > TP_MAX && !rec.only) { rest.push(x); continue; } const l = lec.get(x); if (l !== last) { body += `\n== ${l} ==\n`; last = l; } body += (txt.get(x) || '') + '\n'; }
      if (rest.length) { const R = new Set(rest); body += '\n== תמצית יתר החומר של הנושא ==\n' + t.u.map(i => U[i]).filter(u => u.p.some(x => R.has(x))).map(u => u.t).join('\n'); }
      rec.claims[k] = await tpAsk(key, 'c' + k, rec.model, TP_S3, `הנושא: ${t.name}\n\nכל הנושאים בשלד, לפי הסדר:\n${T.map((x, i) => `${i + 1}. ${x.name}`).join('\n')}\n\nהפסקאות ששויכו לנושא:\n${body}`,
        s => { const c = s.trim().split(/\n+/).map(x => x.replace(/\*\*/g, '').replace(/^#+\s*/, '').trim()).filter(Boolean); if (words(c.join(' ')).length < 15) throw new Error('תשובה ריקה'); return c; }, rec.usage); await keep(); tpSoon();
    });
    const as = {}; for (const b of B) for (const x of b.p) as[x] = []; for (const t of T) for (const x of t.p) (as[x] ||= []).push(t.id);
    await put(p => { p.tp = { model: rec.model, at: Date.now(), topics: T.map((t, k) => ({ id: t.id, name: t.name, claim: rec.claims[k] })), as, usage: rec.usage }; delete p.tpj; });
    await DB.del(tpRid(id)); if (P?.id === id) { renderSide(); if (view.mode === 'topics') { view.topic = null; render(); } } toast('החלוקה לנושאים והטיעונים מוכנים');
  } catch (e) {
    console.error(e); await put(p => { p.tpj = { status: 'err', dev: DEV_ID, msg: e.message, only: !!rec?.only }; }); toast(e.message);
  } finally { Clean.running.delete(key); delete Clean.prog[key]; tpDraw(); }
}
const lecRec2 = async rid => await DB.get(rid) || (Sync.key ? await Sync.fetchOne(rid).catch(() => null) : null);
async function resumeTopics() { for (const p of await DB.all()) if (p.tpj?.status === 'run' && p.tpj.dev === DEV_ID) runTopics(p.id); }

function tpDialog(only) {
  syncEd(); const W = tpWords(P), L = tpLectures(P);
  if (W < 300) { toast('אין מספיק טקסט לחלוקה'); return; }
  if ([...Clean.running].some(k => k.startsWith(P.id + ':'))) { toast('שיעור בסדרה מתנקה עכשיו. מחלקים לנושאים אחרי שיסיים'); return; }
  const raw = L.filter(l => P.lec?.[l.id]?.status !== 'done').length;
  const d = dlg(`<h2>${only ? 'כתיבת הטיעונים' : P.tp ? 'חלוקה מחדש לנושאים' : 'חלוקה לנושאים'}</h2><label for="tmodel">מודל</label><select id="tmodel">${Object.entries(AI_MODELS).reverse().map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</select>
    <p class="tmhelp">${L.length} שיעורים, ${fmt(W)} מילים, <span id="tcost"></span>. ${only ? 'החלוקה לנושאים נשארת כמו שהיא. Claude קורא את הפסקאות של כל נושא וכותב מהן טיעון מגובש.' : 'Claude קורא את כל הסדרה, קובע נושאים, משייך אליהם את הפסקאות וכותב טיעון לכל נושא. הטקסט עצמו לא משתנה.'}${P.tp && !only ? ' החלוקה הקיימת תוחלף כשהחדשה תהיה מוכנה.' : ''}</p>
    ${raw ? `<p class="tpwarn">${raw === L.length ? 'השיעורים עוד לא נוקו.' : raw === 1 ? 'שיעור אחד עוד לא נוקה.' : `${raw} שיעורים עוד לא נוקו.`} ${only ? 'אפשר לכתוב את הטיעונים גם מהטקסט הגולמי. החלוקה עצמה תישמר גם אחרי ניקוי.' : 'החלוקה תישמר גם אחרי ניקוי, אבל מטקסט נקי היא מדויקת יותר.'}</p>` : ''}
    <div class="row"><button class="btn pri" id="tgo">${only ? 'לכתוב' : 'לחלק לנושאים'}</button><button class="btn" id="tno">ביטול</button></div>`);
  const cst = () => { const pr = AI_MODELS[$('#tmodel', d).value].price; const c = only ? (W * 3.6 * 1.1 * pr[0] + tpData().T.length * 900 * pr[1]) / 1e6 : (W * 3.6 * 2.3 * pr[0] + (W * .6 + 10000) * pr[1]) / 1e6; $('#tcost', d).textContent = `בסביבות $${c.toFixed(1)}`; };
  cst(); $('#tmodel', d).onchange = cst; $('#tno', d).onclick = closeDlg;
  $('#tgo', d).onclick = () => { const m = $('#tmodel', d).value; closeDlg(); if (!Sync.key) { toast('כדי לחלק לנושאים צריך לחבר סנכרון'); syncDialog(); return; } tpStart(m, only); };
}

/* ---------- התצוגות: עריכה | קריאה | נושאים ---------- */
let lastPid = null, lastRead = 'flow', lastTopic = null;
const sideOpen = () => { const s = $('#side'); return !!s && getComputedStyle(s).position !== 'fixed'; };   // במחשב עמודת הצד תמיד פתוחה
function tpNorm() {                                                 // כשהנושאים בעמודת הצד אין צורך במסך רשימה: נפתח נושא
  if (view.mode === 'read' || view.mode === 'flow') lastRead = view.mode;
  if (view.mode !== 'topics' || !P.tp) return;
  if (!view.topic && sideOpen()) { const T = tpData().T; view.topic = (T.find(x => x.id === lastTopic) || T[0])?.id || null; }
  if (view.topic) lastTopic = view.topic;
}
function tpAct(e) {
  const tp = e.target.closest('[data-tp]')?.dataset.tp; if (!tp) return false;
  if (tp === 'new') tpDialog(); if (tp === 'claims') tpDialog(true); if (tp === 'word') exportLogic(); if (tp === 'go') { if (!Sync.key) syncDialog(); else runTopics(P.id); }
  if (tp === 'claim') { const id = e.target.closest('[data-sec]')?.dataset.sec; LS.set('tpClaim', !LS.get('tpClaim', true)); render(); if (id) secTo(id); }
  return true;
}
function topPid() {                                                 // הפסקה שבראש המסך
  const m = $('#main')?.getBoundingClientRect(); if (!m) return null;
  for (const b of $$('#ed > p[data-id], #rd > p[data-id]')) if (b.getBoundingClientRect().bottom > m.top + 90) return b.dataset.id;
  return null;
}
function rowTo(pid) {
  const b = pid && $(`#col p[data-id="${pid}"]`), m = $('#main'); if (!b) return;
  m.scrollTop += b.getBoundingClientRect().top - m.getBoundingClientRect().top - 70; lastPid = pid;
}
function secTo(id) {                                                 // גלילה לנושא בתוך הרצף
  const s = $(`#col [data-sec="${id}"]`), m = $('#main'); if (!s) return false;
  m.scrollTop += s.getBoundingClientRect().top - m.getBoundingClientRect().top - 52; view.topic = lastTopic = id; secMark(); return true;
}
const secMark = () => $$('#side [data-topic]').forEach(b => b.classList.toggle('here', b.dataset.topic === view.topic));
let secT; document.addEventListener('scroll', e => {               // הנושא המסומן בצד הוא זה שקוראים עכשיו
  if (e.target.id !== 'main' || view.mode !== 'topics' || !view.topic || secT) return;
  secT = requestAnimationFrame(() => {
    secT = 0; const m = $('#main'); if (!m || view.mode !== 'topics' || !view.topic) return; const top = m.getBoundingClientRect().top + 160; let cur = null;
    for (const s of $$('#col [data-sec]')) { if (s.getBoundingClientRect().top > top) break; cur = s.dataset.sec; }
    if (cur && cur !== view.topic) { view.topic = lastTopic = cur; secMark(); $('#side .here[data-topic]')?.scrollIntoView({ block: 'nearest' }); }
  });
}, true);
function setMode(mode, pid, topic) {
  if (mode === 'seg') { const s = segList()[segNo()]; pid = pid || s?.paras[0]?.id; mode = 'read'; }   // קריאה במקטעים היא עכשיו העורך עצמו, עם קווי העצירה
  if (mode === 'topics' && view.mode === 'topics' && topic && secTo(topic)) { $('.proj')?.classList.remove('drawer'); return; }
  syncEd(); if (view.mode !== 'topics') lastPid = topPid() || lastPid;
  view = { mode, topic: topic ?? null }; $('.proj')?.classList.remove('drawer'); closePop();
  render(); $('#main').scrollTop = 0;
  if (mode === 'notes') return;
  if (mode === 'topics') { if (view.topic) secTo(view.topic); } else if (pid || lastPid) rowTo(pid || lastPid);
}
function modeBar() {                                                // קריאה (המקור המקורי) / מקטעים (העורך) / נושאים בסדרה
  const nb = $('#pnotes'); if (nb && P) { const k = (P.rd?.notes || []).filter(n => (n.t || '').trim()).length; nb.classList.toggle('on', view.mode === 'notes'); $('#pncnt').textContent = k ? k : ''; }
  const col = $('#col'); if (!col || !P) return; $('#modes')?.remove();
  if (view.mode === 'topic') return;
  const ser = isSeries(P), M = [['flow', 'קריאה'], ['read', 'מקטעים']]; if (ser && !sideOpen()) M.push(['topics', 'נושאים']);
  const m = document.createElement('div'); m.id = 'modes'; m.className = 'modes';
  m.innerHTML = `<div class="seg" role="group" aria-label="תצוגה">${M.map(([k, n]) => `<button data-v="${k}" class="${view.mode === k ? 'on' : ''}" aria-pressed="${view.mode === k}">${n}</button>`).join('')}</div>`;
  m.onclick = e => { const k = e.target.closest('[data-v]')?.dataset.v; if (k && (k !== view.mode || view.topic)) setMode(k); };
  col.prepend(m); tpWide();
}
function tpWide() { const c = $('#col'); c?.classList.toggle('two', view.mode === 'topics' && !!$('.tpclaim') && $('#main').clientWidth >= 860); }
addEventListener('resize', () => { if (P && $('#modes') && isSeries(P)) { const n = !!$('#modes [data-v="topics"]'); if (n === sideOpen()) render(); else tpWide(); } });
function renderFlow() {                                             // קריאה: המקור המקורי, כפי שנוצר או יצא מהניקוי. לא ניתן לעריכה
  const O = (P.original || []).filter(o => plain(o.html || '').trim());
  const row = o => { const tx = plain(o.html), l = o.t === 'h' ? Math.min(2, o.lvl || 1) : hLevel(tx);
    if (l) return `<p class="h${l}">${esc(o.t === 'h' ? tx : (l === 1 ? uName(tx) : hName(tx)))}</p>`;
    return isMeta(tx) ? `<p class="meta">${esc(tx.replace(/,?\s*https?:\S+/g, ''))}</p>` : `<p>${o.html}</p>`; };
  $('#col').innerHTML = `<div class="orig-h">${O.length ? 'המקור כפי שהיה בהתחלה, לקריאה בלבד. השינויים שעשית נמצאים ב"מקטעים".' : 'לשיעור הזה לא נשמר מקור מקורי. מוצג הטקסט הנוכחי, לקריאה בלבד.'}</div>
    <div id="rd" class="ed rd orig" dir="rtl">${O.length ? O.map(row).join('') : P.paras.filter(p => !p.del).map(p => row({ t: 'p', html: p.html })).join('')}</div>`;
  $('#col').onclick = null; applyPref(); modeBar();
}
function tpData() {                                                 // נושאים עם הפסקאות שלהם לפי הסדר בסדרה
  const by = new Map(P.tp.topics.map(t => [t.id, { ...t, rows: [], w: 0, lecs: [] }])), rest = { id: '-', name: 'פסקאות שלא שויכו', claim: null, rows: [], w: 0, lecs: [] }; let fresh = 0, i = 0;
  for (const l of tpLectures(P)) for (const p of l.paras) {
    i++; const as = P.tp.as[p.id]; if (!as) fresh++;
    for (const t of as?.length ? as.map(x => by.get(x)).filter(Boolean) : [rest]) { t.rows.push({ p, l, i }); t.w += pWords(p); if (!t.lecs.includes(l)) t.lecs.push(l); }
  }
  return { T: [...by.values()].filter(t => t.rows.length), rest, fresh };
}
const lecNo = l => l.name.match(/^שיעור\s+(\d+)/)?.[1] || l.name;
const tpFrom = t => lecN(P) < 2 ? `${fmt(t.w)} מילים` : `${t.lecs.length === 1 ? 'שיעור' : 'שיעורים'} ${t.lecs.map(lecNo).join(', ')} · ${fmt(t.w)} מילים`;
function tpStatus() {
  const j = P.tpj; if (!j) return '';
  const key = tpKey(P.id), pr = Clean.prog[key];
  if (Clean.running.has(key)) {
    const s = pr?.step || 1, k = pr?.k ? pr.k() : 0;
    return `<div class="clrow"><span class="spin"></span><b>${['', 'קורא את השיעורים', 'קובע נושאים ומשייך', 'כותב את הטיעונים'][s]}…</b><span>${j.only ? '' : `שלב ${s} מתוך 3`}${s !== 2 && pr?.n ? ` ${j.only ? '' : '· '}${k} מתוך ${pr.n}` : ''}</span></div>`;
  }
  return `<div class="clrow"><b>${j.status === 'run' && j.dev !== DEV_ID ? 'החלוקה רצה במכשיר אחר' : 'החלוקה נעצרה'}</b><span>${esc(j.msg || '')}</span><button class="btn pri" data-tp="go">להמשיך</button></div>`;
}
function renderTopics() {
  const col = $('#col'), st = tpStatus(), box = `<div class="clbar" id="tpst"${st ? '' : ' hidden'}>${st}</div>`;
  if (!P.tp) {
    col.innerHTML = `${box}${st ? '' : `<div class="tpempty"><h1>עוד אין חלוקה לנושאים</h1><p>Claude קורא את כל השיעורים בסדרה, קובע את הנושאים שלה, משייך אליהם את הפסקאות וכותב לכל נושא טיעון מגובש. השיעורים עצמם נשארים כסדרם.</p><button class="btn pri" data-tp="new">לחלק לנושאים</button></div>`}`;
  } else {
    const D = tpData();
    if (!view.topic) {
      col.innerHTML = `${box}<div class="tphd"><h1>הנושאים</h1>${D.T.every(x => x.claim) ? '<button class="btn pri" data-tp="word">ייצוא השלד ל־Word</button>' : st ? '' : '<button class="btn pri" data-tp="claims">כתיבת הטיעונים</button>'}</div>
        ${D.T.every(x => x.claim) || st ? '' : '<p class="tpnote">הפסקאות כבר מחולקות לנושאים. כדי לייצא שלד לוגי צריך עוד לכתוב טיעון לכל נושא.</p>'}
        ${D.fresh ? `<p class="tpwarn">${D.fresh} פסקאות נוספו או נוקו אחרי החלוקה, ולכן אינן משויכות.</p>` : ''}
        <ol class="tplist">${D.T.map((x, i) => `<li><button data-topic="${x.id}"><i>${i + 1}</i><span><b>${esc(x.name)}</b><small>${tpFrom(x)}</small></span></button></li>`).join('')}${D.rest.rows.length ? `<li class="rest"><button data-topic="-"><i></i><span><b>${D.rest.name}</b><small>${tpFrom(D.rest)}</small></span></button></li>` : ''}</ol>
        <p class="tpfoot">${st ? '' : '<button class="lnk" data-tp="new">חלוקה מחדש</button>'}<span>${P.tp.usage ? costLine(P.tp).replace('הניקוי', 'החלוקה והטיעונים') : ''}</span></p>`;
    } else {
      const show = LS.get('tpClaim', true), sec = (t, k) => {          // כל הנושאים ברצף אחד; הטיעון של כל נושא מלווה את הפסקאות שלו
        let last = null, li = -9, body = '';
        for (const r of t.rows) {
          if (r.l !== last) body += lecN(P) < 2 ? '' : `<button class="tplec" data-at="${r.p.id}" title="למקום בשיעור">${esc(r.l.name)}</button>`;
          else if (r.i !== li + 1) body += '<div class="tpgap" aria-hidden="true">· · ·</div>';
          body += `<p class="${r.p.q ? 'q' : ''}" data-id="${r.p.id}">${r.p.html}</p>`; last = r.l; li = r.i;
        }
        const on = t.claim && show;
        return `<section class="tpgrid" data-sec="${t.id}"><div class="tphd one"><h1>${k >= 0 ? k + 1 + '. ' : ''}${esc(t.name)}</h1><small>${tpFrom(t)}${t.claim && !on ? ' · <button class="lnk" data-tp="claim">הצגת הטיעון</button>' : ''}</small></div>
          ${on ? `<aside class="tpclaim" aria-label="הטיעון"><h2>הטיעון<button class="lnk" data-tp="claim">הסתרה</button></h2>${t.claim.map(c => `<p>${esc(c)}</p>`).join('')}</aside>` : ''}
          <div class="tptext"><div class="ed rd" dir="rtl">${body}</div></div></section>`;
      };
      col.innerHTML = `${box}${P.tp.thesis ? `<p class="tpthesis">${esc(P.tp.thesis)}</p>` : ''}${D.T.map(sec).join('')}${D.rest.rows.length ? sec(D.rest, -1) : ''}`;
    }
  }
  applyPref(); modeBar();
  col.onclick = e => {
    if (tpAct(e)) return; const to = e.target.closest('[data-topic]'), at = e.target.closest('[data-at]')?.dataset.at;
    if (to) setMode('topics', null, to.dataset.topic || null);
    if (at) setMode(lastRead, at);
  };
}
let tpT; function tpSoon() { if (!tpT) tpT = setTimeout(() => { tpT = null; tpDraw(); }, 400); }
function tpDraw() {
  if (!P) return; const h = tpStatus(), put = el => { el.hidden = !h; if (el._h !== h) { el.innerHTML = h; el._h = h; } };
  const sd = $('#tpsts'); if (sd) put(sd);
  if (view.mode !== 'topics') return;
  const el = $('#tpst'); if (!el || (!P.tp && $('.tpempty'))) return render();
  put(el);
}
function sideTopics() {                                             // רשימת הנושאים בעמודת הצד, במקום השלד
  const st = tpStatus(), box = `<div class="clbar tpsts" id="tpsts"${st ? '' : ' hidden'}>${st}</div>`;
  if (!P.tp) return `<div class="sk-hd"><b>הנושאים</b></div>${box}${st ? '' : '<button class="btn sk-back" data-tp="new">חלוקה לנושאים</button>'}`;
  const D = tpData(), on = id => view.mode === 'topics' && view.topic === id ? ' here' : '', full = D.T.every(x => x.claim);
  const row = (t, i) => `<li><button class="sk-t${on(t.id)}" data-topic="${t.id}"><span class="nm">${i ? i + '. ' : ''}${esc(t.name)}</span><span class="w">${fmt(t.w)}</span></button></li>`;
  return `<div class="sk-hd"><b>הנושאים</b>${full ? '<button class="lnk" data-tp="word">ייצוא שלד ל־Word</button>' : ''}</div>${box}
    <ol class="sk">${D.T.map((t, i) => row(t, i + 1)).join('')}${D.rest.rows.length ? row(D.rest, 0).replace('<li>', '<li class="pre">') : ''}</ol>
    <div class="sk-act">${full || st ? '' : '<button class="lnk" data-tp="claims">כתיבת הטיעונים (בתשלום)</button>'}${st ? '' : '<button class="lnk" data-tp="new">חלוקה מחדש (בתשלום)</button>'}</div>
    ${view.mode === 'topics' ? `<button class="btn sk-back" data-order>${lecN(P) < 2 ? 'לשיעור כסדרו' : 'לשיעורים כסדרם'}</button>` : ''}`;
}

/* ---------- ייצוא: שלד לוגי ---------- */
function exportLogic() {
  if (!P.tp) { toast('קודם מחלקים לנושאים'); return; }
  if (!tpData().T.every(t => t.claim)) { setMode('topics'); tpDialog(true); return; }
  syncEd(); FN = { n: 1, notes: {} };
  const D = docx, run = (text, o = {}) => new D.TextRun({ text, rightToLeft: true, ...o }), out = [];
  out.push(new D.Paragraph({ style: 'Title', bidirectional: true, spacing: { line: 480, after: 60 }, children: [run(P.title)] }), new D.Paragraph({ bidirectional: true, spacing: { after: 240 }, children: [run('שלד לוגי', { size: 28, color: '666666' })] }));
  if (P.tp.thesis) out.push(new D.Paragraph({ bidirectional: true, spacing: { after: 200 }, children: [run(P.tp.thesis, { bold: true })] }));
  tpData().T.forEach((t, i) => {
    out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, bidirectional: true, keepNext: true, children: [run(`${i + 1}. ${t.name}`)] }));
    for (const c of t.claim) out.push(new D.Paragraph({ bidirectional: true, children: [run(c)] }));
    out.push(new D.Paragraph({ bidirectional: true, children: [run(tpFrom(t), { color: '888888', size: 18 })] }));
  });
  exportDoc(out, makeCommenter().comments, 'שלד לוגי');
}
