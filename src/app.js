"use strict";

const { rows, groups, shortcuts, defaultTopic, collections } = JSON.parse(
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
const series = new Map(Object.entries(collections));
const filmed = rows.filter((row) => row.videos?.length);
const allTopics = -1,
  filmsOnly = -2;
const regularNote = $("footnote").textContent.trim();
let picked = null,
  film,
  mode = "proposal",
  matches = rows,
  toastTimer,
  filter = allTopics;

function option(el, label, value) {
  el.add(new Option(label, String(value)));
}
option($("kind"), "全部题材 · " + rows.length, allTopics);
if (filmed.length) option($("kind"), "有成片 · " + filmed.length, filmsOnly);
for (const [slug, group] of series) {
  const label = "《" + group.name + "》";
  option($("kind"), label + " · " + group.ids.length, slug);
  const link = dom("a", "", label + " " + group.ids.length + " 题 ↓");
  link.href = slug + ".txt";
  link.download = group.name + "-Prompt.txt";
  $("animeDownload").after(link);
}
$("browseFilms").hidden = !filmed.length;
$("browseFilms").textContent = "看已有成片（" + filmed.length + "）→";
function tagFilm(button) {
  const marker = dom("span", "filmMark");
  marker.setAttribute("role", "img");
  marker.setAttribute("aria-label", "有成片");
  marker.title = "有成片";
  button.append(marker);
}
groups.forEach((g, i) => option($("kind"), g.name + " · " + g.ids.length, i));
function makeShortcuts() {
  const collection = series.get(filter);
  const entries = collection
    ? collection.ids.map((id) => ({ id, label: byId.get(id).nav }))
    : shortcuts;
  $("quick").classList.toggle("series", !!collection);
  $("quick").replaceChildren();
  for (const { id, label } of entries) {
    const b = dom("button", "", label);
    if (byId.get(id).videos) tagFilm(b);
    b.dataset.id = id;
    b.onclick = () => {
      if (!collection && (filter !== allTopics || $("search").value))
        setFilter(allTopics);
      activate(id);
    };
    $("quick").append(b);
  }
  if (!collection) {
    for (const [slug, group] of series) {
      const b = dom("button", "seriesLink", group.name);
      b.title = "浏览《" + group.name + "》全部 " + group.ids.length + " 题";
      b.onclick = () => {
        setFilter(slug);
        activate(group.ids[0]);
      };
      $("quick").append(b);
    }
  }
}
function setFilter(i) {
  filter = i;
  $("kind").value = String(filter);
  $("search").value = "";
  makeShortcuts();
  makeList();
}
function makeList() {
  const q = $("search").value.trim().toLowerCase();
  matches = rows.filter(
    (x) =>
      (filter === allTopics ||
        x.group === filter ||
        series.get(filter)?.ids.includes(x.id) ||
        (filter === filmsOnly && x.videos)) &&
      [
        x.no,
        x.title,
        x.nav,
        x.meta,
        x.key,
        groups[x.group].name,
        ...(x.videos || []).map((v) => v.title + " " + v.bvid),
      ]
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
    if (x.videos) tagFilm(b);
    b.onclick = () => activate(x.id);
    list.append(b);
    option(menu, x.no + (x.videos ? " ▶ " : "　") + x.title, x.id);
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
// The handbook stays local until someone explicitly chooses to play a film.
function stopPlayer() {
  $("player").replaceChildren();
  $("player").hidden = true;
  $("playFilm").hidden = false;
}

function playFilm() {
  if (!film || $("player").firstChild) return;
  const src = new URL("https://player.bilibili.com/player.html");
  src.search = new URLSearchParams({
    bvid: film.bvid,
    p: film.page,
    autoplay: 1,
    danmaku: 0,
  });
  const frame = dom("iframe");
  frame.title = "B 站播放器 · " + film.title;
  frame.allow = "autoplay; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.src = src.href;
  $("playFilm").hidden = true;
  $("player").hidden = false;
  $("player").replaceChildren(frame);
  frame.focus({ preventScroll: true });
  // On a phone, bring the player and the text below it into the same viewport.
  const spread = $("comparison");
  const bounds = spread.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
    spread.scrollIntoView({ block: "start" });
  }
}

function filmKey(video) {
  return video.bvid + (video.page === 1 ? "" : "-p" + video.page);
}

function setFilm(row, video) {
  stopPlayer();
  film = video;
  $("comparison").classList.toggle("withFilm", !!film);
  $("film").hidden = !film;
  $("emptyFilm").hidden = !!film;
  $("published").hidden = !film?.prompt;
  $("filmPick").replaceChildren();
  $("filmCover").hidden = true;
  $("filmCover").removeAttribute("src");
  $("watch").removeAttribute("href");
  $("footnote").textContent = regularNote;
  if (!film) return;

  const page = film.page === 1 ? "" : "?p=" + film.page;
  $("watch").href = "https://www.bilibili.com/video/" + film.bvid + "/" + page;
  $("playFilm").setAttribute("aria-label", "播放成片 " + film.title);
  $("filmTitle").textContent = film.title;
  $("filmTitle").classList.toggle("bookTitle", film.title.startsWith("《"));
  $("filmTitle").hidden = row.videos.length > 1;
  $("filmPick").hidden = row.videos.length === 1;
  if (row.videos.length > 1) {
    for (const clip of row.videos)
      option($("filmPick"), clip.title, filmKey(clip));
    $("filmPick").value = filmKey(film);
  }
  $("filmCaption").textContent = film.caption || "";
  $("filmCaption").hidden = !film.caption;
  $("duration").textContent = film.duration || "";
  if (film.cover) {
    $("filmCover").src = film.cover;
    $("filmCover").hidden = false;
  }
  $("footnote").textContent = film.prompt
    ? "原始 Prompt 取自本片的 B 站简介。手册原版和建议版供创作时参考。"
    : "这条视频的原始 Prompt 暂未收录。页面展示的是手册中的参考版本。";
}

function defaultMode(video) {
  return video?.prompt ? "published" : "proposal";
}

function draw() {
  const x = byId.get(picked);
  const published = mode === "published";
  const orig = mode === "original";
  for (const tab of ["published", "original", "proposal"]) {
    $(tab).setAttribute("aria-pressed", String(mode === tab));
  }
  $("proposal").textContent = x.unchanged && !film ? "沿用原句" : "建议版";
  if (published) {
    // Never add the handbook's current quality clause to a past submission.
    const hasLead = film.prompt.startsWith(x.lead);
    $("lead").textContent = hasLead ? x.lead : film.prompt;
    $("tail").textContent = hasLead ? film.prompt.slice(x.lead.length) : "";
    $("copyLead").hidden = !hasLead;
  } else {
    $("lead").textContent = orig ? x.lead : x.rec;
    $("tail").textContent = x.tail;
    $("copyLead").hidden = false;
  }
  $("counter").textContent = Array.from($("prompt").textContent).length + " 字";
  const note = published
    ? "B 站简介原文"
    : x.unchanged
      ? "手册两版相同"
      : film
        ? "手册参考"
        : "画质和盲评结尾相同";
  $("details").textContent = "　·　" + note;
  $("manual").hidden = true;
  hideToast();
}

function activate(id, opts = {}) {
  const x = byId.get(id);
  if (!x) return;
  const video =
    x.videos?.find((v) => filmKey(v) === opts.clip) || x.videos?.[0];
  const changed = picked !== id || film !== video;
  if (changed) setFilm(x, video);
  if (opts.version) mode = opts.version;
  else if (changed || opts.reset) mode = defaultMode(video);
  picked = id;
  const g = groups[x.group];
  $("position").textContent =
    (series.get(filter)?.name || g.name) + "　/　手册第 " + x.no + " 题";
  $("key").textContent = x.key;
  $("title").textContent = x.title;
  $("guidance").textContent = g.desc;
  $("whyTitle").textContent = film
    ? "手册里的建议"
    : x.unchanged
      ? "建议沿用原句"
      : "为什么这样改";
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

// Short topic links open the first published film. Clip links survive reordering.
function linkHash(pinFilm = false) {
  const row = byId.get(picked);
  const clip =
    film && (pinFilm || film !== row.videos[0]) ? "/" + filmKey(film) : "";
  const version = pinFilm || mode === defaultMode(film) ? "" : "/" + mode;
  const prefix = !pinFilm && series.has(filter) ? filter + "/" : "";
  return "#" + prefix + row.no + clip + version;
}

function updateHash() {
  const hash = linkHash();
  if (hash === location.hash) return;
  try {
    history.replaceState(null, "", hash);
  } catch {
    // Some browsers restrict history changes when opening a local file.
  }
}

function openHash() {
  const parts = location.hash.slice(1).split("/");
  const collection = series.get(parts[0]);
  const group = collection ? parts.shift() : allTopics;
  const match =
    /^([0-9]+)(?:\/(BV[0-9A-Za-z]{10}(?:-p[0-9]+)?))?(?:\/(original|proposal))?$/.exec(
      parts.join("/"),
    );
  const valid =
    match &&
    byId.has(Number(match[1])) &&
    (!collection || collection.ids.includes(Number(match[1])));
  setFilter(group);
  activate(valid ? Number(match[1]) : (collection?.ids[0] ?? defaultTopic), {
    noHash: true,
    reset: true,
    clip: valid && match[2],
    version: valid && match[3],
  });
}

function selectVersion(version) {
  if (version === "published" && !film?.prompt) return;
  mode = version;
  draw();
  updateHash();
}

function step(dir) {
  const a = matches.findIndex((x) => x.id === picked);
  if (a >= 0 && matches[a + dir]) activate(matches[a + dir].id);
}
async function copy(id, msg, s = $(id).textContent) {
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
  const leavingSeries = series.has(filter);
  filter = allTopics;
  if (leavingSeries) makeShortcuts();
  $("kind").value = "-1";
  makeList();
  if (matches.length && !matches.some((x) => x.id === picked))
    activate(matches[0].id, { noScroll: true });
  else if (leavingSeries) updateHash();
};
$("search").onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    setFilter(allTopics);
  }
  if (e.key === "Enter" && matches.length) {
    activate(matches[0].id);
    $("search").blur();
  }
};
$("kind").onchange = () => {
  const value = $("kind").value;
  const i = series.has(value) ? value : Number(value);
  setFilter(i);
  activate(i === allTopics ? picked : matches[0].id);
};
$("mobilePick").onchange = () => activate(+$("mobilePick").value);
$("back").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("playFilm").onclick = playFilm;
$("filmCover").onerror = () => {
  $("filmCover").hidden = true;
};
$("filmPick").onchange = () =>
  activate(picked, { clip: $("filmPick").value, noScroll: true });
$("browseFilms").onclick = () => {
  setFilter(filmsOnly);
  if (matches.length) activate(matches[0].id);
};
$("shareFilm").onclick = () => {
  if (!film) return;
  const url =
    location.protocol === "file:"
      ? new URL("https://bbuf.github.io/scene-prompt-atlas/")
      : new URL(location.href);
  url.search = "";
  url.hash = linkHash(true);
  copy("shareFilm", "已复制成片与原始 Prompt 的链接", url.href);
};
$("published").onclick = () => selectVersion("published");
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
  if (enable) stopPlayer();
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
