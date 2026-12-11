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
const STATUSES = ["todo", "doing", "done"];
const COLS = `id, title, status, to_char(due_date, 'YYYY-MM-DD') AS "dueDate"`;

// returns { value } or { error }
function parseTodo(body, { partial }) {
  const value = {};
  if (body.title !== undefined || !partial) {
    const title = String(body.title ?? "").trim();
    if (!title || title.length > 200) return { error: "タイトルは1〜200文字で入力してください" };
    value.title = title;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return { error: "状態は todo / doing / done のいずれかです" };
    value.status = body.status;
  }
  if (body.dueDate !== undefined) {
    const d = body.dueDate;
    if (d === null || d === "") {
      value.dueDate = null;
    } else {
      const ok = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)
        && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
      if (!ok) return { error: "期限は YYYY-MM-DD 形式の実在する日付で指定してください" };
      value.dueDate = d;
    }
  }
  if (partial && Object.keys(value).length === 0) return { error: "更新する項目がありません" };
  return { value };
}

app.get("/api/todos", auth, wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM todos WHERE user_id = $1 ORDER BY id DESC`, [req.user.id]);
  res.json(rows);
}));

app.post("/api/todos", auth, wrap(async (req, res) => {
  const { value, error } = parseTodo(req.body, { partial: false });
  if (error) return res.status(400).json({ error });
  const { rows } = await pool.query(
    `INSERT INTO todos (user_id, title, due_date) VALUES ($1, $2, $3) RETURNING ${COLS}`,
    [req.user.id, value.title, value.dueDate ?? null]);
  res.status(201).json(rows[0]);
}));

app.patch("/api/todos/:id", auth, wrap(async (req, res) => {
  const { value, error } = parseTodo(req.body, { partial: true });
  if (error) return res.status(400).json({ error });
  const columns = { title: "title", status: "status", dueDate: "due_date" };
  const sets = [], params = [];
  for (const [key, col] of Object.entries(columns)) {
    if (key in value) { params.push(value[key]); sets.push(`${col} = $${params.length}`); }
  }
  params.push(req.params.id, req.user.id);
  const { rows } = await pool.query(
    `UPDATE todos SET ${sets.join(", ")} WHERE id = $${params.length - 1} AND user_id = $${params.length} RETURNING ${COLS}`,
    params);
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
          title TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
          due_date DATE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        -- migrate from the earlier schema (text, done) if present
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'todos' AND column_name = 'text') THEN
            ALTER TABLE todos RENAME COLUMN text TO title;
          END IF;
        END $$;
        ALTER TABLE todos ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done'));
        ALTER TABLE todos ADD COLUMN IF NOT EXISTS due_date DATE;
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'todos' AND column_name = 'done') THEN
            UPDATE todos SET status = 'done' WHERE done;
            ALTER TABLE todos DROP COLUMN done;
          END IF;
        END $$;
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
