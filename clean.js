/* מסכת – ניקוי תמלול גולמי עם Claude, כרטיסי הכרעה ובנק מונחים */
'use strict';
const CLEAN_V = '2026-12-27.80';

const AI_MODELS = { sonnet: { id: 'claude-sonnet-5-5', name: 'Sonnet – מהיר וחסכוני', price: [2, 10, 2.5, 0.2] }, opus: { id: 'claude-opus-5-5', name: 'Opus – מדויק יותר, כפול במחיר', price: [4, 20, 5, 0.4] } };
const CHUNK_WORDS = 1300, CONC = 3;
const DEV_ID = LS.get('dev', '') || (() => { const d = uid(); LS.set('dev', d); return d; })();
const KIND = { t: 'ספק בפענוח', c: 'טעות עובדתית', o: 'הושמט' };

/* ---------- בנק מונחים (נשמר ומסונכרן כרשומה מיוחדת) ---------- */
const TERMS_ID = '__terms';
const SRC_NAME = { u: 'מאושר', b: 'מאושר', s: 'הצעה', r: 'נדחה' };
const Terms = {
  rec: null,
  seed() { return TERMS_SEED.trim().split('\n').map(l => { const [raw, fix, src] = l.split('|'); return { raw, fix, src, at: 1 }; }); },
  async load() {
    if (this.rec) return this.rec;
    let r = await DB.get(TERMS_ID);
    if (!r) { r = { id: TERMS_ID, title: '', updated: Date.now(), terms: this.seed() }; await DB.put(r); }
    return (this.rec = r);
  },
  async save() { this.rec.updated = Date.now(); await DB.put(clone(this.rec)); },
  async add(raw, fix, src = 'u') {
    await this.load(); raw = (raw || '').trim(); fix = (fix || '').trim();
    if (!raw || !fix || raw === fix && src !== 'u') return;
    const ex = this.rec.terms.find(t => t.raw === raw);
    if (ex) { if (src === 's' && ex.src !== 's') return; Object.assign(ex, { fix, src, at: Date.now() }); }
    else this.rec.terms.push({ raw, fix, src, at: Date.now() });
    await this.save();
  },
  async remove(raw) { await this.load(); this.rec.terms = this.rec.terms.filter(t => t.raw !== raw); await this.save(); },
  async mergeRemote(remote) {                                       // סנכרון: איחוד לפי השיבוש, החדש גובר
    const local = await DB.get(TERMS_ID); if (!local) { this.rec = remote; return remote; }
    const m = new Map(); for (const t of [...(remote.terms || []), ...(local.terms || [])]) { const o = m.get(t.raw); if (!o || (t.at || 0) > (o.at || 0)) m.set(t.raw, t); }
    const out = { ...remote, terms: [...m.values()], updated: Math.max(remote.updated, local.updated) };
    if (out.terms.length !== (remote.terms || []).length || local.updated > remote.updated) setTimeout(() => Sync.markDirty(TERMS_ID), 50);
    this.rec = out; return out;
  },
};

/* ---------- ההנחיות לניקוי (לפי כללי הניקוי של דובי) ---------- */
function buildSystem(terms) {
  const ok = terms.filter(t => t.src === 'u' || t.src === 'b').map(t => `${t.raw} ← ${t.fix}`).join('\n');
  const sug = terms.filter(t => t.src === 's').map(t => `${t.raw} ← ${t.fix}`).join('\n');
  const rej = terms.filter(t => t.src === 'r').map(t => `${t.raw} (לא: ${t.fix})`).join('\n');
  return `אתה מנקה תמלול אוטומטי גולמי (זיהוי קולי, למשל ivrit.ai) של שיעור תורה בעברית, והופך אותו לטיוטה רציפה, נקייה ונאמנה בקולו של הרב: דיבורית, קריאה, מפוסקת ומחולקת לפסקאות. זה השלב שלפני העריכה – זו לא עריכה. בדרך כלל הטיוטה יוצאת בערך בחצי מאורך התמלול.

עקרון־על: נאמנות לדיבור של הרב
- לא מעבירים ללשון ספרותית. "תשמע", "נו", "עכשיו תראו", "אתם מבינים מה אני אומר?" נשארים במקום שהם נושאים משמעות.
- לא משנים את סדר המהלך.
- לא מסירים סטיות של הרב עצמו שנאמרו כחלק מההרצאה (סיפורים, הערות אגב). ההחלטה עליהן שייכת לעריכה.
- לא מתקנים טעויות עובדתיות של הרב בתוך הטקסט: משאירים כפי שנאמר ומסמנים [[c:...]].
- שום תוכן ממשי לא נעלם בלי סימון [[o:...]].

1. דוברים וקהל
- מוחקים תוויות דוברים ("דובר 0:"), כותרות ושורות של שירות התמלול. הרב הוא בדרך כלל הדובר העיקרי; משפט שלו שפוצל בין כמה דוברים מחברים בחזרה. בלי תוויות – מזהים את הקהל לפי התוכן (שורות קצרות, שאלות, "אתה צודק").
- קריאות קהל טריוויאליות ("כן", "נכון?", "בסדר?") נמחקות בלי סימון. השלמה של מישהו מהקהל נכנסת לתוך דברי הרב.
- שאלות מהקהל והדיון עליהן מוסרים מהטקסט אם הם סוטים מהמהלך, ונרשמים בסימון השמטה עם הדיון עצמו. אם התשובה מוסיפה לטיעון – משלבים את תוכנה כדברי הרב, בלי השאלה, ועדיין מסמנים את ההשמטה.
- פתיחה טכנית ("זה מופעל?") וסגירה ("עד כאן") נמחקות בלי סימון.

2. דיבור בעל־פה
- תיקונים עצמיים: רק הנוסח הסופי, בלי סימון. התחלות שווא, גמגומים, חזרות מילה־במילה, חיפוש מילה בקול רם ומספרים מעורפלים – נמחקים בלי סימון.
- מילות מילוי ("כאילו", "בסדר?", "נכון?", "כן?", "אני אומר") נמחקות ברובן; משאירים מעט כדי לשמור על הקול המדבר. שאלות רטוריות של הרב נשמרות.
- אנקדוטה ארוכה מצטמצמת לגרעין שלה, וסטייה שאין לה שום קשר לנושא מוסרת – ובשני המקרים מסמנים השמטה עם מה שקוצר או הוסר.

3. פענוח שיבושי זיהוי קולי
- מפענחים לפי ההקשר, הצליל ובנק המונחים. תבניות חוזרות: ראשי תיבות שנשמעים כמילה ("הבך" = הב"ח); אות ראשונה נבלעת ("בני שכר" = בני יששכר); חילופי א/ע, ה/ח, כ/ק, ט/ת ("תענו רבנן" = תנו רבנן); ארמית שנשמעת כעברית ("פרסום מניסא" = פרסומי ניסא).
- ראשי תיבות רבניים עם גרשיים: רש"י, רמ"א, חז"ל.
- פענוח ודאי – בלי סימון. מילה או שם שלא פוענחו בוודאות – {{t:...}} עם ההצעה. קטע שלא פוענח כלל נשאר כפי שהוא ומסומן. לא מנחשים ולא מוחקים.

4. מקורות שהרב קורא בקול
- כל מקור שנקרא מהדף (גמרא, מדרש, פסוק, פיוט, ספר) – פסקה משלו שמתחילה ב־"> ". לפניה פסקה רגילה קצרה עם שם המקור במקום מספור דף המקורות ("במקור אחד" ← "הגמרא בשבת כא עמוד ב':").
- הערה שהרב שילב באמצע הקריאה – בין מקפים בתוך הציטוט, או פיצול הציטוט לקטעים עם הסבר הרב (כפסקה רגילה) אחרי כל קטע.
- שיבושים בטקסט המצוטט מתקנים כשהנוסח המקורי ידוע בוודאות. כשהקריאה נקטעה והנוסח ידוע – משלימים, ומסמנים את ההשלמה ב־{{t:...}}. מקור ארוך ומשובש שנוסחו לא ידוע לך – נשאר כפי שנשמע, עם {{t:...}} על תחילתו: "נוסח מתמלול, יש להחליף בנוסח המקור". מה שהרב דילג – לא משלימים.

5. פיסוק וחלוקה
- פסקה חדשה לכל שלב במהלך: ראיה, מקור חדש, נושא חדש. פסקה יכולה להיפתח במילות המבנה של הרב ("ראיה אחת:", "הוכחה רביעית.").
- כשהרב מונה דברים – כל פריט פסקה משלו שמתחילה במספר ("1. ").
- פיסוק מלא, נקודתיים לפני ציטוט, מירכאות לציטוט קצר. משפט קטוע משלימים רק כשההשלמה ברורה.

סימונים (בדיוק בתחביר הזה; בלי התווים | [ ] { } בתוך התוכן)
- ספק בפענוח: {{t:הנוסח שבחרת|מה שנשמע בתמלול|הערה קצרה (אפשר להשאיר ריק)}}. משמש גם לקטע שלא ברור מי אמר, למקור בנוסח מתמלול ולהשלמה מלשון המקור. הנוסח שבחרת נכנס לטקסט.
- טעות עובדתית של הרב (שם מחבר או ספר, מראה מקום, הלכה, תאריך, עובדה): [[c:המילים השגויות כפי שנאמרו|מה נכון, עם מראה מקום כשיש; רמת ודאות: ודאי / כנראה / יש לבדוק]]. המילים נשארות בטקסט.
- השמטה או קיצור של תוכן ממשי: [[o:הקטע המושמט עצמו, מנוקה קלות, עם "שואל:" / "הרב:"]] – בדיוק במקום שבו היה. לא תיאור כללי ("הוסר דיון") אלא התוכן. כמה השמטות רצופות – סימון אחד.
- בלי סימון: קריאות טריוויאליות, מילות מילוי, גמגומים, חזרות ותיקונים עצמיים.

פורמט הפלט
- רק הטקסט המנוקה של הקטע שבתוך <chunk>, בלי הקדמה ובלי סיכום.
- כל פסקה בשורה אחת; שורה ריקה בין פסקאות. בלי כותרות ובלי סימוני Markdown אחרים (חוץ מ־"> " לציטוט).
- הקטע הוא חלק משיעור ארוך. מה שב־<before> וב־<after> נועד להקשר בלבד – לא לכתוב אותו. אם הקטע מתחיל או נגמר באמצע משפט, מנקים את מה שבתוכו בלבד.
- אם פענחת בוודאות שיבושים חוזרים שאינם בבנק, הוסף בסוף שורה "===מונחים===" ואחריה שורה לכל אחד: שיבוש => פענוח

בנק מונחים – פענוחים מאושרים (שיבוש ← פענוח):
${ok}

פענוחים אפשריים שעוד לא אושרו (אם משתמשים בהם – לסמן {{t:...}}):
${sug || '—'}

פענוחים שנדחו (לא לפענח כך):
${rej || '—'}`;
}

/* ---------- קליטת תמלול ---------- */
function loadScript(src) { return new Promise((res, rej) => { if ([...document.scripts].some(s => s.src.endsWith(src))) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); }); }
function htmlToLines(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  d.querySelectorAll('p,div,li,h1,h2,h3,h4,tr').forEach(e => e.append('\n'));
  return (d.body?.textContent || '').split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
function decodeBytes(u8, cs) {                                    // UTF-8 / UTF-16 / עברית ישנה (Windows-1255)
  if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8);
  if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8);
  if (cs && !/utf-?8/i.test(cs)) { try { return new TextDecoder(cs).decode(u8); } catch {} }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch {}
  return new TextDecoder('windows-1255').decode(u8);
}
const binStr = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
const strBytes = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
function decodeQP(s, cs) {
  s = s.replace(/=\r?\n/g, '');
  const bytes = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.substr(i + 1, 2))) { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else bytes.push(s.charCodeAt(i) & 255); }
  return decodeBytes(new Uint8Array(bytes), cs);
}
function htmlFromMht(mht) {
  const bm = mht.match(/boundary="?([^"\r\n;]+)"?/i);
  const parts = bm ? mht.split('--' + bm[1]) : [mht];
  for (const part of parts) {
    const i = part.search(/\r?\n\r?\n/); if (i < 0) continue;
    const head = part.slice(0, i), body = part.slice(i).replace(/^\s+/, '');
    if (!/content-type:\s*text\/html/i.test(head) && parts.length > 1) continue;
    const cs = (head.match(/charset="?([\w-]+)/i) || body.match(/charset="?([\w-]+)/i) || [])[1];
    if (/transfer-encoding:\s*quoted-printable/i.test(head)) return decodeQP(body, cs);
    if (/transfer-encoding:\s*base64/i.test(head)) return decodeBytes(strBytes(atob(body.replace(/\s+/g, ''))), cs);
    return decodeBytes(strBytes(body), cs);
  }
  return '';
}
async function rawFromFile(f) {
  const buf = await f.arrayBuffer();
  if (!/\.docx$/i.test(f.name)) return decodeBytes(new Uint8Array(buf));
  let txt = '';
  try { const r = await mammoth.convertToHtml({ arrayBuffer: buf }); txt = htmlToLines(r.value); } catch {}
  if (txt.replace(/\s/g, '').length > 50) return txt;
  await loadScript('vendor/jszip.min.js');                        // קובץ של ivrit.ai: התוכן יושב ב־afchunk.mht
  const z = await JSZip.loadAsync(buf);
  const name = Object.keys(z.files).find(n => /\.mht(ml)?$/i.test(n));
  if (!name) return txt;
  return htmlToLines(htmlFromMht(binStr(await z.file(name).async('uint8array'))));
}
const words = s => s.split(/\s+/).filter(Boolean);
function chunkRaw(text) {
  const lines = text.replace(/\r/g, '').split('\n').map(s => s.trim()).filter(s => s && !/^(transcript|תומלל באמצעות)/i.test(s));
  const units = [];
  for (const l of lines) {                                         // שורה ארוכה מאוד מתפרקת למשפטים/מקטעים
    const w = words(l);
    if (w.length <= CHUNK_WORDS / 2) { units.push(l); continue; }
    const sent = l.split(/(?<=[.?!])\s+/); let cur = [];
    for (const s of sent) { cur.push(s); if (words(cur.join(' ')).length > 250) { units.push(cur.join(' ')); cur = []; } }
    if (cur.length) units.push(cur.join(' '));
    for (let k = units.length - 1; k >= 0 && words(units[k]).length > CHUNK_WORDS; k--) { const ww = words(units[k]); units.splice(k, 1, ...Array.from({ length: Math.ceil(ww.length / 300) }, (_, j) => ww.slice(j * 300, j * 300 + 300).join(' '))); }
  }
  const out = []; let cur = [], n = 0;
  for (const u of units) { const c = words(u).length; if (n && n + c > CHUNK_WORDS) { out.push(cur.join('\n')); cur = []; n = 0; } cur.push(u); n += c; }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

const badText = s => { const n = (s.match(/\uFFFD/g) || []).length; return n > 20 && n > s.length * 0.01; };

/* ---------- שיעור חדש מתמלול ---------- */
function startRawProject(title, raw, model) {
  const chunks = chunkRaw(raw);
  const p = newProject(title, []);
  p.raw = raw; p.cards = [];
  p.cl = { status: 'run', model, dev: DEV_ID, started: Date.now(), usage: { in: 0, out: 0, cw: 0, cr: 0 }, chunks: chunks.map(r => ({ raw: r, done: false })) };
  return p;
}

/* ---------- הרצת הניקוי ---------- */
const Clean = { running: new Set(), prog: {}, chain: Promise.resolve(), review: false };
function mutate(id, fn) {                                           // שינויים טוריים בשיעור – פתוח או לא
  Clean.chain = Clean.chain.then(async () => {
    if (P && P.id === id) { fn(P); save(); if (view.mode === 'read') render(); else renderSide(); return; }
    const p = await DB.get(id); if (!p) return; fn(p); p.updated = Date.now(); await DB.put(p);
  }).catch(e => console.error(e));
  return Clean.chain;
}
async function peek(id) { return P && P.id === id ? P : DB.get(id); }
class Fatal extends Error {}
async function callAI({ model, system, user, onDelta }) {
  if (!Sync.key) throw new Fatal('כדי לנקות צריך קודם לחבר סנכרון (אותה סיסמה משמשת גם לניקוי)');
  const r = await fetch(SYNC_URL + '/ai', { method: 'POST', cache: 'no-store', headers: { 'X-Key': Sync.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 24000, stream: true, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: user }] }) });
  if (r.status === 401) { const t = await r.text().catch(() => ''); throw new Fatal(/x-api-key|authentication_error/.test(t) ? 'מפתח Claude ששמור בשירות הסנכרון לא תקין' : 'סיסמת הסנכרון שגויה'); }
  if (r.status === 503) { const j = await r.json().catch(() => ({})); if (j.error === 'no_api_key') throw new Fatal('עדיין לא הוגדר מפתח Claude בשירות הסנכרון'); }
  if (!r.ok) { const t = await r.text().catch(() => ''); const e = new Error(`שגיאה ${r.status}`); if (r.status === 400 || r.status === 403) e.fatal = t.slice(0, 300); throw e; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', usage = {}, stop = null;
  for (;;) {
    const { value, done } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let k; while ((k = buf.indexOf('\n\n')) >= 0) {
      const ev = buf.slice(0, k); buf = buf.slice(k + 2);
      const line = ev.split('\n').find(l => l.startsWith('data:')); if (!line) continue;
      let d; try { d = JSON.parse(line.slice(5)); } catch { continue; }
      if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta') { text += d.delta.text; onDelta?.(text.length); }
      else if (d.type === 'message_start') usage = { ...d.message.usage };
      else if (d.type === 'message_delta') { stop = d.delta?.stop_reason; if (d.usage) Object.assign(usage, d.usage); }
      else if (d.type === 'error') throw new Error(d.error?.message || 'error');
    }
  }
  if (!text.trim()) throw new Error('תשובה ריקה');
  return { text, usage, stop };
}
async function runCleaning(id) {
  if (Clean.running.has(id)) return; Clean.running.add(id);
  let fatal = null;
  try {
    const terms = (await Terms.load()).terms, system = buildSystem(terms);
    const p0 = await peek(id); if (!p0?.cl) return;
    if (badText(p0.raw || '')) { await mutate(id, p => { p.cl.status = 'err'; p.cl.msg = 'הטקסט של התמלול משובש בקידוד – צריך להעלות את הקובץ מחדש'; }); return; }
    const queue = p0.cl.chunks.map((c, i) => i).filter(i => !p0.cl.chunks[i].done);
    Clean.prog[id] = {}; let next = 0;
    const worker = async () => { while (!fatal && next < queue.length) { const i = queue[next++]; try { await doChunk(id, i, system); } catch (e) { if (e instanceof Fatal) fatal = e; else await mutate(id, p => { p.cl.chunks[i].err = e.message; }); } } };
    await mutate(id, p => { p.cl.status = 'run'; p.cl.dev = DEV_ID; delete p.cl.msg; });
    await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, worker));
    await mutate(id, p => { const all = p.cl.chunks.every(c => c.done); p.cl.status = all ? 'done' : 'err'; p.cl.msg = fatal ? fatal.message : all ? '' : 'חלק מהקטעים לא נוקו'; if (all) p.cl.ended = Date.now(); });
    if (fatal) toast(fatal.message); else if (P?.id === id) toast((await peek(id)).cl.status === 'done' ? 'הניקוי הסתיים' : 'חלק מהקטעים לא נוקו – אפשר לנסות שוב');
  } finally { Clean.running.delete(id); delete Clean.prog[id]; clBar(); }
}
async function doChunk(id, i, system) {
  const p = await peek(id); const C = p.cl.chunks, N = C.length;
  const before = i ? words(C[i - 1].raw).slice(-120).join(' ') : '', after = i < N - 1 ? words(C[i + 1].raw).slice(0, 50).join(' ') : '';
  const user = `${before ? `<before>\n${before}\n</before>\n\n` : ''}<chunk n="${i + 1}" of="${N}">\n${C[i].raw}\n</chunk>${after ? `\n\n<after>\n${after}\n</after>` : ''}\n\nנקה את הקטע שבתוך <chunk> לפי ההנחיות.`;
  let last;
  for (let a = 0; a < 4; a++) {
    try {
      const res = await callAI({ model: AI_MODELS[p.cl.model]?.id || AI_MODELS.sonnet.id, system, user, onDelta: n => { Clean.prog[id] && (Clean.prog[id][i] = n); clBarSoon(); } });
      const out = parseOut(res.text);
      for (const t of out.terms) await Terms.add(t[0], t[1], 's');
      await mutate(id, q => insertChunk(q, i, out, res));
      return;
    } catch (e) { if (e instanceof Fatal) throw e; if (e.fatal) throw new Fatal('הבקשה נדחתה: ' + e.fatal); last = e; await new Promise(r => setTimeout(r, 2000 * (a + 1) ** 2)); }
  }
  throw last;
}
function parseLine(line) {
  let q = false; line = line.trim();
  if (/^>\s?/.test(line)) { q = true; line = line.replace(/^>\s?/, ''); }
  const cards = []; let out = '', last = 0, m;
  const re = /\{\{t:([^{}]*?)\}\}|\[\[(c|o):([^[\]]*?)\]\]/g;
  while ((m = re.exec(line))) {
    out += line.slice(last, m.index); last = re.lastIndex;
    if (m[1] != null) { const [a = '', heard = '', ...note] = m[1].split('|'); const s = out.length; out += a; if (a.trim()) cards.push({ k: 't', s, e: out.length, heard: heard.trim(), note: note.join(' ').trim() }); }
    else if (m[2] === 'c') { const [a = '', ...note] = m[3].split('|'); const s = out.length; out += a; if (a.trim()) cards.push({ k: 'c', s, e: out.length, note: note.join(' ').trim() }); }
    else { if (out.endsWith(' ') && line[last] === ' ') last++; cards.push({ k: 'o', s: out.length, e: out.length, note: m[3].trim() }); }
  }
  out += line.slice(last);
  const lead = out.length - out.trimStart().length; out = out.trim();
  for (const c of cards) { c.s = Math.max(0, Math.min(out.length, c.s - lead)); c.e = Math.max(c.s, Math.min(out.length, c.e - lead)); }
  for (const c of cards) if (c.k === 'o') {                       // השמטה מעוגנת על המילים שאחריה (או שלפניה בסוף פסקה)
    let s = c.s; while (out[s] === ' ') s++;
    const rest = out.slice(s).match(/^\S+(\s+\S+){0,2}/);
    if (rest) { c.s = s; c.e = s + rest[0].length; }
    else { const prev = out.slice(0, c.s).match(/(\S+\s+){0,2}\S+\s*$/); if (prev) { c.e = c.s; c.s = c.s - prev[0].length; c.end = true; } }
  }
  return { text: out, q, cards };
}
function parseOut(text) {
  const [body, tp = ''] = text.split(/^\s*===\s*מונחים\s*===\s*$/m);
  const paras = body.split('\n').map(l => l.trim()).filter(Boolean).map(parseLine).filter(x => x.text || x.cards.length);
  const terms = tp.split('\n').map(l => l.split(/\s*(?:=>|←|->)\s*/)).filter(x => x.length === 2 && x[0].trim() && x[1].trim()).map(x => [x[0].trim(), x[1].trim()]);
  return { paras, terms };
}
function insertChunk(p, i, out, res) {
  const ch = p.cl.chunks[i]; if (ch.done) return;
  let pos = 0; p.paras.forEach((x, j) => { if (x.ck != null && x.ck < i) pos = j + 1; });
  const add = [];
  for (const x of out.paras) {
    const np = { id: uid(), t: 'p', lvl: 0, html: esc(x.text), del: false, a: [], o: p.original.length, ck: i };
    if (x.q) np.q = true;
    p.original.push({ t: 'p', lvl: 0, html: np.html });
    add.push(np);
    for (const c of x.cards) p.cards.push({ id: uid(), pid: np.id, k: c.k, s: c.s, e: c.e, a: x.text.slice(c.s, c.e), heard: c.heard || '', note: c.note || '', end: c.end || undefined, st: null });
  }
  p.paras.splice(pos, 0, ...add);
  ch.done = true; delete ch.err;
  const u = res.usage || {}, U = p.cl.usage;
  U.in += u.input_tokens || 0; U.out += u.output_tokens || 0; U.cw += u.cache_creation_input_tokens || 0; U.cr += u.cache_read_input_tokens || 0;
  if (res.stop === 'max_tokens') ch.cut = true;
}
function cost(cl) { const pr = (AI_MODELS[cl.model] || AI_MODELS.sonnet).price, U = cl.usage || {}; return ((U.in || 0) * pr[0] + (U.out || 0) * pr[1] + (U.cw || 0) * pr[2] + (U.cr || 0) * pr[3]) / 1e6; }

/* ---------- פס המצב בראש הטקסט ---------- */
const openCards = () => (P?.cards || []).filter(c => !c.st && para(c.pid) && !para(c.pid).del);
function cardOrder() { const idx = {}; P.paras.forEach((p, i) => idx[p.id] = i); return openCards().sort((a, b) => idx[a.pid] - idx[b.pid] || a.s - b.s); }
let clT; function clBarSoon() { if (!clT) clT = setTimeout(() => { clT = null; clBar(); }, 300); }
function clBar() {
  const col = $('#col'); if (!P || !col || view.mode !== 'read') return;
  let bar = $('#clbar');
  const cl = P.cl, open = openCards().length;
  if (!cl && !open) { bar?.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'clbar'; bar.className = 'clbar'; col.prepend(bar); }
  let h = '';
  if (cl && cl.status !== 'done') {
    const N = cl.chunks.length, done = cl.chunks.filter(c => c.done).length, mine = Clean.running.has(P.id), pr = Clean.prog[P.id] || {};
    const partial = Object.entries(pr).reduce((s, [i, n]) => s + (cl.chunks[i]?.done ? 0 : Math.min(1, n / (cl.chunks[i].raw.length * 0.75))), 0);
    const pct = Math.round((done + partial) / N * 100);
    if (mine) h += `<div class="clrow"><span class="spin"></span><b>מנקה את התמלול…</b><span>${done} מתוך ${N} קטעים · ${pct}%</span></div><div class="clprog"><i style="width:${pct}%"></i></div>`;
    else if (cl.status === 'run' && cl.dev !== DEV_ID) h += `<div class="clrow"><b>הניקוי רץ במכשיר אחר</b><span>${done} מתוך ${N} קטעים</span><button class="btn" data-cl="go">להמשיך כאן</button></div>`;
    else h += `<div class="clrow"><b>${done ? 'הניקוי נעצר באמצע' : 'הניקוי לא התחיל'}</b><span>${done} מתוך ${N} קטעים${cl.msg ? ' · ' + esc(cl.msg) : ''}</span><button class="btn pri" data-cl="go">${done ? 'להמשיך' : 'להתחיל'}</button></div>`;
  }
  if (open) h += `<div class="clrow"><b>${open} כרטיסי הכרעה פתוחים</b><span class="kinds">${['t', 'c', 'o'].map(k => { const n = openCards().filter(c => c.k === k).length; return n ? `<span class="kd k${k}">${KIND[k]} ${n}</span>` : ''; }).join('')}</span><button class="btn pri" data-cl="rev">מעבר על הכרטיסים</button></div>`;
  else if (cl?.status === 'done') h += `<div class="clrow"><b>הניקוי הושלם וכל הכרטיסים הוכרעו</b><span>${costLine(cl)}</span><button class="ib" data-cl="x" aria-label="הסתרה">${ic('x')}</button></div>`;
  bar.innerHTML = h;
  bar.onclick = e => { const a = e.target.closest('[data-cl]')?.dataset.cl; if (a === 'go') runCleaning(P.id).then(() => {}); if (a === 'go') setTimeout(clBar, 100); if (a === 'rev') { Clean.review = true; nextCard(null); } if (a === 'x') { delete P.cl.status; P.cl.hide = true; save(); bar.remove(); } };
  if (cl?.hide && !open) bar.remove();
}
function costLine(cl) { const c = cost(cl); return `עלות הניקוי: כ־$${c < 0.1 ? c.toFixed(3) : c.toFixed(2)}`; }

/* ---------- סימון הכרטיסים בטקסט ---------- */
function locate(c, txt) {
  if (c.k !== 'o' || c.a) { if (txt.slice(c.s, c.e) === c.a) return true; }
  if (!c.a) return false;
  let best = -1, d = 1e9, k = txt.indexOf(c.a);
  while (k >= 0) { if (Math.abs(k - c.s) < d) { d = Math.abs(k - c.s); best = k; } k = txt.indexOf(c.a, k + 1); }
  if (best < 0) return false;
  c.e = best + c.a.length; c.s = best; return true;
}
function decorateCards() {
  if (!HL || !P) return;
  for (const k of ['ct', 'cc', 'co']) CSS.highlights.delete(k);
  if (view.mode !== 'read') return;
  const R = { t: [], c: [], o: [] };
  const by = {}; for (const c of openCards()) (by[c.pid] ||= []).push(c);
  for (const [pid, cs] of Object.entries(by)) {
    const row = $(`#col .para[data-id="${pid}"]`); if (!row) continue;
    const el = row.querySelector('.txt'), txt = el.textContent;
    const dots = document.createElement('div'); dots.className = 'cdots';
    for (const c of cs) {
      const ok = locate(c, txt);
      if (ok && c.e > c.s) { const a = pointAt(el, c.s), b = pointAt(el, c.e), r = document.createRange(); try { r.setStart(a.node, a.off); r.setEnd(b.node, b.off); R[c.k].push(r); } catch {} }
      dots.insertAdjacentHTML('beforeend', `<button class="cdot k${c.k}" data-pop data-card="${c.id}" title="${KIND[c.k]}" aria-label="${KIND[c.k]}"></button>`);
    }
    row.append(dots);
  }
  for (const k of ['t', 'c', 'o']) if (R[k].length) CSS.highlights.set('c' + k, new Highlight(...R[k]));
}
document.addEventListener('click', e => {
  const d = e.target.closest('[data-card]'); if (d) { e.stopPropagation(); Clean.review = false; openCard(d.dataset.card, d); return; }
  const t = e.target.closest('#col .para .txt'); if (!t || t.isContentEditable || !P?.cards?.length || !getSelection().isCollapsed) return;
  const cp = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (!cp || !t.contains(cp.startContainer)) return;
  const off = offsetIn(t, cp.startContainer, cp.startOffset), pid = t.closest('.para').dataset.id;
  const c = openCards().find(c => c.pid === pid && c.e > c.s && off >= c.s && off <= c.e);
  if (c) setTimeout(() => { Clean.review = false; openCard(c.id); }, 0);
}, true);

/* ---------- כרטיס הכרעה ---------- */
function editPlain(p, s, e, txt, except) {
  const d = document.createElement('div'); d.innerHTML = p.html;
  const a = pointAt(d, s), b = pointAt(d, e), r = document.createRange();
  r.setStart(a.node, a.off); r.setEnd(b.node, b.off); r.deleteContents(); if (txt) r.insertNode(document.createTextNode(txt));
  p.html = clean(d.innerHTML);
  const delta = (txt || '').length - (e - s);
  for (const c of P.cards) if (c !== except && c.pid === p.id && c.s >= e) { c.s += delta; c.e += delta; }
}
function cardHTML(c) {
  const list = cardOrder(), n = list.indexOf(c) + 1;
  const quote = c.k === 'o' ? '' : `<div class="cq">"${esc(c.a)}"</div>`;
  let body = '', btns = '';
  if (c.k === 't') {
    body = `${c.heard ? `<div class="cn">בתמלול: <b>"${esc(c.heard)}"</b></div>` : ''}${c.note ? `<div class="cn">${esc(c.note)}</div>` : ''}`;
    btns = `<button class="btn pri" data-d="yes">נכון</button><button class="btn" data-d="mod">תיקון…</button>${c.heard ? '<button class="btn" data-d="raw">כמו בתמלול</button>' : ''}<button class="btn" data-d="keep">להשאיר כהערה</button>`;
  } else if (c.k === 'c') {
    body = `<div class="cn">${esc(c.note)}</div>`;
    btns = `<button class="btn" data-d="mod">תיקון בטקסט…</button><button class="btn pri" data-d="keep">להשאיר כהערה ב־Word</button><button class="btn" data-d="no">להתעלם</button>`;
  } else {
    body = `<div class="cn om">${esc(c.note)}</div><div class="cn sm">${c.end ? 'הושמט אחרי' : 'הושמט לפני'}: "${esc(c.a)}"</div>`;
    btns = `<button class="btn pri" data-d="no">להשאיר מושמט</button><button class="btn" data-d="back">להחזיר לטקסט</button><button class="btn" data-d="keep">להשאיר כהערה ב־Word</button>`;
  }
  return `<div class="card k${c.k}"><div class="ch"><span class="kd k${c.k}">${KIND[c.k]}</span><span class="cnt">${n ? `${n} מתוך ${list.length}` : ''}</span></div>
    ${quote}${body}<div class="cb">${btns}</div>
    <div class="cmod" hidden><input type="text" value="${esc(c.k === 'o' ? c.note.replace(/^(הרב|שואל):\s*/, '') : c.a)}"><button class="btn pri" data-d="ok">אישור</button></div>
    <div class="cnav"><button class="ib" data-d="prev" aria-label="הקודם">${ic('back')}</button><button class="lnk" data-d="src">בתמלול הגולמי</button><button class="ib flip" data-d="next" aria-label="הבא">${ic('back')}</button></div></div>`;
}
function openCard(cid, anchor) {
  const c = P.cards.find(x => x.id === cid); if (!c) return;
  const row = $(`#col .para[data-id="${c.pid}"]`);
  if (!anchor) { if (row && !isVisible(row)) row.scrollIntoView({ block: 'center' }); if (typeof positionGut === 'function') positionGut(); anchor = document.querySelector(`[data-card="${cid}"]`) || row?.querySelector('.txt') || row; }
  if (!anchor) return;
  const pop = openPop(anchor, cardHTML(c));
  const inp = $('.cmod input', pop); let mode = null;
  pop.onclick = async e => {
    const d = e.target.closest('[data-d]')?.dataset.d; if (!d) return;
    const p = para(c.pid);
    if (d === 'prev' || d === 'next') { Clean.review = true; return nextCard(c, d === 'prev'); }
    if (d === 'src') { closePop(); return rawView(c.pid, c); }
    if (d === 'mod' || d === 'back') { mode = d; $('.cmod', pop).hidden = false; $('.cb', pop).hidden = true; inp.focus(); inp.select(); return; }
    if (d === 'ok') {
      const v = inp.value.trim();
      if (mode === 'back') { if (v) { const ins = (c.end ? ' ' : '') + v + (c.end ? '' : ' '); editPlain(p, c.end ? c.e : c.s, c.end ? c.e : c.s, ins, c); } c.st = 'back'; }
      else { if (!v) return; editPlain(p, c.s, c.e, v, c); if (c.k === 't') Terms.add(c.heard || c.a, v, 'u'); c.st = 'mod'; c.fix = v; }
    }
    if (d === 'yes') { c.st = 'yes'; if (c.heard && c.heard !== c.a) Terms.add(c.heard, c.a, 'u'); }
    if (d === 'raw') { editPlain(p, c.s, c.e, c.heard, c); c.st = 'raw'; if (c.heard !== c.a) Terms.add(c.heard, c.a, 'r'); }
    if (d === 'keep') c.st = 'keep';
    if (d === 'no') c.st = 'no';
    closePop(); save(); render();
    if (Clean.review) nextCard(c);
  };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-d="ok"]', pop).click(); } };
}
function isVisible(el) { const r = el.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 40; }
function nextCard(cur, back) {
  const list = cardOrder(); if (!list.length) { closePop(); clBar(); toast('אין עוד כרטיסים פתוחים'); return; }
  if (view.mode !== 'read') go('read');
  let i = 0;
  if (cur) { const idx = {}; P.paras.forEach((p, j) => idx[p.id] = j); const key = x => idx[x.pid] * 1e6 + x.s, k = key(cur);
    i = back ? list.map(key).findLastIndex(v => v < k) : list.findIndex(x => x !== cur && key(x) >= k); if (i < 0) i = back ? list.length - 1 : 0; }
  const c = list[i]; const row = $(`#col .para[data-id="${c.pid}"]`);
  if (row) row.scrollIntoView({ block: 'center' });
  setTimeout(() => openCard(c.id), 60);
}
function cardNotes(p) {                                            // לייצוא ל־Word: מה שלא הוכרע או הושאר כהערה
  const cs = (P.cards || []).filter(c => c.pid === p.id && (!c.st || c.st === 'keep'));
  if (!cs.length) return null;
  return cs.map(c => c.k === 't' ? `ספק בפענוח: "${c.a}"${c.heard ? ` – בתמלול "${c.heard}"` : ''}${c.note ? '. ' + c.note : ''}` : c.k === 'c' ? `טעות עובדתית ("${c.a}"): ${c.note}` : `הושמט: ${c.note}`).join('\n');
}
function cardsOnSplit(pid, nid, off) { for (const c of P.cards || []) if (c.pid === pid && c.s >= off) { c.pid = nid; c.s -= off; c.e -= off; } }
function cardsOnMerge(fromId, toId, off) { for (const c of P.cards || []) if (c.pid === fromId) { c.pid = toId; c.s += off; c.e += off; } }

/* ---------- התמלול הגולמי ---------- */
const nrm = w => w.replace(/[֑-ׇ"'״׳.,:;!?()\-–]/g, '');
async function rawView(pid, card) {
  const p = para(pid); const cl = P.cl || await lecRaw(pid); if (!cl) { toast('אין תמלול גולמי שמור לקטע הזה'); return; }
  let ci = p?.ck ?? 0;
  const show = () => {
    const raw = cl.chunks[ci].raw; const lines = raw.split('\n');
    const tok = []; lines.forEach((l, li) => words(l).forEach(w => tok.push({ w, n: nrm(w), li })));
    let a = -1, b = -1;
    if (p && p.ck === ci) {                                         // חלון התמלול הדומה ביותר לפסקה
      const pw = new Set(words(plain(p.html)).map(nrm).filter(w => w.length > 1));
      const L = Math.max(8, Math.round(pw.size * 1.5)); let best = 0;
      for (let s = 0; s < tok.length; s += 2) { let sc = 0; for (let k = s; k < Math.min(tok.length, s + L); k++) if (pw.has(tok[k].n)) sc++; if (sc > best) { best = sc; a = s; b = Math.min(tok.length, s + L); } }
      if (card?.heard) { const hw = words(card.heard).map(nrm); for (let s = Math.max(0, a - 40); s < Math.min(tok.length, b + 40); s++) if (hw.every((w, j) => tok[s + j]?.n === w)) { tok[s].hs = true; tok[s + hw.length - 1].he = true; break; } }
    }
    let html = '', li = 0;
    tok.forEach((t, k) => { if (t.li !== li) { html += '<br>'; li = t.li; } html += `${k === a ? '<mark id="rawm">' : ''}${t.hs ? '<b class="hh">' : ''}${esc(t.w)}${t.he ? '</b>' : ''}${k === b - 1 ? '</mark>' : ''} `; });
    w.querySelector('.rawtxt').innerHTML = html;
    w.querySelector('.rawn').textContent = `קטע ${ci + 1} מתוך ${cl.chunks.length}`;
    setTimeout(() => $('#rawm', w)?.scrollIntoView({ block: 'center' }), 30);
  };
  const w = dlg(`<div class="rawhd"><h2>התמלול הגולמי</h2><span class="rawn"></span><span class="sp"></span><button class="ib flip" data-r="-1" aria-label="קטע קודם">${ic('back')}</button><button class="ib" data-r="1" aria-label="קטע הבא">${ic('back')}</button><button class="ib" data-r="x" aria-label="סגירה">${ic('x')}</button></div><div class="rawtxt" dir="rtl"></div>`);
  w.querySelector('.dlg').classList.add('rawdlg');
  w.onclick = e => { const r = e.target.closest('[data-r]')?.dataset.r; if (r === 'x') closeDlg(); else if (r) { ci = Math.max(0, Math.min(cl.chunks.length - 1, ci + +r)); show(); } };
  show();
}

/* ---------- בנק המונחים ---------- */
async function termsDialog() {
  const rec = await Terms.load(); let q = '', f = 'all';
  const w = dlg(`<div class="rawhd"><h2>בנק מונחים</h2><span class="rawn">${rec.terms.length} מונחים</span><span class="sp"></span><button class="ib" data-t="x" aria-label="סגירה">${ic('x')}</button></div>
    <p class="tmhelp">מה שמאושר כאן נכנס לכל ניקוי הבא. כל הכרעה בכרטיס ספק מוסיפה לכאן מונח.</p>
    <div class="tmadd"><input id="tw" placeholder="שיבוש (מה שנשמע)"><span>←</span><input id="tr" placeholder="פענוח נכון"><button class="btn pri" data-t="add">הוספה</button></div>
    <div class="tmbar"><input id="tq" placeholder="חיפוש"><div class="seg sm">${[['all', 'הכול'], ['s', 'הצעות'], ['ok', 'מאושרים'], ['r', 'נדחו']].map(([k, n]) => `<button data-f="${k}">${n}</button>`).join('')}</div></div>
    <div class="tmlist"></div>`);
  w.querySelector('.dlg').classList.add('rawdlg');
  const draw = () => {
    const L = rec.terms.filter(t => (f === 'all' || (f === 'ok' ? t.src === 'u' || t.src === 'b' : t.src === f)) && (!q || t.raw.includes(q) || t.fix.includes(q))).sort((a, b) => (b.at || 0) - (a.at || 0));
    $$('[data-f]', w).forEach(b => b.classList.toggle('on', b.dataset.f === f));
    $('.tmlist', w).innerHTML = L.map(t => `<div class="tm s${t.src}" data-raw="${esc(t.raw)}"><span class="tw">${esc(t.raw)}</span><span class="ar">←</span><span class="tr">${esc(t.fix)}</span><span class="tsrc">${SRC_NAME[t.src] || ''}</span>
      ${t.src === 's' ? '<button class="btn sm" data-t="ok">אישור</button><button class="btn sm" data-t="rej">דחייה</button>' : ''}<button class="ib" data-t="del" aria-label="מחיקה">${ic('x')}</button></div>`).join('') || '<div class="empty">אין מונחים</div>';
    $('.rawn', w).textContent = `${rec.terms.length} מונחים`;
  };
  $('#tq', w).oninput = e => { q = e.target.value.trim(); draw(); };
  w.onclick = async e => {
    const fb = e.target.closest('[data-f]'); if (fb) { f = fb.dataset.f; return draw(); }
    const a = e.target.closest('[data-t]')?.dataset.t; if (!a) return;
    if (a === 'x') return closeDlg();
    if (a === 'add') { const r = $('#tw', w).value, x = $('#tr', w).value; if (!r.trim() || !x.trim()) return; await Terms.add(r, x, 'u'); $('#tw', w).value = $('#tr', w).value = ''; return draw(); }
    const raw = e.target.closest('.tm')?.dataset.raw, t = rec.terms.find(x => x.raw === raw); if (!t) return;
    if (a === 'del') await Terms.remove(raw);
    if (a === 'ok') await Terms.add(raw, t.fix, 'u');
    if (a === 'rej') await Terms.add(raw, t.fix, 'r');
    Object.assign(rec, Terms.rec); draw();
  };
  draw();
}

/* ---------- חלון "שיעור חדש" ---------- */
function rawDialogPart() {
  return `<label class="ck"><input type="checkbox" id="nraw"> זה תמלול גולמי – לנקות אותו עם Claude לפי כללי הניקוי</label>
    <div id="nrawopt" hidden><label for="nmodel">מודל</label><select id="nmodel">${Object.entries(AI_MODELS).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</select>
    <p class="tmhelp">התמלול המקורי נשמר לצד הטקסט הנקי. ספקות, טעויות והשמטות יופיעו ככרטיסי הכרעה. מקבלים קובץ Word (גם של ivrit.ai), קובץ טקסט או הדבקה.</p></div>`;
}
async function createFromRaw(w, title) {
  const f = $('#nf', w).files[0]; let raw = $('#nx', w).value;
  if (f) raw = await rawFromFile(f);
  if (!raw || raw.replace(/\s/g, '').length < 30) throw new Error('empty');
  if (badText(raw)) throw new Error('encoding');
  const p = startRawProject(title, raw, $('#nmodel', w).value);
  await DB.put(p); await Folders.adopt(p.id); requestPersist(); closeDlg(); await openProject(p.id);
  if (!Sync.key) { toast('כדי לנקות צריך לחבר סנכרון'); syncDialog(); return; }
  runCleaning(p.id);
}
async function resumeCleaning() {                                  // אחרי רענון: ממשיכים ניקוי שהתחיל במכשיר הזה
  for (const p of await DB.all()) if (p.cl && p.cl.status === 'run' && p.cl.dev === DEV_ID && !Clean.running.has(p.id)) runCleaning(p.id);
  await resumeLectures(); await resumeTopics();
}

/* ---------- סדרה: כמה שיעורים בפרויקט אחד, וכל אחד מתנקה לבד ----------
   שיעור = כותרת # שמתחילה במילה "שיעור", וכל מה שמתחתיה עד הכותרת הבאה.
   המצב נשמר ב־P.lec[מזהה הכותרת]; התמלול הגולמי והקטעים שכבר נוקו נשמרים ברשומה נפרדת (__raw_…) כדי לא להכביד על הפרויקט.
   הטקסט הגולמי מוחלף רק כשכל הקטעים מוכנים, ולכן עצירה באמצע לא משאירה שיעור חצי נקי. */
const lecName = t => (/^\s*#(?!#)\s*(שיעור(?![א-ת]).*)$/.exec(t) || [])[1] || '';
const isLec = (hid, txt) => !P?.cl && !!(P?.lec?.[hid] || lecName(txt));
const lecKey = (id, hid) => id + ':' + hid;
const isMeta = t => /https?:\/\//.test(t) && words(t).length < 40;
function lecSpan(p, hid) {                                          // [תחילה, סוף) של גוף השיעור, אחרי שורת הפרטים
  const L = p.paras, i = L.findIndex(x => x.id === hid); if (i < 0) return null;
  let a = i + 1, b = a;
  while (b < L.length && hLevel(ptext(L[b])) !== 1) b++;
  if (a < b && isMeta(ptext(L[a]))) a++;
  return { a, b };
}
function lecOf(pid) {                                               // הכותרת הראשית שמעל הפסקה
  let h = null; for (const p of P.paras) { if (hLevel(ptext(p)) === 1) h = p.id; if (p.id === pid) return h; } return null;
}
function speakers(lines) {                                          // תוויות דוברים שחוזרות בתחילת שורה
  const m = new Map(); for (const l of lines) { const x = l.match(/^([^:.,!?"]{2,24}):\s/); if (x) m.set(x[1].trim(), (m.get(x[1].trim()) || 0) + 1); }
  return [...m].filter(x => x[1] > 2).map(x => x[0]);
}
const TALK_RULE = `

שים לב: הקטע הוא מתוך שיחה או ריאיון, והדובר השני הוא בן שיח ולא קהל. במקום כלל 1 (דוברים וקהל) נוהגים כך:
- שומרים את חילופי הדברים. כל תור מתחיל בפסקה חדשה ובשם הדובר ונקודתיים, בשמות שמופיעים בתמלול ("הרב:", "המראיין:"). תור ארוך אפשר לחלק לפסקאות, והשם מופיע רק בראשונה.
- דברי בן השיח נשארים, גם כשהוא מאריך, ומנקים אותם באותה דרך. אסור להכניס את דבריו לתוך דברי הרב.
- אם אין שמות בתמלול, מזהים מי מדבר לפי התוכן: "הרב:" לרב שמשיב או מלמד, "בן השיח:" לאחר. כשלא ברור מי אמר, מסמנים את תחילת הדברים כספק בפענוח.
- הערות אישור קצרות שקוטעות דיבור ("כן", "נכון", "אוקיי") נמחקות בלי סימון.`;

function lecPutP(id, fn, redraw) {                                  // כמו mutate, בלי לצייר מחדש את העורך בכל קטע
  Clean.chain = Clean.chain.then(async () => {
    if (P && P.id === id) { if (redraw) syncEd(); fn(P); if (redraw) edSig = ''; save(); if (redraw) render(); else lecBars(); return; }
    const p = await DB.get(id); if (!p) return; fn(p); p.updated = Date.now(); await DB.put(p);
  }).catch(e => console.error(e));
  return Clean.chain;
}
function lecCost(w, model) {                                        // הערכה גסה לפי מספר המילים
  const pr = (AI_MODELS[model] || AI_MODELS.sonnet).price; return (w * 3.6 * pr[0] + w * 3.3 * pr[1] + Math.ceil(w / CHUNK_WORDS) * 5000 * pr[3]) / 1e6;
}
function lecDialog(hid) {
  if (Clean.running.has(tpKey(P.id))) { toast('החלוקה לנושאים רצה עכשיו. אפשר לנקות כשתסתיים'); return; }
  syncEd(); const s = lecSpan(P, hid), h = para(hid); if (!s || !h) return;
  const body = P.paras.slice(s.a, s.b), lines = body.map(ptext), w = body.reduce((n, p) => n + pWords(p), 0), name = hName(ptext(h));
  if (w < 30) { toast('אין מתחת לכותרת הזאת טקסט לניקוי'); return; }
  if (body.some(p => hLevel(ptext(p)))) { toast('בשיעור הזה כבר יש חוליות (##). ניקוי מחליף את כל הטקסט, ולכן צריך להסיר אותן קודם'); return; }
  const sp = speakers(lines), talk = sp.length > 1 || /(^|\s)(עם|מול) /.test(name);
  const d = dlg(`<h2>ניקוי השיעור</h2><p class="lecnm">${esc(name)}</p>
    <label for="lmodel">מודל</label><select id="lmodel">${Object.entries(AI_MODELS).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</select>
    <label class="ck"><input type="checkbox" id="ltalk"${talk ? ' checked' : ''}> שיחה עם בן שיח – לשמור מי אמר מה</label>
    <p class="tmhelp">${fmt(w)} מילים, <span id="lcost"></span>. מתנקה רק השיעור הזה. הטקסט הגולמי יוחלף כשהכול מוכן, ויישמר לצד הנקי. מה שתערוך בשיעור הזה עד אז יוחלף גם הוא.</p>
    <div class="row"><button class="btn pri" id="lgo">ניקוי</button><button class="btn" id="lno">ביטול</button></div>`);
  const cst = () => { const c = lecCost(w, $('#lmodel', d).value); $('#lcost', d).textContent = `בסביבות $${c < 0.1 ? c.toFixed(2) : c.toFixed(1)}`; };
  cst(); $('#lmodel', d).onchange = cst; $('#lno', d).onclick = closeDlg;
  $('#lgo', d).onclick = async () => {
    const model = $('#lmodel', d).value, tk = $('#ltalk', d).checked; closeDlg();
    if (!Sync.key) { toast('כדי לנקות צריך לחבר סנכרון'); syncDialog(); return; }
    await lecStart(hid, model, tk);
  };
}
async function lecStart(hid, model, talk) {
  syncEd(); const s = lecSpan(P, hid); if (!s || P.lec?.[hid]?.status === 'run') return;
  const id = P.id, body = P.paras.slice(s.a, s.b), raw = body.map(ptext).join('\n');
  if (badText(raw)) { toast('הטקסט משובש בקידוד'); return; }
  const rid = `__raw_${id}_${hid}`;
  await DB.put({ id: rid, title: '', updated: Date.now(), raw, out: {} });
  (P.lec ||= {})[hid] = { status: 'run', model, talk, dev: DEV_ID, rid, words: body.reduce((n, p) => n + pWords(p), 0), pids: body.map(p => p.id),
    usage: { in: 0, out: 0, cw: 0, cr: 0 }, sizes: chunkRaw(raw).map(r => r.length), ok: [] };
  await save(true); requestPersist(); lecBars(); runLecture(id, hid);
}
async function runLecture(id, hid) {
  const key = lecKey(id, hid); if (Clean.running.has(key)) return; Clean.running.add(key); Clean.prog[key] = {};
  let fatal = null; const get = async () => (await peek(id))?.lec?.[hid];
  try {
    const L = await get(); if (!L?.sizes) return;
    const rec = await lecRec(L);
    if (!rec) { await lecPutP(id, p => { const x = p.lec[hid]; x.status = 'err'; x.msg = 'התמלול הגולמי עוד לא הגיע למכשיר הזה'; }); return; }
    const out = (rec.out ||= {});
    const system = buildSystem((await Terms.load()).terms), C = chunkRaw(rec.raw), N = C.length;
    await lecPutP(id, p => { const x = p.lec[hid]; x.status = 'run'; x.dev = DEV_ID; x.ok = Object.keys(out).map(Number); delete x.msg; });
    const queue = C.map((c, i) => i).filter(i => !out[i]); let next = 0;
    const one = async i => {
      const before = i ? words(C[i - 1]).slice(-120).join(' ') : '', after = i < N - 1 ? words(C[i + 1]).slice(0, 50).join(' ') : '';
      const user = `${before ? `<before>\n${before}\n</before>\n\n` : ''}<chunk n="${i + 1}" of="${N}">\n${C[i]}\n</chunk>${after ? `\n\n<after>\n${after}\n</after>` : ''}\n\nנקה את הקטע שבתוך <chunk> לפי ההנחיות.${L.talk ? TALK_RULE : ''}`;
      let last;
      for (let a = 0; a < 4; a++) {
        try {
          const res = await callAI({ model: AI_MODELS[L.model]?.id || AI_MODELS.sonnet.id, system, user, onDelta: n => { if (Clean.prog[key]) Clean.prog[key][i] = n; lecSoon(); } });
          if (res.stop === 'max_tokens') throw new Error('הקטע נקטע באמצע');
          const got = parseOut(res.text); if (!got.paras.length) throw new Error('תשובה ריקה');
          for (const t of got.terms) await Terms.add(t[0], t[1], 's');
          out[i] = got.paras; rec.updated = Date.now(); await DB.put(clone(rec));
          await lecPutP(id, p => { const x = p.lec?.[hid]; if (!x?.sizes) return; x.ok = Object.keys(out).map(Number); const u = res.usage || {}, U = x.usage;
            U.in += u.input_tokens || 0; U.out += u.output_tokens || 0; U.cw += u.cache_creation_input_tokens || 0; U.cr += u.cache_read_input_tokens || 0; });
          return;
        } catch (e) { if (e instanceof Fatal) throw e; if (e.fatal) throw new Fatal('הבקשה נדחתה: ' + e.fatal); last = e; await new Promise(r => setTimeout(r, 2000 * (a + 1) ** 2)); }
      }
      throw last;
    };
    const worker = async () => { while (!fatal && next < queue.length) { const i = queue[next++]; try { await one(i); } catch (e) { if (e instanceof Fatal) fatal = e; else console.error(e); } } };
    await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, worker));
    if (C.every((c, i) => out[i])) {
      let ok = false; await lecPutP(id, p => { if (p.lec?.[hid]?.sizes) ok = lecFinish(p, hid, C.map((c, i) => out[i])); }, true);
      if (ok) { delete rec.out; rec.updated = Date.now(); await DB.put(clone(rec)); }
      toast(ok ? 'השיעור נקי' : 'הכותרת של השיעור נמחקה, ולכן הטקסט הנקי לא הוכנס');
    } else {
      await lecPutP(id, p => { const x = p.lec[hid]; x.status = 'err'; x.msg = fatal ? fatal.message : 'חלק מהקטעים לא נוקו'; });
      toast(fatal ? fatal.message : 'חלק מהקטעים לא נוקו – אפשר להמשיך');
    }
  } finally { Clean.running.delete(key); delete Clean.prog[key]; lecBars(); }
}
function lecFinish(p, hid, out) {                                      // מחליף את הגולמי בנקי; הכותרת ושורת הפרטים נשארות
  const L = p.lec[hid], drop = new Set(L.pids), h = p.paras.findIndex(x => x.id === hid);
  if (h < 0) { L.status = 'err'; L.msg = 'הכותרת נמחקה'; return false; }
  const heir = tpHeir(p, drop);
  p.paras = p.paras.filter(x => !drop.has(x.id)); p.cards = (p.cards || []).filter(c => !drop.has(c.pid));
  const add = [];
  out.forEach((ps, i) => ps.forEach(x => {
    const np = { id: uid(), t: 'p', html: esc(x.text), ck: i }; if (x.q) np.q = true; add.push(np);
    for (const k of x.cards) p.cards.push({ id: uid(), pid: np.id, k: k.k, s: k.s, e: k.e, a: x.text.slice(k.s, k.e), heard: k.heard || '', note: k.note || '', end: k.end || undefined, st: null });
  }));
  p.paras.splice(lecSpan(p, hid).a, 0, ...add); heir(add);
  L.status = 'done'; L.ended = Date.now(); delete L.sizes; delete L.ok; delete L.pids; delete L.msg;
  return true;
}
const lecRec = async L => { const r = await DB.get(L.rid) || (Sync.key ? await Sync.fetchOne(L.rid).catch(() => null) : null); return r?.raw ? r : null; };
async function lecRaw(pid) {
  const L = P.lec?.[lecOf(pid)]; if (!L) return null;
  const r = await lecRec(L);
  return r?.raw ? { raw: r.raw, chunks: chunkRaw(r.raw).map(x => ({ raw: x })) } : null;
}
async function lecRestore(hid) {                                    // חזרה לטקסט הגולמי
  if ([...Clean.running].some(k => k.startsWith(P.id + ':'))) { toast('שיעור אחר בסדרה מתנקה עכשיו. אפשר להחזיר כשיסיים'); return; }
  const r = await lecRaw(hid); if (!r) { toast('התמלול הגולמי לא נמצא במכשיר הזה'); return; }
  syncEd();
  withUndo('הטקסט הגולמי הוחזר', () => {
    const s = lecSpan(P, hid), drop = new Set(P.paras.slice(s.a, s.b).map(p => p.id));
    P.paras.splice(s.a, s.b - s.a, ...r.raw.split('\n').filter(Boolean).map(t => ({ id: uid(), t: 'p', html: esc(t) })));
    P.cards = (P.cards || []).filter(c => !drop.has(c.pid)); delete P.lec[hid];
  });
}
async function resumeLectures() {
  for (const p of await DB.all()) for (const [hid, L] of Object.entries(p.lec || {})) if (L.status === 'run' && L.dev === DEV_ID) runLecture(p.id, hid);
}
let lecT; function lecSoon() { if (!lecT) lecT = setTimeout(() => { lecT = null; lecBars(); }, 400); }
function lecBars() {                                                // שורת המצב שבתוך הכותרת של כל שיעור
  const box = $('#lecs'), col = $('#col'); if (!box || !col || !P) return;
  const heads = $$('#ed > p.lec'), top = col.getBoundingClientRect().top, seen = new Set();
  const open = {}; if (heads.length) { let h = null; const own = {}; for (const p of P.paras) { if (p.t === 'h' && hLevel(ptext(p)) === 1) h = p.id; own[p.id] = h; } for (const c of openCards()) open[own[c.pid]] = (open[own[c.pid]] || 0) + 1; }
  for (const b of heads) {
    const hid = b.dataset.id, L = P.lec?.[hid], n = open[hid] || 0; seen.add(hid);
    let el = box.querySelector(`[data-lec="${hid}"]`); if (!el) { el = document.createElement('div'); el.className = 'lecbar'; el.dataset.lec = hid; box.append(el); }
    let h;
    if (L?.status === 'done') h = `<b class="ok">נקי</b>${n ? `<button class="btn pri" data-l="cards">${n} כרטיסי הכרעה</button>` : ''}<button class="lnk" data-l="raw">התמלול הגולמי</button><button class="lnk" data-l="back">חזרה לגולמי</button>`;
    else if (L?.sizes) {
      const mine = Clean.running.has(lecKey(P.id, hid)), pr = Clean.prog[lecKey(P.id, hid)] || {}, N = L.sizes.length;
      const dn = L.sizes.reduce((s, c, i) => s + (L.ok.includes(i) ? 1 : Math.min(.95, (pr[i] || 0) / (c * .85))), 0), pct = Math.round(dn / N * 100);
      h = mine ? `<span class="spin"></span><span>מנקה… ${pct}%</span>` : `<span>${L.status === 'run' && L.dev !== DEV_ID ? 'הניקוי רץ במכשיר אחר' : esc(L.msg || 'הניקוי נעצר')}, ${pct}%</span><button class="btn pri" data-l="go">להמשיך</button>`;
    } else h = `<span>גולמי</span><button class="btn pri" data-l="new">ניקוי השיעור</button>`;
    if (el._h !== h) { el.innerHTML = h; el._h = h; }
    const r = b.getBoundingClientRect(); const cr = col.getBoundingClientRect(); el.style.top = (r.bottom - top - 42) + 'px'; el.style.right = (cr.right - r.right + 21) + 'px'; el.style.left = (r.left - cr.left + 12) + 'px';
  }
  for (const el of [...box.children]) if (!seen.has(el.dataset.lec)) el.remove();
  box.onmousedown = e => e.preventDefault();
  box.onclick = e => {
    const a = e.target.closest('[data-l]')?.dataset.l, hid = e.target.closest('[data-lec]')?.dataset.lec; if (!a) return;
    if (a === 'new') lecDialog(hid);
    if (a === 'go') { if (!Sync.key) { syncDialog(); return; } runLecture(P.id, hid); }
    if (a === 'raw') rawView(hid);
    if (a === 'back') lecRestore(hid);
    if (a === 'cards') { const c = cardOrder().find(c => lecOf(c.pid) === hid); if (c) { Clean.review = true; const row = $(`#ed [data-id="${c.pid}"]`); row?.scrollIntoView({ block: 'center' }); setTimeout(() => openCard(c.id), 60); } }
  };
}
document.fonts?.ready.then(() => lecBars());
