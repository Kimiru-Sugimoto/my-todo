const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");

const { DATABASE_URL, JWT_SECRET, COOKIE_SECURE } = process.env;
if (!DATABASE_URL || !JWT_SECRET) {
  console.error("DATABASE_URL and JWT_SECRET are required");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL });
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

const COOKIE = "token";
const cookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: COOKIE_SECURE === "true",
  maxAge: 7 * 24 * 3600 * 1000,
};

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

function auth(req, res, next) {
  try {
    const payload = jwt.verify(req.cookies[COOKIE], JWT_SECRET);
    req.user = { id: payload.sub, name: payload.name };
    next();
  } catch {
    res.status(401).json({ error: "ログインが必要です" });
  }
}

function issue(res, user) {
  const token = jwt.sign({ name: user.name }, JWT_SECRET, { subject: String(user.id), expiresIn: "7d" });
  res.cookie(COOKIE, token, cookieOpts);
}

// ---------- auth ----------
app.post("/api/signup", wrap(async (req, res) => {
  const name = String(req.body.username ?? "").trim();
  const password = String(req.body.password ?? "");
  if (!/^[\w.-]{3,32}$/.test(name)) return res.status(400).json({ error: "ユーザー名は英数字・_ . - の3〜32文字にしてください" });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: "パスワードは8〜128文字にしてください" });
  const hash = await bcrypt.hash(password, 10);
  try {
    const { rows } = await pool.query(
      "INSERT INTO users (name, name_lower, password_hash) VALUES ($1, $2, $3) RETURNING id, name",
      [name, name.toLowerCase(), hash]
    );
    issue(res, rows[0]);
    res.status(201).json({ user: { name: rows[0].name } });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "そのユーザー名は既に使われています" });
    throw e;
  }
}));

app.post("/api/login", wrap(async (req, res) => {
  const name = String(req.body.username ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");
  const { rows } = await pool.query("SELECT id, name, password_hash FROM users WHERE name_lower = $1", [name]);
  const user = rows[0];
  // compare even when the user is missing to keep timing similar
  const ok = await bcrypt.compare(password, user ? user.password_hash : "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali");
  if (!user || !ok) return res.status(401).json({ error: "ユーザー名またはパスワードが正しくありません" });
  issue(res, user);
  res.json({ user: { name: user.name } });
}));

app.post("/api/logout", (req, res) => {
  res.clearCookie(COOKIE, { ...cookieOpts, maxAge: undefined });
  res.status(204).end();
});

app.get("/api/me", auth, (req, res) => res.json({ user: { name: req.user.name } }));

// ---------- todos ----------
app.get("/api/todos", auth, wrap(async (req, res) => {
  const { rows } = await pool.query("SELECT id, text, done FROM todos WHERE user_id = $1 ORDER BY id", [req.user.id]);
  res.json(rows);
}));

app.post("/api/todos", auth, wrap(async (req, res) => {
  const text = String(req.body.text ?? "").trim();
  if (!text || text.length > 500) return res.status(400).json({ error: "内容は1〜500文字にしてください" });
  const { rows } = await pool.query(
    "INSERT INTO todos (user_id, text) VALUES ($1, $2) RETURNING id, text, done", [req.user.id, text]);
  res.status(201).json(rows[0]);
}));

app.patch("/api/todos/:id", auth, wrap(async (req, res) => {
  if (typeof req.body.done !== "boolean") return res.status(400).json({ error: "done は真偽値で指定してください" });
  const { rows } = await pool.query(
    "UPDATE todos SET done = $1 WHERE id = $2 AND user_id = $3 RETURNING id, text, done",
    [req.body.done, req.params.id, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: "見つかりません" });
  res.json(rows[0]);
}));

app.delete("/api/todos/:id", auth, wrap(async (req, res) => {
  const { rowCount } = await pool.query("DELETE FROM todos WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
  res.status(rowCount ? 204 : 404).end();
}));

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "不正なリクエストです" });
  if (err.code === "22P02") return res.status(400).json({ error: "不正なIDです" });
  console.error(err);
  res.status(500).json({ error: "サーバーエラー" });
});

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          name_lower TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS todos (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          text TEXT NOT NULL,
          done BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS todos_user_idx ON todos (user_id);
      `);
      return;
    } catch (e) {
      console.log("waiting for database...", e.code || e.message);
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  throw new Error("database not reachable");
}

init().then(() => app.listen(3000, () => console.log("api listening on :3000")))
  .catch(e => { console.error(e); process.exit(1); });
