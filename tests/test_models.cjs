// Optional browser-logic regression test. The synthetic clips only exist in memory.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync("docs/index.html", "utf8");
const raw = html.match(/id="atlas-data">([\s\S]*?)<\/script>/)[1];
const data = JSON.parse(raw);
const topic = data.rows.find((r) => r.id === 50);
const lamp = topic.videos.find((v) => v.bvid === "BV138CQzdEEs");
const url = "https://bbuf.github.io/scene-prompt-atlas/";
const a = lamp.model,
  b = "test-b",
  c = "test-c";
const clip = {
  model: b,
  bvid: "BV0000000002",
  title: "Test B",
  page: 1,
  prompt: lamp.prompt,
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
  return { w, el, change, click, copy, close };
}

// Every suggested script copies exactly as exported. Only verified inputs get a switch.
const catalog = open();
assert.deepEqual(
  [...catalog.el("tabs").querySelectorAll("button")].map((b) => b.id),
  ["published", "proposal"],
);
for (const row of data.rows) {
  catalog.change("mobilePick", String(row.id));
  const video = row.videos?.find((v) => v.model === data.defaultModel) || row.videos?.[0];
  assert.equal(catalog.el("tabs").hidden, !video?.prompt);
  if (video?.prompt) {
    assert.equal(catalog.copy("copyAll"), video.prompt);
    assert(catalog.el("copyLead").hidden);
    catalog.click("proposal");
    assert.equal(catalog.w.location.hash, "#" + row.no + "/proposal");
  }
  assert(catalog.el("label").textContent.includes(row.duration));
  assert(!catalog.el("copyLead").hidden);
  assert.equal(catalog.copy("copyLead"), row.rec);
  assert.equal(catalog.copy("copyAll"), row.rec + row.tail);
  if (video?.prompt) {
    catalog.click("published");
    assert.equal(catalog.copy("copyAll"), video.prompt);
    assert.equal(catalog.w.location.hash, "#" + row.no);
  }
}
catalog.close();
for (const [hash, canonical] of [
  ["#50/original", "#50/proposal"],
  ["#23/proposal", "#23/proposal"],
  ["#49/original", "#49"],
]) {
  const page = open(hash);
  const row = data.rows.find((r) => r.no === hash.slice(1, 3));
  assert.equal(page.w.location.hash, canonical);
  assert.equal(page.copy("copyAll"), row.rec + row.tail);
  page.close();
}

// Keep these tests independent of subsequently added models, titles and defaults.
const baseline = open("#baseline");
const fixed = data.collections.baseline;
const entries = fs
  .readFileSync("docs/baseline.txt", "utf8")
  .trimEnd()
  .split("\n\n");
assert.equal(baseline.el("kind").value, "baseline");
assert.equal(baseline.el("mobilePick").options.length, fixed.ids.length);
for (const [index, id] of fixed.ids.entries()) {
  assert.equal(+baseline.el("mobilePick").value, id);
  assert(baseline.el("tabs").hidden);
  assert(baseline.el("copyLead").hidden);
  assert.equal(baseline.copy("copyAll"), fixed.fixed[id].prompt);
  assert.equal(entries[index].split("\n")[1], fixed.fixed[id].prompt);
  if (index < fixed.ids.length - 1) baseline.click("next");
}
assert.equal(baseline.w.location.hash, "#baseline/77");
assert(baseline.el("next").disabled);
baseline.change("search", "米易枇杷园");
assert.equal(baseline.w.location.hash, "#77");
assert.equal(baseline.copy("copyAll"), fixed.fixed[77].prompt);
baseline.change("kind", "baseline");
baseline.change("mobilePick", "56");
assert.equal(baseline.w.location.hash, "#baseline/56");
baseline.change("kind", "-1");
assert(baseline.el("tabs").hidden);
assert.equal(baseline.el("fixedLabel").textContent, "建议版");
assert(!baseline.el("copyLead").hidden);
baseline.close();
const orchard = open("#77/BV18RCXztER4");
assert.equal(
  orchard.w.document.querySelector("a.seasonLink").href,
  "https://space.bilibili.com/30455390/lists/9803510?type=season",
);
assert.equal(orchard.copy("copyAll"), fixed.fixed[77].prompt);
assert.equal(orchard.copy("shareFilm"), url + "#77/BV18RCXztER4");
assert.equal(orchard.el("modelPick").value, a);
assert(!orchard.el("tabs").hidden);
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
orchard.change("mobilePick", "56");
assert.equal(orchard.el("player").firstChild, null);
assert(orchard.el("filmCredits").hidden);
assert(!orchard.el("filmCredits").hasAttribute("href"));
orchard.close();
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
const changed = { ...clip, bvid: "BV0000000004", prompt: lamp.prompt + "。" };
const missing = { ...clip, bvid: "BV0000000005" };
delete missing.prompt;
topic.videos = [clip, lamp, { ...clip, page: 2 }, other, changed, missing];
const locked = open("#baseline/50/" + changed.bvid);
assert.equal(locked.copy("copyAll"), lamp.prompt);
assert.equal(locked.el("modelPick").options.length, 3);
assert(locked.el("filmPick").hidden);
locked.click("compareToggle");
assert.equal(
  locked.w.location.hash,
  "#baseline/50/" + lamp.bvid + "~" + clip.bvid,
);
locked.change("kind", "-1");
assert(!locked.el("filmPick").hidden);
locked.close();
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
assert.equal(copy("copyAll"), lamp.prompt);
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
click("proposal");
assert.equal(w.location.hash, pair + "-p2/proposal");
assert.equal(copy("sharePair"), url + pair + "-p2");
assert.equal(w.document.querySelectorAll("iframe").length, 2);
change("modelPickB", c);
assert.equal(el("playerB").firstChild, null);
assert.equal(el("player").firstChild, player);
assert.equal(copy("copyAll"), lamp.prompt);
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
assert.equal(copy("copyAll"), changed.prompt);
change("filmPick", missing.bvid);
assert(el("published").hidden);
assert(el("compareTools").hidden);
close();

data.defaultModel = c;
topic.videos.reverse();
const restored = open(pair + "-p2");
assert.equal(restored.el("modelPick").value, a);
assert.equal(restored.el("modelPickB").value, b);
assert.equal(restored.el("filmPickB").value, clip.bvid + "-p2");
assert.equal(restored.copy("copyAll"), lamp.prompt);
restored.click("present");
assert(restored.el("modelCredit").textContent.includes("Test B"));
restored.click("exit");
restored.click("next");
assert(restored.el("filmB").hidden);
restored.close();
for (const invalid of [lamp.bvid, changed.bvid, missing.bvid, "BV9999999999"]) {
  const page = open("#50/" + lamp.bvid + "~" + invalid);
  assert(page.el("filmB").hidden);
  assert.equal(page.copy("copyAll"), lamp.prompt);
  page.close();
}
setImmediate(() =>
  console.log("Model selection, prompt identity, players and sharing passed."),
);
