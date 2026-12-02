// מסכת – שירות סנכרון (Cloudflare Worker + D1)
// binding: DB (D1). הסיסמה נקבעת בפעם הראשונה שמכשיר מתחבר (נשמר רק גיבוב שלה).
const ORIGINS = ['https://dovlmn.github.io', 'http://localhost:8766'];

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
const json = (req, data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(req) } });
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('masechet:' + s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function init(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, title TEXT, data TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'),
  ]);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const db = env.DB;
    await init(db);
    const key = req.headers.get('X-Key') || '';
    if (key.length < 4) return json(req, { error: 'key' }, 401);
    const h = await sha(key);
    const row = await db.prepare("SELECT v FROM meta WHERE k='auth'").first();
    if (!row) await db.prepare("INSERT INTO meta (k, v) VALUES ('auth', ?)").bind(h).run();   // המכשיר הראשון קובע את הסיסמה
    else if (row.v !== h) return json(req, { error: 'key' }, 401);

    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean);

    if (req.method === 'GET' && parts[0] === 'list') {
      const r = await db.prepare('SELECT id, updated, deleted, title FROM projects').all();
      return json(req, r.results);
    }
    if (parts[0] === 'p' && parts[1]) {
      const id = parts[1];
      const cur = await db.prepare('SELECT updated, deleted FROM projects WHERE id = ?').bind(id).first();
      if (req.method === 'GET') {
        const r = await db.prepare('SELECT data, updated, deleted FROM projects WHERE id = ?').bind(id).first();
        if (!r) return json(req, { error: 'missing' }, 404);
        return new Response(r.data || 'null', { headers: { 'Content-Type': 'application/json', ...cors(req) } });
      }
      if (req.method === 'PUT') {
        const body = await req.text();
        let p; try { p = JSON.parse(body); } catch { return json(req, { error: 'bad json' }, 400); }
        if (p.id !== id || !p.updated) return json(req, { error: 'bad project' }, 400);
        if (cur && cur.updated > p.updated) return json(req, { error: 'stale', updated: cur.updated }, 409);
        await db.prepare('INSERT INTO projects (id, updated, deleted, title, data) VALUES (?, ?, 0, ?, ?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated, deleted=0, title=excluded.title, data=excluded.data')
          .bind(id, p.updated, p.title || '', body).run();
        return json(req, { ok: true, updated: p.updated });
      }
      if (req.method === 'DELETE') {
        const t = Number(url.searchParams.get('t')) || Date.now();
        await db.prepare('INSERT INTO projects (id, updated, deleted, title, data) VALUES (?, ?, 1, NULL, NULL) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated, deleted=1, data=NULL')
          .bind(id, t).run();
        return json(req, { ok: true });
      }
    }
    return json(req, { error: 'not found' }, 404);
  },
};
