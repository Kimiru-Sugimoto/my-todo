const USERS_KEY = "my-todo.users";
const SESSION_KEY = "my-todo.session";
const todosKey = name => `my-todo.items.${name}`;

const $ = id => document.getElementById(id);
const authSection = $("auth"), appSection = $("app");
const authForm = $("auth-form"), authError = $("auth-error");
const form = $("form"), input = $("input"), list = $("list"), count = $("count");

let mode = "signup";
let currentUser = null;
let items = [];

// ---------- storage helpers ----------
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// ---------- auth ----------
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = Uint8Array.from(saltHex.match(/../g).map(h => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return hex(bits);
}

async function signUp(name, password) {
  const users = read(USERS_KEY, {});
  const id = name.toLowerCase();
  if (users[id]) throw new Error("そのユーザー名は既に使われています");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  users[id] = { name, salt, hash: await hashPassword(password, salt) };
  write(USERS_KEY, users);
  return id;
}

async function logIn(name, password) {
  const id = name.toLowerCase();
  const user = read(USERS_KEY, {})[id];
  if (!user || (await hashPassword(password, user.salt)) !== user.hash) {
    throw new Error("ユーザー名またはパスワードが正しくありません");
  }
  return id;
}

function setMode(next) {
  mode = next;
  const signup = mode === "signup";
  $("tab-signup").classList.toggle("active", signup);
  $("tab-login").classList.toggle("active", !signup);
  $("confirm-row").hidden = signup ? false : true;
  $("confirm").required = signup;
  $("password").autocomplete = signup ? "new-password" : "current-password";
  $("auth-submit").textContent = signup ? "サインアップ" : "ログイン";
  authError.textContent = "";
}

authForm.addEventListener("submit", async e => {
  e.preventDefault();
  authError.textContent = "";
  const name = $("username").value.trim();
  const password = $("password").value;
  try {
    if (!/^[\w.-]{3,32}$/.test(name)) throw new Error("ユーザー名は英数字・_ . - の3〜32文字にしてください");
    if (password.length < 8) throw new Error("パスワードは8文字以上にしてください");
    let id;
    if (mode === "signup") {
      if (password !== $("confirm").value) throw new Error("パスワードが一致しません");
      id = await signUp(name, password);
    } else {
      id = await logIn(name, password);
    }
    authForm.reset();
    start(id);
  } catch (err) {
    authError.textContent = err.message;
  }
});

$("tab-signup").addEventListener("click", () => setMode("signup"));
$("tab-login").addEventListener("click", () => setMode("login"));
$("logout").addEventListener("click", () => {
  try { localStorage.removeItem(SESSION_KEY); } catch {}
  currentUser = null;
  showAuth();
});

function showAuth() {
  appSection.hidden = true;
  authSection.hidden = false;
  setMode("signup");
}

function start(id) {
  const user = read(USERS_KEY, {})[id];
  if (!user) return showAuth();
  currentUser = id;
  write(SESSION_KEY, id);
  $("whoami").textContent = `${user.name} さん`;
  items = read(todosKey(id), []);
  authSection.hidden = true;
  appSection.hidden = false;
  render();
}

// ---------- todos ----------
function save() { write(todosKey(currentUser), items); }

function render() {
  list.innerHTML = "";
  for (const item of items) {
    const li = document.createElement("li");
    if (item.done) li.className = "done";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.done;
    cb.addEventListener("change", () => { item.done = cb.checked; save(); render(); });

    const span = document.createElement("span");
    span.textContent = item.text;

    const del = document.createElement("button");
    del.textContent = "削除";
    del.addEventListener("click", () => { items = items.filter(i => i !== item); save(); render(); });

    li.append(cb, span, del);
    list.append(li);
  }
  const remaining = items.filter(i => !i.done).length;
  count.textContent = `残り ${remaining} 件 / 全 ${items.length} 件`;
}

form.addEventListener("submit", e => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  items.push({ id: Date.now(), text, done: false });
  input.value = "";
  save();
  render();
});

// ---------- boot ----------
const sessionId = read(SESSION_KEY, null);
if (sessionId) start(sessionId); else showAuth();
