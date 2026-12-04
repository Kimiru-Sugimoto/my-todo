const KEY = "my-todo.items";
const form = document.getElementById("form");
const input = document.getElementById("input");
const list = document.getElementById("list");
const count = document.getElementById("count");

let items = load();

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
}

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

render();
