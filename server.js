const express = require('express'), bcrypt = require('bcryptjs'), crypto = require('crypto'), cookieParser = require('cookie-parser');
const { getStocks, LIST } = require('./stocks');
let pool;
if (process.env.DATABASE_URL) { const { Pool } = require('pg'); pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false } }); }
else { const { newDb } = require('pg-mem'); pool = new (newDb().adapters.createPg().Pool)(); console.log('Using in-memory DB (dev only)'); }
const q = (s, p) => pool.query(s, p).then(r => r.rows);
async function init() {
  await q(`CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, pass TEXT NOT NULL, created TIMESTAMP DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INT NOT NULL, created TIMESTAMP DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS posts (id SERIAL PRIMARY KEY, user_id INT NOT NULL, symbol TEXT, title TEXT NOT NULL, body TEXT NOT NULL, created TIMESTAMP DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS comments (id SERIAL PRIMARY KEY, post_id INT NOT NULL, user_id INT NOT NULL, body TEXT NOT NULL, created TIMESTAMP DEFAULT now())`);
}
const app = express();
app.use(express.json({ limit: '50kb' })); app.use(cookieParser());
app.use(async (req, res, next) => {
  const t = req.cookies.k; req.user = null;
  if (t) { const r = await q('SELECT u.id,u.email,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1', [t]).catch(()=>[]); req.user = r[0] || null; }
  next();
});
const wrap = f => (req, res) => f(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'خطأ في الخادم' }); });
const need = (req, res) => { if (!req.user) { res.status(401).json({ error: 'سجّل الدخول أولاً' }); return false; } return true; };
const clip = (s, n) => String(s || '').trim().slice(0, n);
async function startSession(res, id) { const t = crypto.randomBytes(24).toString('hex'); await q('INSERT INTO sessions(token,user_id) VALUES($1,$2)', [t, id]); res.cookie('k', t, { httpOnly: true, sameSite: 'lax', secure: !!process.env.RENDER, maxAge: 30*864e5 }); }
app.post('/api/signup', wrap(async (req, res) => {
  const email = clip(req.body.email, 120).toLowerCase(), name = clip(req.body.name, 60), pw = String(req.body.password || ''), role = req.body.role === 'analyst' ? 'analyst' : 'investor';
  if (!/^\S+@\S+\.\S+$/.test(email) || !name || pw.length < 6) return res.status(400).json({ error: 'تأكد من الاسم والإيميل وكلمة سر ٦ حروف على الأقل' });
  if ((await q('SELECT 1 FROM users WHERE email=$1', [email])).length) return res.status(400).json({ error: 'الإيميل ده مسجّل قبل كده' });
  const [u] = await q('INSERT INTO users(email,name,role,pass) VALUES($1,$2,$3,$4) RETURNING id', [email, name, role, await bcrypt.hash(pw, 10)]);
  await startSession(res, u.id); res.json({ ok: true });
}));
app.post('/api/login', wrap(async (req, res) => {
  const [u] = await q('SELECT id,pass FROM users WHERE email=$1', [clip(req.body.email, 120).toLowerCase()]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.pass))) return res.status(400).json({ error: 'الإيميل أو كلمة السر غلط' });
  await startSession(res, u.id); res.json({ ok: true });
}));
app.post('/api/logout', wrap(async (req, res) => { if (req.cookies.k) await q('DELETE FROM sessions WHERE token=$1', [req.cookies.k]); res.clearCookie('k'); res.json({ ok: true }); }));
app.get('/api/me', (req, res) => res.json({ user: req.user }));
app.get('/api/stocks', wrap(async (req, res) => res.json(await getStocks())));
app.get('/api/posts', wrap(async (req, res) => {
  const sym = req.query.symbol ? clip(req.query.symbol, 10).toUpperCase() : null;
  const posts = await q(`SELECT p.id,p.symbol,p.title,p.body,p.created,u.name author FROM posts p JOIN users u ON u.id=p.user_id ${sym ? 'WHERE p.symbol=$1' : ''} ORDER BY p.id DESC LIMIT 50`, sym ? [sym] : []);
  for (const p of posts) p.comments = await q('SELECT c.id,c.body,c.created,u.name author,u.role FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=$1 ORDER BY c.id', [p.id]);
  res.json({ posts });
}));
app.post('/api/posts', wrap(async (req, res) => {
  if (!need(req, res)) return;
  if (req.user.role !== 'analyst') return res.status(403).json({ error: 'النشر للمحللين فقط' });
  const title = clip(req.body.title, 120), body = clip(req.body.body, 4000), symbol = clip(req.body.symbol, 10).toUpperCase() || null;
  if (!title || !body) return res.status(400).json({ error: 'اكتب عنوان وتحليل' });
  if (symbol && !LIST.some(l => l[0] === symbol)) return res.status(400).json({ error: 'رمز السهم مش موجود' });
  await q('INSERT INTO posts(user_id,symbol,title,body) VALUES($1,$2,$3,$4)', [req.user.id, symbol, title, body]); res.json({ ok: true });
}));
app.post('/api/posts/:id/comments', wrap(async (req, res) => {
  if (!need(req, res)) return;
  const body = clip(req.body.body, 1000); if (!body) return res.status(400).json({ error: 'اكتب تعليق' });
  if (!(await q('SELECT 1 FROM posts WHERE id=$1', [+req.params.id])).length) return res.status(404).json({ error: 'البوست مش موجود' });
  await q('INSERT INTO comments(post_id,user_id,body) VALUES($1,$2,$3)', [+req.params.id, req.user.id, body]); res.json({ ok: true });
}));
app.get('/', (req, res) => res.sendFile(require('path').join(__dirname, 'index.html')));
init().then(() => app.listen(process.env.PORT || 3000, () => console.log('Kayan up'))).catch(e => { console.error(e); process.exit(1); });
