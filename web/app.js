const $ = id => document.getElementById(id);
const sections = { welcome: $("welcome"), auth: $("auth"), app: $("app") };
const authForm = $("auth-form"), authError = $("auth-error");
const form = $("form"), input = $("input"), due = $("due"), groups = $("groups");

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
  editingId = null;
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
const STATUSES = [
  { key: "todo", label: "未着手" },
  { key: "doing", label: "進行中" },
  { key: "done", label: "完了" },
];
let editingId = null;

const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD (local)

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function render() {
  groups.innerHTML = "";
  for (const { key, label } of STATUSES) {
    // the API returns newest first; keep that order within each status
    const rows = items.filter(i => i.status === key);
    const section = el("section", { className: "group" },
      el("h2", {}, `${label} `, el("span", { className: "badge" }, String(rows.length))));
    if (rows.length === 0) {
      section.append(el("p", { className: "empty" }, "なし"));
    } else {
      section.append(el("ul", {}, ...rows.map(renderItem)));
    }
    groups.append(section);
  }
}

function renderItem(item) {
  return item.id === editingId ? renderEditor(item) : renderRow(item);
}

function renderRow(item) {
  const overdue = item.dueDate && item.status !== "done" && item.dueDate < today();

  const select = el("select", { "aria-label": "状態" },
    ...STATUSES.map(s => el("option", { value: s.key, selected: s.key === item.status }, s.label)));
  select.addEventListener("change", () => act(async () => {
    Object.assign(item, await api("PATCH", `/todos/${item.id}`, { status: select.value }));
  }));

  const info = el("div", { className: "info" }, el("span", { className: "title" }, item.title));
  if (item.dueDate) {
    info.append(el("span", { className: "due" + (overdue ? " overdue" : "") },
      `期限 ${item.dueDate}${overdue ? "(期限切れ)" : ""}`));
  }

  const edit = el("button", { type: "button" }, "編集");
  edit.addEventListener("click", () => { editingId = item.id; render(); });

  const del = el("button", { type: "button" }, "削除");
  del.addEventListener("click", () => act(async () => {
    await api("DELETE", `/todos/${item.id}`);
    items = items.filter(i => i !== item);
  }));

  return el("li", { className: item.status === "done" ? "done" : "" }, info, select, edit, del);
}

function renderEditor(item) {
  const title = el("input", { type: "text", value: item.title, maxLength: 200, required: true, "aria-label": "タイトル" });
  const dueInput = el("input", { type: "date", value: item.dueDate ?? "", "aria-label": "期限" });
  const save = el("button", { type: "submit" }, "保存");
  const cancel = el("button", { type: "button" }, "キャンセル");
  cancel.addEventListener("click", () => { editingId = null; render(); });

  const formEl = el("form", { className: "edit-form" }, title, dueInput, save, cancel);
  formEl.addEventListener("submit", e => {
    e.preventDefault();
    act(async () => {
      Object.assign(item, await api("PATCH", `/todos/${item.id}`, {
        title: title.value, dueDate: dueInput.value || null,
      }));
      editingId = null;
    });
  });
  const li = el("li", {}, formEl);
  queueMicrotask(() => title.focus());
  return li;
}

// run a mutation, then re-render; on session expiry go back to the welcome screen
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
  const title = input.value.trim();
  if (!title) return;
  act(async () => {
    // new todos start as "todo" (未着手) on the server; newest first
    items.unshift(await api("POST", "/todos", { title, dueDate: due.value || null }));
    input.value = "";
    due.value = "";
  });
});

// ---------- boot ----------
api("GET", "/me").then(({ user }) => showWelcome(user)).catch(() => showWelcome(null));
