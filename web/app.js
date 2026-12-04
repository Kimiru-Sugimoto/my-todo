const $ = id => document.getElementById(id);
const sections = { welcome: $("welcome"), auth: $("auth"), app: $("app") };
const authForm = $("auth-form"), authError = $("auth-error");
const form = $("form"), input = $("input"), list = $("list"), count = $("count");

let mode = "signup";
let items = [];
let currentUser = null;

// ---------- API ----------
async function api(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "エラーが発生しました");
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- auth ----------
function setMode(next) {
  mode = next;
  const signup = mode === "signup";
  $("tab-signup").classList.toggle("active", signup);
  $("tab-login").classList.toggle("active", !signup);
  $("confirm-row").hidden = !signup;
  $("confirm").required = signup;
  $("password").autocomplete = signup ? "new-password" : "current-password";
  $("auth-submit").textContent = signup ? "サインアップ" : "ログイン";
  authError.textContent = "";
}

authForm.addEventListener("submit", async e => {
  e.preventDefault();
  authError.textContent = "";
  const username = $("username").value.trim();
  const password = $("password").value;
  try {
    if (mode === "signup" && password !== $("confirm").value) throw new Error("パスワードが一致しません");
    const { user } = await api("POST", mode === "signup" ? "/signup" : "/login", { username, password });
    authForm.reset();
    await start(user);
  } catch (err) {
    authError.textContent = err.message;
  }
});

$("tab-signup").addEventListener("click", () => setMode("signup"));
$("tab-login").addEventListener("click", () => setMode("login"));
$("logout").addEventListener("click", logout);
$("auth-back").addEventListener("click", () => showWelcome(currentUser));

async function logout() {
  try { await api("POST", "/logout"); } catch {}
  items = [];
  showWelcome(null);
}

// ---------- screens ----------
function show(name) {
  for (const [key, el] of Object.entries(sections)) el.hidden = key !== name;
}

function showWelcome(user) {
  currentUser = user;
  $("welcome-guest").hidden = !!user;
  $("welcome-user").hidden = !user;
  if (user) $("welcome-greeting").textContent = `こんにちは、${user.name} さん`;
  show("welcome");
}

function showAuth(nextMode) {
  setMode(nextMode);
  show("auth");
}

async function start(user) {
  currentUser = user;
  $("whoami").textContent = `${user.name} さん`;
  items = await api("GET", "/todos");
  show("app");
  render();
}

$("welcome-login").addEventListener("click", () => showAuth("login"));
$("welcome-signup").addEventListener("click", () => showAuth("signup"));
$("welcome-logout").addEventListener("click", logout);
$("welcome-continue").addEventListener("click", async () => {
  try { await start(currentUser); } catch { showWelcome(null); }
});

// ---------- todos ----------
function render() {
  list.innerHTML = "";
  for (const item of items) {
    const li = document.createElement("li");
    if (item.done) li.className = "done";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.done;
    cb.addEventListener("change", () => act(async () => {
      const updated = await api("PATCH", `/todos/${item.id}`, { done: cb.checked });
      item.done = updated.done;
    }));

    const span = document.createElement("span");
    span.textContent = item.text;

    const del = document.createElement("button");
    del.textContent = "削除";
    del.addEventListener("click", () => act(async () => {
      await api("DELETE", `/todos/${item.id}`);
      items = items.filter(i => i !== item);
    }));

    li.append(cb, span, del);
    list.append(li);
  }
  const remaining = items.filter(i => !i.done).length;
  count.textContent = `残り ${remaining} 件 / 全 ${items.length} 件`;
}

// run a mutation, then re-render; on session expiry go back to the login screen
async function act(fn) {
  try {
    await fn();
  } catch (err) {
    if (err.status === 401) return showWelcome(null);
    alert(err.message);
  }
  render();
}

form.addEventListener("submit", e => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  act(async () => {
    items.push(await api("POST", "/todos", { text }));
    input.value = "";
  });
});

// ---------- boot ----------
api("GET", "/me").then(({ user }) => showWelcome(user)).catch(() => showWelcome(null));
