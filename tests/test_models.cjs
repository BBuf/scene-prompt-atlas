// Optional browser-logic regression test. The synthetic clips only exist in memory.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync("docs/index.html", "utf8");
const raw = html.match(/id="atlas-data">([\s\S]*?)<\/script>/)[1];
const data = JSON.parse(raw);
const byId = new Map(data.rows.map((row) => [row.id, row]));
const promptText = (row) => row.rec + row.tail;
const topic = byId.get(50);
const lampText = promptText(topic);
const lamp = topic.videos.find((v) => v.bvid === "BV138CQzdEEs");
assert(lamp.inputKey);
const url = "https://bbuf.github.io/scene-prompt-atlas/";
const a = lamp.model,
  b = "test-b",
  c = "test-c";
const clip = {
  model: b,
  bvid: "BV0000000002",
  title: "Test B",
  page: 1,
  inputKey: lamp.inputKey,
  matchesText: lamp.matchesText,
};
const pair = "#50/" + lamp.bvid + "~" + clip.bvid;

function open(hash = "") {
  let copied;
  const errors = [];
  const page = new JSDOM(
    html.replace(raw, () => JSON.stringify(data)),
    {
      url: url + hash,
      runScripts: "dangerously",
      beforeParse(w) {
        w.HTMLElement.prototype.scrollIntoView = () => {};
        w.scrollTo = () => {};
        w.HTMLDialogElement.prototype.showModal = function () {
          this.open = true;
        };
        w.HTMLDialogElement.prototype.close = function () {
          this.open = false;
          this.dispatchEvent(new w.Event("close"));
        };
        w.addEventListener("error", (e) => errors.push(e.message));
        Object.defineProperty(w.navigator, "clipboard", {
          value: {
            writeText: async (s) => {
              copied = s;
            },
          },
        });
      },
    },
  );
  const w = page.window;
  const el = (id) => w.document.getElementById(id);
  const click = (id) => el(id).click();
  const pick = (id) => {
    const button = el("list").querySelector(`button[data-id="${id}"]`);
    assert(button, `Missing topic ${id} in catalog`);
    button.click();
  };
  const change = (id, value) => {
    el(id).value = value;
    assert.equal(el(id).value, value);
    el(id).dispatchEvent(new w.Event(id === "search" ? "input" : "change"));
  };
  const copy = (id) => {
    copied = undefined;
    click(id);
    return copied;
  };
  const close = () => {
    // Let the copy confirmation finish before tearing down its document.
    setImmediate(() => {
      assert.deepEqual(errors, []);
      w.close();
    });
  };
  return { w, el, change, click, pick, copy, close };
}

// A topic has one text regardless of the selected recording or collection.
const catalog = open();
assert.equal(catalog.el("quick").firstElementChild.dataset.id, "56");
const cityId = "BV1AMmdzwEFM";
for (const hash of ["", "#56/" + cityId, "#fanren", "#baseline/56"]) {
  const city = open(hash);
  assert.equal(city.el("title").textContent, "《凡人修仙传》天星城");
  assert.equal(city.el("prompt").textContent, promptText(byId.get(56)));
  assert.equal(city.el("duration").textContent, "02:37");
  assert.equal(city.el("modelPick").value, "gpt-6-3-astra-persistent");
  assert.match(city.el("filmNote").textContent, /当前 Prompt/);
  assert.equal(city.el("filmCover").src, url + "covers/" + cityId + ".jpg");
  assert.equal(city.el("watch").href, "https://www.bilibili.com/video/" + cityId + "/");
  assert.equal(city.copy("shareFilm"), url + "#56/" + cityId);
  assert.equal(city.copy("shareTopic"), url + "#56");
  assert.equal(city.el("player").firstChild, null);
  city.click("playFilm");
  const player = new URL(city.el("player").firstChild.src);
  assert.equal(player.hostname, "player.bilibili.com");
  assert.equal(player.searchParams.get("bvid"), cityId);
  assert.equal(player.searchParams.get("p"), "1");
  city.close();
}
for (const row of data.rows) {
  catalog.pick(row.id);
  assert.equal(catalog.el("prompt").textContent, promptText(row));
  assert.equal(catalog.copy("copyAll"), promptText(row));
  assert.equal(catalog.copy("shareTopic"), url + "#" + row.no);
  assert(catalog.el("label").textContent.includes(row.duration));
}
catalog.click("openCatalog");
assert(catalog.el("drawer").open);
assert(catalog.el("drawer").contains(catalog.el("catalog")));
catalog.pick(24);
assert.equal(catalog.w.location.hash, "#24");
assert(!catalog.el("drawer").open);
assert(catalog.el("shelf").contains(catalog.el("catalog")));
assert.equal(catalog.copy("copyAll"), promptText(byId.get(24)));
catalog.close();

// A retired link must not leave its old number on the fallback topic.
for (const hash of ["#28", "#44/proposal", "#baseline/28"]) {
  const page = open(hash);
  const inSeries = hash.startsWith("#baseline/");
  const fallback = byId.get(inSeries ? data.collections.baseline.ids[0] : data.defaultTopic);
  assert.equal(page.w.location.hash, (inSeries ? "#baseline/" : "#") + fallback.no);
  assert.equal(page.el("prompt").textContent, promptText(fallback));
  assert.equal(page.el("msg").hidden, false);
  page.close();
}

for (const hash of [
  "#50/original",
  "#50/proposal",
  "#23/proposal",
  "#49/original",
]) {
  const page = open(hash);
  const row = byId.get(Number(hash.slice(1, 3)));
  assert.equal(page.w.location.hash, "#" + row.no);
  assert.equal(page.copy("copyAll"), promptText(row));
  page.close();
}

const baseline = open("#baseline");
const ids = data.collections.baseline.ids;
const entries = ids.map((id) => byId.get(id));
assert.equal(
  fs.readFileSync("docs/baseline.txt", "utf8"),
  entries
    .map((r) => r.no + "　" + r.title + "\n" + promptText(r))
    .join("\n\n") + "\n",
);
assert.equal(baseline.el("kind").value, "baseline");
assert.deepEqual(
  [...baseline.el("list").querySelectorAll("button[data-id]")].map(
    (b) => +b.dataset.id,
  ),
  ids,
);
for (const [index, row] of entries.entries()) {
  assert.equal(baseline.el("prompt").textContent, promptText(row));
  assert.equal(baseline.copy("copyAll"), promptText(row));
  assert.equal(baseline.copy("shareTopic"), url + "#" + row.no);
  if (index < entries.length - 1) baseline.click("next");
}
assert.equal(baseline.w.location.hash, "#baseline/77");
assert(baseline.el("next").disabled);
baseline.change("search", "米易枇杷园");
assert.equal(baseline.w.location.hash, "#77");
assert.equal(baseline.copy("copyAll"), promptText(byId.get(77)));
baseline.change("kind", "baseline");
baseline.pick(56);
assert.equal(baseline.w.location.hash, "#baseline/56");
baseline.change("kind", "-1");
assert.equal(baseline.copy("copyAll"), promptText(byId.get(56)));
baseline.close();

const orchard = open("#77/BV18RCXztER4");
assert.equal(
  orchard.w.document.querySelector("a.seasonLink").href,
  "https://space.bilibili.com/30455390/lists/9803510?type=season",
);
assert.equal(orchard.copy("copyAll"), promptText(byId.get(77)));
assert.equal(orchard.copy("shareFilm"), url + "#77/BV18RCXztER4");
assert.equal(orchard.el("modelPick").value, a);
assert.match(orchard.el("filmNote").textContent, /早期/);
assert.equal(orchard.copy("shareTopic"), url + "#77");
assert(!orchard.el("filmCredits").hidden);
assert.equal(orchard.el("filmCredits").href, url + "credits/BV18RCXztER4.html");
assert.equal(
  orchard.el("watch").href,
  "https://www.bilibili.com/video/BV18RCXztER4/",
);
orchard.click("playFilm");
assert.equal(
  new URL(orchard.el("player").firstChild.src).searchParams.get("bvid"),
  "BV18RCXztER4",
);
orchard.pick(56);
assert.equal(orchard.el("player").firstChild, null);
assert(orchard.el("filmCredits").hidden);
assert(!orchard.el("filmCredits").hasAttribute("href"));
orchard.close();

// Synthetic clips have separate recording identities and share one public text.
data.defaultTopic = topic.id;
data.defaultModel = a;
data.models[b] = { provider: "Example", name: "Test B", mode: "Mode B" };
data.models[c] = { provider: "Example", name: "Test C" };
topic.videos = [lamp];
const single = open();
assert.equal(single.el("modelPick").options.length, 1);
assert.equal(single.el("modelPick").value, a);
assert(single.el("compareTools").hidden);
assert.equal(single.copy("shareFilm"), url + "#50/" + lamp.bvid);
single.change("search", "gpt6.3 astra");
assert(single.w.document.querySelector('#list button[data-id="50"]'));
single.close();

const other = { ...clip, model: c, bvid: "BV0000000003", title: "Test C" };
const changed = {
  ...clip,
  bvid: "BV0000000004",
  inputKey: "other-input",
  matchesText: true,
};
const missing = { ...clip, bvid: "BV0000000005" };
delete missing.inputKey;
delete missing.matchesText;
topic.videos = [clip, lamp, { ...clip, page: 2 }, other, changed, missing];
const selected = open("#baseline/50/" + changed.bvid);
assert.equal(selected.copy("copyAll"), lampText);
assert.equal(selected.el("modelPick").options.length, 1);
assert.equal(selected.copy("shareFilm"), url + "#50/" + changed.bvid);
assert.equal(selected.copy("shareTopic"), url + "#50");
assert(selected.el("compareTools").hidden);
selected.close();

const { w, el, click, copy, change, close } = open();
assert.equal(el("modelPick").value, a);
assert.equal(el("modelPick").options.length, 3);
assert.equal(el("modelPick").querySelectorAll("optgroup").length, 2);
assert.equal(el("compareTools").hidden, false);
assert.equal(el("filmB").hidden, true);
assert.equal(w.document.querySelectorAll("iframe").length, 0);
change("kind", "-3");
assert.equal(el("filmB").hidden, false);
assert.equal(copy("sharePair"), url + pair);
click("compareToggle");
assert(el("filmB").hidden);
change("kind", "-1");
change("search", "Test B");
assert.equal(el("modelPick").value, b);
change("search", "");
change("modelPick", a);
click("playFilm");
const player = el("player").firstChild;
click("compareToggle");
assert.equal(el("modelPickB").value, b);
assert.equal(el("filmB").hidden, false);
assert.equal(el("player").firstChild, player);
assert.equal(el("playerB").firstChild, null);
assert.equal(copy("copyAll"), lampText);
assert.equal(copy("sharePair"), url + pair);
assert.equal(copy("shareFilmB"), url + "#50/" + clip.bvid);
change("filmPickB", clip.bvid + "-p2");
assert.equal(copy("sharePair"), url + pair + "-p2");
assert.equal(
  el("watchB").href,
  "https://www.bilibili.com/video/" + clip.bvid + "/?p=2",
);
click("playFilmB");
assert.equal(new URL(el("playerB").firstChild.src).searchParams.get("p"), "2");
assert.equal(copy("shareTopic"), url + "#50");
assert.equal(w.location.hash, pair + "-p2");
assert.equal(copy("sharePair"), url + pair + "-p2");
assert.equal(w.document.querySelectorAll("iframe").length, 2);
change("modelPickB", c);
assert.equal(el("playerB").firstChild, null);
assert.equal(el("player").firstChild, player);
assert.equal(copy("copyAll"), lampText);
change("modelPick", c);
assert.equal(el("modelPickB").value, a);
assert.equal(el("modelPick").value, c);
assert.equal(w.document.querySelectorAll("iframe").length, 0);
click("compareToggle");
assert(el("filmB").hidden);
assert(!el("watchB").hasAttribute("href"));
change("filmPick", changed.bvid);
assert.equal(el("modelPick").options.length, 1);
assert(el("compareTools").hidden);
assert.equal(copy("copyAll"), lampText);
assert.match(el("filmNote").textContent, /当前 Prompt/);
change("filmPick", missing.bvid);
assert.match(el("filmNote").textContent, /待核实/);
assert.equal(copy("copyAll"), lampText);
assert.equal(el("modelPick").options.length, 1);
assert(el("compareTools").hidden);
close();

data.defaultModel = c;
topic.videos.reverse();
const restored = open(pair + "-p2");
assert.equal(restored.el("modelPick").value, a);
assert.equal(restored.el("modelPickB").value, b);
assert.equal(restored.el("filmPickB").value, clip.bvid + "-p2");
assert.equal(restored.copy("copyAll"), lampText);
restored.click("present");
assert(restored.w.document.body.classList.contains("show"));
assert.equal(restored.el("prompt").textContent, lampText);
restored.click("exit");
assert(!restored.w.document.body.classList.contains("show"));
restored.click("next");
assert(restored.el("filmB").hidden);
restored.close();
for (const invalid of [lamp.bvid, changed.bvid, missing.bvid, "BV9999999999"]) {
  const page = open("#50/" + lamp.bvid + "~" + invalid);
  assert(page.el("filmB").hidden);
  assert.equal(page.copy("copyAll"), lampText);
  page.close();
}
setImmediate(() =>
  console.log(
    "Prompt text, catalog, recording identity, players and sharing passed.",
  ),
);
