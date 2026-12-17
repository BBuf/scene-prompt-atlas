"use strict";

const {
  rows,
  groups,
  shortcuts,
  defaultTopic,
  collections,
  models,
  defaultModel,
} = JSON.parse(document.getElementById("atlas-data").textContent);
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
const pairs = new Map();
for (const row of filmed) {
  // A topic can have several inputs. Prefer one recorded with the default model.
  for (const a of [defaultFilm(row), ...row.videos]) {
    const b = row.videos.find((v) => comparable(a, v));
    if (b) {
      pairs.set(row.id, { clip: filmKey(a), pair: filmKey(b) });
      break;
    }
  }
}
const allTopics = -1,
  filmsOnly = -2,
  pairsOnly = -3;
let picked = null,
  currentRow,
  film,
  partner,
  matches = rows,
  toastTimer,
  filter = allTopics;

function option(el, label, value) {
  el.append(new Option(label, String(value)));
}
function modelName(id) {
  const { name, mode } = models[id];
  return mode ? name + " · " + mode : name;
}
function credit(video) {
  return models[video.model].provider + " · " + modelName(video.model);
}
function searchKey(text) {
  // Let "GPT6.3 Astra" find "GPT-6.3 Astra" without normalizing stored prompts.
  return text.toLowerCase().replace(/[\s·-]+/g, "");
}
function filmTerms(video) {
  return [video.title, video.bvid, credit(video)].join(" ");
}
function searchedFilm(row) {
  const q = searchKey($("search").value);
  if (!q) return;
  return row.videos?.find((v) => searchKey(filmTerms(v)).includes(q));
}
option($("kind"), "全部题材 · " + rows.length, allTopics);
if (filmed.length) option($("kind"), "有成片 · " + filmed.length, filmsOnly);
if (pairs.size) option($("kind"), "可对比 · " + pairs.size, pairsOnly);
for (const [slug, group] of series) {
  const label = slug === "baseline" ? group.name : "《" + group.name + "》";
  option($("kind"), label + " · " + group.ids.length, slug);
  const link = dom("a", "", label + " " + group.ids.length + " 景");
  link.href = slug + ".txt";
  link.download = group.name + "-Prompt.txt";
  $("animeDownload").after(link);
}
$("browseFilms").hidden = !filmed.length;
$("browseFilms").textContent = "浏览已有成片（" + filmed.length + "）→";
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
  $("quick").replaceChildren();
  for (const { id, label } of entries) {
    const button = dom("button", "", label);
    if (byId.get(id).videos) tagFilm(button);
    button.dataset.id = id;
    button.onclick = () => {
      if (!collection && (filter !== allTopics || $("search").value))
        setFilter(allTopics);
      activate(id);
    };
    $("quick").append(button);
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
  const q = searchKey($("search").value);
  const collection = series.get(filter);
  matches = collection
    ? collection.ids.map((id) => byId.get(id))
    : rows.filter(
        (x) =>
          (filter === allTopics ||
            x.group === filter ||
            (filter === filmsOnly && x.videos) ||
            (filter === pairsOnly && pairs.has(x.id))) &&
          searchKey(
            [
              x.no,
              x.title,
              x.nav,
              x.meta,
              x.key,
              groups[x.group].name,
              ...(x.videos || []).map(filmTerms),
            ].join(" "),
          ).includes(q),
      );
  const list = $("list");
  list.replaceChildren();
  $("total").textContent = matches.length + " 景";
  let cat = -1;
  if (collection) list.append(dom("div", "name", collection.name));
  for (const x of matches) {
    if (!collection && cat !== x.group) {
      cat = x.group;
      const name = dom("div", "name", groups[cat].name);
      name.prepend(dom("i", "diamond"));
      list.append(name);
    }
    const b = dom("button", "topic");
    b.dataset.id = x.id;
    b.append(dom("span", "num", x.no), dom("span", "", x.nav));
    b.title = x.title;
    if (x.videos) tagFilm(b);
    b.onclick = () => {
      closeCatalog();
      activate(x.id);
    };
    list.append(b);
  }
  if (!matches.length)
    list.append(dom("div", "nothing", "未找到场景，试试其他关键词。"));
  mark();
}

function closeCatalog() {
  if ($("drawer").open) $("drawer").close();
}
$("openCatalog").onclick = () => {
  $("drawer").append($("catalog"));
  $("drawer").showModal();
  mark();
};
$("closeCatalog").onclick = closeCatalog;
$("drawer").onclose = () => {
  $("shelf").append($("catalog"));
  mark();
};
$("drawer").onclick = (e) => {
  if (e.target === $("drawer")) closeCatalog();
};
window.addEventListener("resize", () => {
  if (window.innerWidth > 880) closeCatalog();
});
function mark() {
  document
    .querySelectorAll("[data-id]")
    .forEach((n) =>
      n.setAttribute("aria-current", String(+n.dataset.id === picked)),
    );
  const j = matches.findIndex((x) => x.id === picked);
  $("back").disabled = j <= 0;
  $("next").disabled = j < 0 || j === matches.length - 1;
  const rail = $("quick");
  const link = rail.querySelector('[aria-current="true"]');
  if (link && rail.clientWidth) {
    const left =
      link.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (left < 0 || left + link.offsetWidth > rail.clientWidth)
      rail.scrollLeft += left - (rail.clientWidth - link.offsetWidth) / 2;
  }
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
// Both players use the same markup. Give the second copy unique IDs before
// inserting it, and leave the original player and its links addressable.
function filmPane(root, suffix) {
  const pane = { root };
  root.id = "film" + suffix;
  for (const node of root.querySelectorAll("[id]")) {
    pane[node.id] = node;
    node.id += suffix;
  }
  pane.filmCover.onerror = () => {
    pane.filmCover.hidden = true;
  };
  return pane;
}
const first = filmPane($("film"), "");
const second = filmPane(first.root.cloneNode(true), "B");
first.root.after(second.root);
second.root.setAttribute("aria-label", "对比成片");
second.modelPick.setAttribute("aria-label", "选择对比模型");
second.filmPick.setAttribute("aria-label", "选择对比成片");

function stopPlayer(pane) {
  pane.player.replaceChildren();
  pane.player.hidden = true;
  pane.playFilm.hidden = false;
}

// The handbook stays local until the visitor plays an individual film.
function playFilm(pane, video) {
  if (!video || pane.player.firstChild) return;
  const src = new URL("https://player.bilibili.com/player.html");
  src.search = new URLSearchParams({
    bvid: video.bvid,
    p: video.page,
    autoplay: 1,
    danmaku: 0,
  });
  const frame = dom("iframe");
  frame.title = "B 站播放器 · " + credit(video) + " · " + video.title;
  frame.allow = "autoplay; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.src = src.href;
  pane.playFilm.hidden = true;
  pane.player.hidden = false;
  pane.player.replaceChildren(frame);
  frame.focus({ preventScroll: true });
  const target = partner ? pane.root : $("comparison");
  const bounds = target.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > window.innerHeight)
    target.scrollIntoView({ block: "start" });
}

function filmKey(video) {
  return video.bvid + (video.page === 1 ? "" : "-p" + video.page);
}
function defaultFilm(row) {
  return row.videos?.find((v) => v.model === defaultModel) || row.videos?.[0];
}

// Even a one-character change starts a separate group. Missing inputs cannot
// establish equality. Every caller supplies clips from one topic only.
function samePrompt(a, b) {
  return !!a?.inputKey && a.inputKey === b?.inputKey;
}
function comparable(a, b) {
  return samePrompt(a, b) && a.model !== b.model;
}

function switchFilm(pane, clip) {
  if (!clip) return;
  let a = pane === first ? clip : film;
  let b = pane === second ? clip : partner;
  if (b && a.model === b.model && samePrompt(a, b)) {
    // Choosing the opposite model swaps the two recordings, including takes.
    [a, b] = [partner, film];
  }
  activate(picked, {
    clip: filmKey(a),
    pair: comparable(a, b) ? filmKey(b) : null,
    noScroll: true,
  });
}

function setChoices(pane, video, peers, videos) {
  // The model selector never changes the actual prompt.
  pane.modelPick.replaceChildren();
  const providers = new Map();
  for (const id of new Set(peers.map((v) => v.model))) {
    const provider = models[id].provider;
    if (!providers.has(provider)) {
      const group = dom("optgroup");
      group.label = provider;
      providers.set(provider, group);
      pane.modelPick.append(group);
    }
    option(providers.get(provider), modelName(id), id);
  }
  pane.provider.textContent = models[video.model].provider;
  pane.modelPick.value = video.model;
  pane.modelPick.onchange = () =>
    switchFilm(
      pane,
      peers.find((v) => v.model === pane.modelPick.value),
    );

  // Other takes (and other inputs on the primary card) stay reachable without
  // being counted as additional models for the current original.
  const takes = peers.filter((v) => v.model === video.model);
  const others = pane === first ? videos.filter((v) => !peers.includes(v)) : [];
  pane.filmPick.replaceChildren();
  pane.filmPick.hidden = takes.length === 1 && !others.length;
  pane.filmTitle.hidden = !pane.filmPick.hidden;
  if (pane.filmPick.hidden) return;
  const addClips = (clips, label) => {
    if (!clips.length) return;
    const group = dom("optgroup");
    group.label = label;
    for (const clip of clips) {
      const part = clip.page > 1 ? " · P" + clip.page : "";
      const detail = clips === others ? " · " + modelName(clip.model) : "";
      const duplicate = clips.some(
        (v) => v !== clip && v.title === clip.title && v.page === clip.page,
      );
      const id = duplicate ? " · " + clip.bvid : "";
      option(group, clip.title + part + detail + id, filmKey(clip));
    }
    pane.filmPick.append(group);
  };
  addClips(takes, "当前模型与输入");
  addClips(others, "本题其他记录（输入不同或未收录）");
  pane.filmPick.value = filmKey(video);
  pane.filmPick.onchange = () =>
    switchFilm(
      pane,
      videos.find((v) => filmKey(v) === pane.filmPick.value),
    );
}

function setPane(pane, video, previous, peers, videos) {
  pane.root.hidden = !video;
  pane.shareFilm.textContent = partner ? "复制单片链接" : "复制成片链接";
  if (video) setChoices(pane, video, peers, videos);
  if (previous === video) return;
  stopPlayer(pane);
  pane.filmCover.hidden = true;
  pane.filmCover.removeAttribute("src");
  pane.watch.removeAttribute("href");
  pane.filmCredits.hidden = !video?.credits;
  if (video?.credits) pane.filmCredits.href = video.credits;
  else pane.filmCredits.removeAttribute("href");
  if (!video) {
    pane.filmPick.replaceChildren();
    pane.modelPick.replaceChildren();
    pane.playFilm.onclick = pane.shareFilm.onclick = null;
    return;
  }
  const page = video.page === 1 ? "" : "?p=" + video.page;
  pane.watch.href = "https://www.bilibili.com/video/" + video.bvid + "/" + page;
  pane.playFilm.setAttribute(
    "aria-label",
    "播放成片 " + video.title + " · " + modelName(video.model),
  );
  pane.playFilm.onclick = () => playFilm(pane, video);
  pane.shareFilm.onclick = () => shareFilm(video);
  pane.filmTitle.textContent = video.title;
  pane.filmTitle.classList.toggle("bookTitle", video.title.startsWith("《"));
  pane.filmCaption.textContent = video.caption || "";
  pane.filmCaption.hidden = !video.caption;
  pane.filmNote.textContent =
    video.matchesText === false
      ? "本片使用早期文案制作。"
      : video.matchesText
        ? "本片使用当前 Prompt 制作。"
        : "本片的制作输入待核实。";
  pane.duration.textContent = video.duration || "";
  pane.duration.hidden = !video.duration;
  if (video.cover) {
    pane.filmCover.src = video.cover;
    pane.filmCover.hidden = false;
  }
}

function setFilm(row, video, other) {
  const peers = (row.videos || []).filter(
    (v) => v === video || samePrompt(video, v),
  );
  const count = new Set(peers.map((v) => v.model)).size;
  const previous = film,
    previousPartner = partner;
  film = video;
  partner = other;
  setPane(first, film, previous, peers, row.videos);
  setPane(second, partner, previousPartner, peers, row.videos);
  $("comparison").classList.toggle("withFilm", !!film);
  $("comparison").classList.toggle("paired", !!partner);
  $("emptyFilm").hidden = !!film;
  $("compareTools").hidden = count < 2;
  $("compareNote").textContent =
    count > 1 ? "同一制作输入 · " + count + " 种模型配置" : "";
  $("compareToggle").textContent = partner ? "收起对比" : "并排对比";
  $("compareToggle").setAttribute("aria-expanded", String(!!partner));
  $("sharePair").hidden = !partner;
  $("compareToggle").onclick = () => {
    const candidate = !partner && peers.find((v) => comparable(film, v));
    activate(picked, {
      clip: filmKey(film),
      pair: candidate ? filmKey(candidate) : null,
      noScroll: true,
    });
  };
}

function activate(id, opts = {}) {
  const x = byId.get(id);
  if (!x) return;
  if (filter === pairsOnly && !opts.clip) opts = { ...opts, ...pairs.get(id) };
  const pinned = x.videos?.find((v) => filmKey(v) === opts.clip);
  const video = pinned || searchedFilm(x) || defaultFilm(x);
  const other =
    pinned &&
    x.videos.find((v) => filmKey(v) === opts.pair && comparable(pinned, v));
  const changed = currentRow !== x || film !== video || partner !== other;
  currentRow = x;
  if (changed) setFilm(x, video, other);
  picked = id;
  $("folio").textContent = "第 " + x.no + " 景";
  $("position").textContent = groups[x.group].name;
  $("title").textContent = x.title;
  $("title").classList.toggle("bookTitle", x.title.startsWith("《"));
  $("key").textContent = x.key;
  $("label").textContent = "4K · 约 " + x.duration;
  $("prompt").textContent = x.rec + x.tail;
  $("counter").textContent =
    Array.from((x.rec + x.tail).replace(/\s/g, "")).length + " 字";
  $("why").textContent = x.focus;
  $("check").textContent = x.check;
  $("manual").hidden = true;
  hideToast();
  document.title = x.no + " " + x.nav + " · 用 GPT 复原";
  mark();
  if (!opts.noScroll && window.scrollY > 0) window.scrollTo(0, 0);
  if (!opts.noHash) updateHash();
}

// A BV number plus part pins one run, even after the default model changes.
function filmPath(video, other) {
  return "/" + filmKey(video) + (other ? "~" + filmKey(other) : "");
}
function linkHash() {
  const row = currentRow;
  const clip =
    partner || film !== defaultFilm(row) ? filmPath(film, partner) : "";
  const prefix = series.has(filter) ? filter + "/" : "";
  return "#" + prefix + row.no + clip;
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
    /^([0-9]+)(?:\/(BV[0-9A-Za-z]{10}(?:-p[0-9]+)?)(?:~(BV[0-9A-Za-z]{10}(?:-p[0-9]+)?))?)?(?:\/(original|proposal))?$/.exec(
      parts.join("/"),
    );
  const valid =
    match &&
    byId.has(Number(match[1])) &&
    (!collection || collection.ids.includes(Number(match[1])));
  setFilter(group);
  activate(valid ? Number(match[1]) : (collection?.ids[0] ?? defaultTopic), {
    noHash: true,
    clip: valid && match[2],
    pair: valid && match[3],
  });
  if (match && !byId.has(Number(match[1]))) {
    updateHash();
    message("原选题已不在目录中，已打开" + currentRow.nav + "。");
  } else if (valid && match[4]) {
    // Preserve shared links created before the single-text layout.
    updateHash();
  }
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
  else if (
    film &&
    searchedFilm(byId.get(picked)) &&
    !searchKey(filmTerms(film)).includes(searchKey($("search").value))
  )
    activate(picked, { noScroll: true });
  else if (leavingSeries)
    activate(picked, {
      noScroll: true,
      clip: film && filmKey(film),
      pair: partner && filmKey(partner),
    });
};
$("search").onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    setFilter(allTopics);
  }
  if (e.key === "Enter" && matches.length) {
    activate(matches[0].id);
    $("search").blur();
    closeCatalog();
  }
};
$("kind").onchange = () => {
  const value = $("kind").value;
  const i = series.has(value) ? value : Number(value);
  setFilter(i);
  activate(i === allTopics ? picked : matches[0].id);
};
$("back").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("browseFilms").onclick = () => {
  setFilter(filmsOnly);
  if (matches.length) activate(matches[0].id);
};
function shareUrl(suffix = "") {
  const url =
    location.protocol === "file:"
      ? new URL("https://bbuf.github.io/scene-prompt-atlas/")
      : new URL(location.href);
  url.search = "";
  url.hash = "#" + currentRow.no + suffix;
  return url.href;
}
function shareFilm(video, other) {
  if (!video) return;
  copy(
    "shareFilm",
    other ? "已复制双片链接" : "已复制成片链接",
    shareUrl(filmPath(video, other)),
  );
}
$("shareTopic").onclick = () =>
  copy("shareTopic", "已复制本景链接", shareUrl());
$("sharePair").onclick = () => shareFilm(film, partner);
$("copyAll").onclick = () => copy("prompt", "已复制完整 Prompt");
addEventListener("keydown", (e) => {
  if (
    $("drawer").open ||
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
  if (enable) {
    stopPlayer(first);
    stopPlayer(second);
  }
  document.body.classList.toggle("show", enable);
  if (!enable) mark();
  (enable ? $("exit") : $("present")).focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
$("present").onclick = () => display(true);
$("exit").onclick = () => display(false);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("show"))
    display(false);
});
