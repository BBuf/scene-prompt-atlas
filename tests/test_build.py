"""Regression tests for the public handbook. Run from the repository root."""

import hashlib
import json
import re
import unittest

from scripts.build import DATA, DOCS, MODELS, VIDEOS, prepare, render, video_id


class HandbookTests(unittest.TestCase):
    def setUp(self):
        self.source = json.loads(DATA.read_text(encoding="utf-8"))
        self.videos = json.loads(VIDEOS.read_text(encoding="utf-8"))
        self.catalog = json.loads(MODELS.read_text(encoding="utf-8"))
        self.data = prepare(self.source, self.videos)
        self.files = render(self.data)

    def test_checked_in_site_is_up_to_date(self):
        self.assertNotIn("originals.txt", self.files)
        self.assertFalse((DOCS / "originals.txt").exists())
        for name, content in self.files.items():
            with self.subTest(name=name):
                self.assertEqual((DOCS / name).read_bytes(), content.encode("utf-8"))

    def test_established_links_and_prompts(self):
        topics = {t["id"]: t for t in self.data["rows"]}
        retired = {28, 29, 30, 31, 32, 33, 44}
        self.assertTrue((set(range(1, 78)) - retired).issubset(topics))
        self.assertTrue(retired.isdisjoint(topics))
        self.assertNotIn("literature", {g["slug"] for g in self.data["groups"]})
        self.assertEqual(topics[23]["title"], "圆明园全园")
        self.assertEqual(topics[55]["title"], "《秦时明月》墨家机关城")
        self.assertEqual(topics[65]["title"], "《剑来》白玉京")
        self.assertEqual(self.data["groups"][topics[65]["group"]]["slug"], "anime")
        quality = self.source["quality"]
        self.assertEqual(len({row["rec"] for row in topics.values()}), len(topics))
        self.assertGreaterEqual(len({row["duration"] for row in topics.values()}), 4)
        for row in topics.values():
            with self.subTest(topic=row["no"]):
                full = row["rec"] + row["tail"]
                self.assertRegex(row["duration"], r"^\d+ 分[钟半]$")
                self.assertEqual(row["rec"].count(row["duration"]), 1)
                self.assertEqual(full.count("4K"), 1)
                self.assertEqual(full.count(quality), 1)
                self.assertEqual(full.count("\n\n"), 1)
                self.assertNotRegex(full, r"[?？]|[Bb]lender|\{duration\}")
                group = self.source["groups"][row["group"]]
                loop = group.get("reviewLoop", self.source["reviewLoop"])
                self.assertEqual(row["tail"], "\n\n" + quality + loop + group["closing"])
                self.assertNotIn("brief", row)
                self.assertNotIn("review", row)
        self.assertIn("乾隆初年", topics[23]["rec"])
        self.assertRegex(topics[2]["rec"], "全卷|从卷首到卷尾|整[幅卷]")
        self.assertIn("实景", topics[77]["rec"])
        for token in ('id="original"', 'id="published"', 'id="proposal"', 'originals.txt'):
            self.assertNotIn(token, self.files["index.html"])

    def test_duration_is_required_once(self):
        topic = self.source["groups"][0]["topics"][0]
        for broken in ("缺少时长", "{duration} 和 {duration}"):
            topic["rec"] = broken
            with self.assertRaisesRegex(ValueError, "one duration"):
                prepare(self.source)

    def test_miyi_keeps_the_supplied_prompt_in_source_only(self):
        prompt = (
            "为四川省攀枝花市米易县草场镇的枇杷园制作一部实景宣传片。"
            "深入研究当地真实的地形地貌和果园风光，结合震撼的航拍视角，"
            "还原阳光下漫山遍野的枇杷园，照片级真实感，AAA 级质量。"
            "希望不用看地名，一眼就能认出自己的家乡。"
        )
        row = next(r for r in self.data["rows"] if r["id"] == 77)
        source = next(v for v in self.videos if "BV18RCXztER4" in v["url"])
        self.assertEqual(source["prompt"], prompt)
        for content in self.files.values():
            self.assertNotIn(prompt, content)
        for name in ("baseline.txt", "prompts.txt"):
            self.assertIn(row["rec"] + row["tail"], self.files[name])
        film = next(v for v in row["videos"] if v["bvid"] == "BV18RCXztER4")
        self.assertNotIn("prompt", film)
        self.assertEqual(film["inputKey"], hashlib.sha256(prompt.encode("utf-8")).hexdigest())
        self.assertIs(film["matchesText"], False)
        self.assertEqual(film["title"], "《枇杷黄了》")
        self.assertEqual(film["duration"], "01:04")
        self.assertEqual(film["model"], "gpt-6-3-astra-persistent")
        self.assertTrue((DOCS / film["cover"]).is_file())
        self.assertEqual(film["credits"], "credits/BV18RCXztER4.html")
        self.assertTrue((DOCS / film["credits"]).is_file())

    def test_miyi_source_times_cover_the_published_cut(self):
        page = (DOCS / "credits/BV18RCXztER4.html").read_text(encoding="utf-8")
        self.assertIn("../index.html#77/BV18RCXztER4", page)
        self.assertEqual(page.count('<p class="by">'), 7)
        times = sorted(re.findall(r"(\d\d:\d\d\.\d\d)–(\d\d:\d\d\.\d\d)", page))
        start = "00:00.00"
        for left, right in times:
            self.assertEqual(left, start)
            self.assertGreater(right, left)
            start = right
        self.assertEqual(start, "01:04.00")

    def test_curated_collection_uses_current_text_in_declared_order(self):
        series = self.data["collections"]["baseline"]
        self.assertEqual(series, {"name": "五景对照", "ids": [50, 23, 2, 56, 77]})
        by_id = {r["id"]: r for r in self.data["rows"]}
        expected = []
        for i in series["ids"]:
            row = by_id[i]
            expected.append(f"{row['no']}　{row['title']}\n{row['rec']}{row['tail']}")
        self.assertEqual(self.files["baseline.txt"], "\n\n".join(expected) + "\n")
        self.source["quality"] = "新的公共结尾。"
        rebuilt = render(prepare(self.source))
        self.assertEqual(rebuilt["baseline.txt"].count(self.source["quality"]), len(expected))
        self.assertNotEqual(rebuilt["prompts.txt"], self.files["prompts.txt"])

    def test_invalid_collection_ids_are_rejected(self):
        for ids in ([1, 1], [9999], [True], ["1"], [], None):
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                self.source["collections"]["baseline"]["ids"] = ids
                prepare(self.source)

    def test_downloads_match_displayed_prompts(self):
        for name, slug in (("prompts.txt", None), ("anime.txt", "anime")):
            with self.subTest(name=name):
                expected = sorted(
                    (t for t in self.data["rows"]
                     if slug is None or self.data["groups"][t["group"]]["slug"] == slug),
                    key=lambda t: t["id"],
                )
                blocks = re.split(r"\n\n(?=\d+　)", self.files[name].strip())
                self.assertEqual(len(blocks), len(expected))
                for block, row in zip(blocks, expected):
                    self.assertEqual(block.split("\n", 1), [
                        row["no"] + "　" + row["title"],
                        row["rec"] + row["tail"],
                    ])

    def test_fanren_collection(self):
        series = self.data["collections"]["fanren"]
        self.assertEqual(series["name"], "凡人修仙传")
        self.assertEqual(series["ids"][0], 56)
        self.assertTrue(set(range(66, 77)).issubset(series["ids"]))
        members = [t for t in self.data["rows"] if t["id"] in series["ids"]]
        expected = []
        for row in sorted(members, key=lambda t: t["id"]):
            self.assertTrue(row["title"].startswith("《凡人修仙传》"))
            self.assertEqual(self.data["groups"][row["group"]]["slug"], "anime")
            self.assertNotRegex(row["rec"], r"[?？]|[Bb]lender|分镜")
            expected.append(f"{row['no']}　{row['title']}\n{row['rec']}{row['tail']}")
        self.assertEqual(self.files["fanren.txt"], "\n\n".join(expected) + "\n")

    def test_collection_cannot_replace_an_existing_download(self):
        for slug in ("../home", "prompts", "anime", "originals", "56"):
            self.source["collections"] = {slug: "凡人修仙传"}
            with self.subTest(slug=slug), self.assertRaisesRegex(ValueError, "Invalid collection"):
                prepare(self.source)

    def test_duplicate_topic_fails(self):
        topics = self.source["groups"][0]["topics"]
        topics.append(topics[0])
        with self.assertRaisesRegex(ValueError, "duplicate topic ID"):
            prepare(self.source)

    def test_published_inputs_do_not_leak_into_page_or_downloads(self):
        rows = {row["id"]: row for row in self.data["rows"]}
        for topic, bvid, original_line in (
            (23, "BV1vpCQzhELt", "四十幅画，靠着哪些水路和园路才能连起来？"),
            (50, "BV138CQzdEEs", "上民和尘民推开家门，都能看见天吗？"),
        ):
            with self.subTest(topic=topic):
                film = next(v for v in rows[topic]["videos"] if v["bvid"] == bvid)
                submitted = next(v for v in self.videos if bvid in v["url"])
                self.assertEqual(self.data["models"][film["model"]], {
                    "provider": "OpenAI", "name": "GPT-6.3 Astra", "mode": "持续模式",
                })
                self.assertIn(original_line, submitted["prompt"])
                self.assertNotIn("prompt", film)
                self.assertIs(film["matchesText"], False)
                digest = hashlib.sha256(submitted["prompt"].encode("utf-8")).hexdigest()
                self.assertEqual(film["inputKey"], digest)
                for content in self.files.values():
                    self.assertNotIn(original_line, content)
                self.assertTrue((DOCS / film["cover"]).is_file())
        self.assertEqual(
            self.files["prompts.txt"], render(prepare(self.source))["prompts.txt"]
        )

    def test_video_links_are_normalized(self):
        bvid = "BV1vpCQzhELt"
        self.assertEqual(video_id(bvid), (bvid, 1))
        url = "https://www.bilibili.com/video/" + bvid
        self.assertEqual(video_id(url + "/?p=2&spm_id_from=share"), (bvid, 2))
        for invalid in (url + "/other", url + "?p=0", url + "?p=2&p=3", "",
                        "https://www.bilibili.com.example.org/video/" + bvid,
                        "javascript:alert(1)", "BVbad", None):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                video_id(invalid)

    def test_new_videos_can_be_added_without_changing_the_handbook(self):
        bare = {"topic": 24, "url": "BV1234567890", "model": self.data["defaultModel"]}
        part = dict(bare, url="https://www.bilibili.com/video/BV1234567890/?p=2")
        data = prepare(self.source, [bare, part])
        row = next(row for row in data["rows"] if row["id"] == bare["topic"])
        self.assertEqual([v["page"] for v in row["videos"]], [1, 2])
        for video in row["videos"]:
            for key in ("prompt", "promptFrom", "inputKey", "matchesText"):
                self.assertNotIn(key, video)
        self.assertNotIn("cover", row["videos"][0])
        self.assertNotIn("originals.txt", render(data))
        with self.assertRaisesRegex(ValueError, "Duplicate video"):
            prepare(self.source, [bare, bare])
        with self.assertRaisesRegex(ValueError, "Unknown video topic"):
            prepare(self.source, [dict(bare, topic=-1)])

    def test_video_text_is_inert(self):
        text = "</script><script>example()</script> & <!-- SCRIPT -->"
        video = {"topic": 24, "url": "BV1234567890", "caption": text,
                 "model": self.data["defaultModel"]}
        data = prepare(self.source, [video])
        page = render(data)["index.html"]
        self.assertNotIn(text, page)
        self.assertNotIn("<iframe", page)

    def test_model_identity_does_not_follow_the_display_default(self):
        self.catalog["models"]["other"] = {"provider": "Example", "name": "Test"}
        self.catalog["defaultModel"] = "other"
        data = prepare(self.source, self.videos, self.catalog)
        self.assertEqual(data["defaultModel"], "other")
        self.assertEqual(data["rows"], self.data["rows"])
        for invalid in (None, "unregistered"):
            with self.subTest(model=invalid), self.assertRaisesRegex(ValueError, "unknown model"):
                prepare(self.source, [dict(self.videos[0], model=invalid)])

    def test_bad_model_catalog_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "default model"):
            prepare(self.source, [], dict(self.catalog, defaultModel="missing"))
        spec = self.catalog["models"][self.catalog["defaultModel"]]
        for invalid in (spec, dict(spec, name=""), dict(spec, mode=" "),
                        {"name": "Example"}, dict(spec, provider=None)):
            self.catalog["models"]["other"] = invalid
            with self.subTest(spec=invalid), self.assertRaisesRegex(ValueError, "model"):
                prepare(self.source, [], self.catalog)

    def test_rerun_preserves_exact_identity_and_multipart_reference(self):
        self.catalog["models"]["other"] = {"provider": "Example", "name": "Test"}
        text = " 第一行。\n第二行？ "
        original = {"topic": 50, "model": self.data["defaultModel"], "prompt": text,
                    "url": "https://www.bilibili.com/video/BV1234567890/?p=2"}
        rerun = {"topic": 50, "url": "BV9876543210", "model": "other",
                 "promptFrom": original["url"]}
        changed = dict(original, url="BV1111111111", prompt=text.replace("？", "！"))
        data = prepare(self.source, [rerun, original, changed], self.catalog)
        row = next(t for t in data["rows"] if t["id"] == 50)
        keys = [v["inputKey"] for v in row["videos"]]
        self.assertEqual(keys[0], hashlib.sha256(text.encode("utf-8")).hexdigest())
        self.assertEqual(keys[0], keys[1])
        self.assertNotEqual(keys[0], keys[2])
        for video in row["videos"]:
            self.assertNotIn("prompt", video)
            self.assertNotIn("promptFrom", video)
            self.assertIs(video["matchesText"], False)
        self.assertNotIn(json.dumps(text, ensure_ascii=False), render(data)["index.html"])

    def test_video_match_requires_the_exact_current_full_prompt(self):
        topic = next(r for r in self.data["rows"] if r["id"] == 50)
        text = topic["rec"] + topic["tail"]
        original = {"topic": 50, "model": self.data["defaultModel"], "url": "BV1234567890",
                    "prompt": text}
        rerun = {"topic": 50, "model": original["model"], "url": "BV9876543210",
                 "promptFrom": original["url"]}
        clips = [original, rerun, dict(original, url="BV1111111111", prompt=text + " "),
                 dict(original, url="BV2222222222", prompt=topic["rec"])]
        data = prepare(self.source, clips)
        videos = next(r for r in data["rows"] if r["id"] == 50)["videos"]
        self.assertEqual([v["matchesText"] for v in videos], [True, True, False, False])
        self.assertEqual(len({v["inputKey"] for v in videos}), 3)
        self.source["quality"] = "另一种画质要求。"
        revised = prepare(self.source, clips)
        after = next(r for r in revised["rows"] if r["id"] == 50)["videos"]
        self.assertFalse(any(v["matchesText"] for v in after))
        self.assertEqual([v["inputKey"] for v in after], [v["inputKey"] for v in videos])

    def test_rerun_cannot_inherit_missing_or_ambiguous_originals(self):
        base = {"topic": 23, "model": self.data["defaultModel"], "url": "BV1234567890"}
        copy = dict(base, url="BV9876543210", promptFrom=base["url"])
        for clips in (
            [copy],
            [base, copy],
            [dict(base, prompt="原文"), dict(copy, topic=50)],
            [dict(base, prompt="原文"), dict(copy, prompt="改写")],
            [dict(base, prompt="原文"), copy,
             dict(copy, url="BV1111111111", promptFrom=copy["url"])],
            [dict(base, promptFrom=copy["url"]), copy],
        ):
            with self.subTest(clips=clips), self.assertRaisesRegex(ValueError, "promptFrom"):
                prepare(self.source, clips)

    def test_stale_shortcut_fails(self):
        self.source["shortcuts"].append({"id": -1, "label": "Missing"})
        with self.assertRaisesRegex(ValueError, "Unknown topic ID"):
            prepare(self.source)

    def test_html_in_text_stays_inert_and_round_trips(self):
        text = "</script><script>example()</script> & <!-- SCRIPT -->"
        self.source["groups"][0]["topics"][0]["title"] = text
        page = render(prepare(self.source))["index.html"]
        self.assertNotIn(text, page)
        payload = re.search(r'id="atlas-data">(.*?)</script>', page, re.DOTALL)
        self.assertIsNotNone(payload)
        self.assertEqual(json.loads(payload[1])["rows"][0]["title"], text)


if __name__ == "__main__":
    unittest.main()
