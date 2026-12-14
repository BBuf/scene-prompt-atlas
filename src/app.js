"use strict";

const { rows, groups, shortcuts, defaultTopic } = JSON.parse(
  document.getElementById("atlas-data").textContent,
);
const $ = (s) => document.getElementById(s),
  dom = (tag, cls, title) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (title) n.textContent = title;
    return n;
  };
const byId = new Map(rows.map((x) => [x.id, x]));
let picked = defaultTopic,
  mode = "proposal",
  matches = rows,
  toastTimer,
  filter = -1;

function option(el, label, value) {
  el.add(new Option(label, String(value)));
}
option($("kind"), "全部题材 · " + rows.length, -1);
groups.forEach((g, i) => option($("kind"), g.name + " · " + g.ids.length, i));
for (const { id, label } of shortcuts) {
  const b = dom("button", "", label);
  b.dataset.id = id;
  b.onclick = () => {
    setFilter(-1);
    activate(id);
  };
  $("quick").append(b);
}
function setFilter(i) {
  filter = i;
  $("kind").value = String(filter);
  $("search").value = "";
  makeList();
}
function makeList() {
  const q = $("search").value.trim().toLowerCase();
  matches = rows.filter(
    (x) =>
      (filter === -1 || x.group === filter) &&
      [x.no, x.title, x.nav, x.meta, x.key, groups[x.group].name]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const list = $("list"),
    menu = $("mobilePick");
  list.replaceChildren();
  menu.replaceChildren();
  let cat = -1;
  for (const x of matches) {
    if (cat !== x.group) {
      cat = x.group;
      list.append(dom("div", "name", groups[cat].name));
    }
    const b = dom("button", "topic");
    b.dataset.id = x.id;
    b.append(dom("span", "num", x.no), dom("span", "", x.nav));
    b.onclick = () => activate(x.id);
    list.append(b);
    option(menu, x.no + "　" + x.title, x.id);
  }
  if (!matches.length) {
    const empty = dom("div", "", "没有找到这一题。换个关键词试试。");
    empty.id = "nothing";
    list.append(empty);
    option(menu, "无匹配题目", "");
  }
  menu.disabled = !matches.length;
  menu.value = matches.length ? String(picked) : "";
  mark();
}
function mark() {
  document
    .querySelectorAll("[data-id]")
    .forEach((n) =>
      n.setAttribute("aria-current", String(+n.dataset.id === picked)),
    );
  const j = matches.findIndex((x) => x.id === picked);
  $("back").disabled = j <= 0;
  $("next").disabled = j < 0 || j === matches.length - 1;
  const l = $("list"),
    n = l.querySelector('[aria-current="true"]');
  if (n && l.clientHeight) {
    const a = l.getBoundingClientRect(),
      b = n.getBoundingClientRect();
    if (b.top < a.top + 4 || b.bottom > a.bottom - 4)
      l.scrollTop += b.top - a.top - l.clientHeight * 0.38;
  }
}
function hideToast() {
  clearTimeout(toastTimer);
  $("msg").hidden = true;
}
function message(s) {
  hideToast();
  $("msg").textContent = s;
  $("msg").hidden = false;
  toastTimer = setTimeout(hideToast, 1900);
}
function draw() {
  const x = byId.get(picked);
  const orig = mode === "original";
  $("original").setAttribute("aria-pressed", String(orig));
  $("proposal").setAttribute("aria-pressed", String(!orig));
  $("proposal").textContent = x.unchanged ? "沿用原句" : "建议版";
  $("lead").textContent = orig ? x.lead : x.rec;
  $("tail").textContent = x.tail;
  $("counter").textContent = Array.from($("prompt").textContent).length + " 字";
  $("details").textContent = x.unchanged
    ? "　·　两个版本内容相同"
    : "　·　画质和盲评结尾相同";
  $("manual").hidden = true;
  hideToast();
}
function activate(id, opts = {}) {
  const x = byId.get(id);
  if (!x) return;
  picked = id;
  const g = groups[x.group];
  $("position").textContent = g.name + "　/　手册第 " + x.no + " 题";
  $("key").textContent = x.key;
  $("title").textContent = x.title;
  $("guidance").textContent = g.desc;
  $("whyTitle").textContent = x.unchanged ? "建议沿用原句" : "为什么这样改";
  $("why").textContent = x.reason;
  $("check").textContent = x.check;
  $("reviewPanel").open = false;
  $("reviewPanel").querySelector("summary").textContent =
    g.slug === "anime" ? "可选 · 把原作核对和盲评分开" : "可选 · 样片复审建议";
  $("review").textContent = x.brief;
  $("mobilePick").value = id;
  document.title = x.no + " " + x.nav + " · 用 GPT 复原";
  mark();
  draw();
  if (!opts.noScroll && window.scrollY > 0) window.scrollTo(0, 0);
  if (!opts.noHash) updateHash();
}

// Keep links stable even if groups are reordered or a topic moves between them.
function updateHash() {
  const hash =
    "#" + byId.get(picked).no + (mode === "original" ? "/original" : "");
  if (hash === location.hash) return;
  try {
    history.replaceState(null, "", hash);
  } catch {
    // Some browsers restrict history changes when opening a local file.
  }
}

function openHash() {
  const match = /^#([0-9]+)(\/original)?$/.exec(location.hash);
  const id = match && Number(match[1]);
  mode = byId.has(id) && match[2] ? "original" : "proposal";
  setFilter(-1);
  activate(byId.has(id) ? id : defaultTopic, { noHash: true });
}

function selectVersion(version) {
  mode = version;
  draw();
  updateHash();
}

function step(dir) {
  const a = matches.findIndex((x) => x.id === picked);
  if (a >= 0 && matches[a + dir]) activate(matches[a + dir].id);
}
async function copy(id, msg) {
  const s = $(id).textContent;
  $("manual").hidden = true;
  try {
    await navigator.clipboard.writeText(s);
    message(msg);
  } catch {
    const t = $("manual");
    t.value = s;
    t.hidden = false;
    t.focus();
    t.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    if (ok) {
      t.hidden = true;
      message(msg);
    } else message("已选中文字，可用系统复制命令。");
  }
}
$("search").oninput = () => {
  filter = -1;
  $("kind").value = "-1";
  makeList();
  if (matches.length && !matches.some((x) => x.id === picked))
    activate(matches[0].id, { noScroll: true });
};
$("search").onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    setFilter(-1);
  }
  if (e.key === "Enter" && matches.length) {
    activate(matches[0].id);
    $("search").blur();
  }
};
$("kind").onchange = () => {
  const i = +$("kind").value;
  setFilter(i);
  activate(i === -1 ? picked : matches[0].id);
};
$("mobilePick").onchange = () => activate(+$("mobilePick").value);
$("back").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("proposal").onclick = () => selectVersion("proposal");
$("original").onclick = () => selectVersion("original");
$("copyAll").onclick = () => copy("prompt", "已复制完整 Prompt");
$("copyLead").onclick = () => copy("lead", "已复制开头");
$("copyReview").onclick = () => copy("review", "已复制复审建议");
addEventListener("keydown", (e) => {
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
  )
    return;
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
addEventListener("hashchange", openHash);
openHash();
function display(enable) {
  document.body.classList.toggle("show", enable);
  (enable ? $("exit") : $("present")).focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
$("present").onclick = () => display(true);
$("exit").onclick = () => display(false);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("show"))
    display(false);
});
