"""Regression tests for the public handbook. Run from the repository root."""

import json
import re
import unittest

from scripts.build import DATA, DOCS, VIDEOS, prepare, render, video_id


class HandbookTests(unittest.TestCase):
    def setUp(self):
        self.source = json.loads(DATA.read_text(encoding="utf-8"))
        self.videos = json.loads(VIDEOS.read_text(encoding="utf-8"))
        self.data = prepare(self.source, self.videos)
        self.files = render(self.data)

    def test_checked_in_site_is_up_to_date(self):
        for name, content in self.files.items():
            with self.subTest(name=name):
                self.assertEqual((DOCS / name).read_bytes(), content.encode("utf-8"))

    def test_established_links_and_prompts(self):
        topics = {t["id"]: t for t in self.data["rows"]}
        self.assertTrue(set(range(1, 77)).issubset(topics))
        self.assertEqual(topics[23]["title"], "圆明园全园")
        self.assertEqual(topics[28]["title"], "《滕王阁序》")
        self.assertEqual(topics[55]["title"], "《秦时明月》墨家机关城")
        self.assertEqual(topics[65]["title"], "《剑来》白玉京")
        self.assertEqual(self.data["groups"][topics[65]["group"]]["slug"], "anime")
        quality = self.source["quality"]
        for row in topics.values():
            with self.subTest(topic=row["no"]):
                for version in ("lead", "rec"):
                    full = row[version] + row["tail"]
                    self.assertEqual(full.count(quality), 1)
                    self.assertIn("分段盲评", full)
                self.assertEqual(row["unchanged"], row["lead"] == row["rec"])
                self.assertIn(row["check"], row["brief"])

    def test_downloads_match_displayed_suggestions(self):
        for name, slug in (("prompts.txt", None), ("anime.txt", "anime")):
            with self.subTest(name=name):
                expected = sorted(
                    (t for t in self.data["rows"]
                     if slug is None or self.data["groups"][t["group"]]["slug"] == slug),
                    key=lambda t: t["id"],
                )
                blocks = self.files[name].strip().split("\n\n")
                self.assertEqual(len(blocks), len(expected))
                for block, row in zip(blocks, expected):
                    self.assertEqual(block.splitlines(), [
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
            self.assertNotRegex(row["rec"], r"[?？]|秒|分钟|[Bb]lender|分镜")
            expected.append(f"{row['no']}　{row['title']}\n{row['rec']}{row['tail']}")
        self.assertEqual(self.files["fanren.txt"], "\n\n".join(expected) + "\n")

    def test_collection_cannot_replace_an_existing_download(self):
        for slug in ("../home", "prompts", "anime", "56"):
            self.source["collections"] = {slug: "凡人修仙传"}
            with self.subTest(slug=slug), self.assertRaisesRegex(ValueError, "Invalid collection"):
                prepare(self.source)

    def test_duplicate_topic_fails(self):
        topics = self.source["groups"][0]["topics"]
        topics.append(topics[0])
        with self.assertRaisesRegex(ValueError, "duplicate topic ID"):
            prepare(self.source)

    def test_published_prompts_are_separate_from_handbook_versions(self):
        rows = {row["id"]: row for row in self.data["rows"]}
        for topic, bvid, original_line in (
            (23, "BV1vpCQzhELt", "四十幅画，靠着哪些水路和园路才能连起来？"),
            (50, "BV138CQzdEEs", "上民和尘民推开家门，都能看见天吗？"),
        ):
            with self.subTest(topic=topic):
                film = next(v for v in rows[topic]["videos"] if v["bvid"] == bvid)
                submitted = next(v for v in self.videos if bvid in v["url"])
                self.assertEqual(film["prompt"], submitted["prompt"])
                self.assertIn(original_line, film["prompt"])
                self.assertNotIn(original_line, self.files["prompts.txt"])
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
        bare = {"topic": 28, "url": "BV1234567890"}
        part = {"topic": 28, "url": "https://www.bilibili.com/video/BV1234567890/?p=2"}
        data = prepare(self.source, [bare, part])
        row = next(row for row in data["rows"] if row["id"] == 28)
        self.assertEqual([v["page"] for v in row["videos"]], [1, 2])
        self.assertNotIn("prompt", row["videos"][0])
        self.assertNotIn("cover", row["videos"][0])
        with self.assertRaisesRegex(ValueError, "Duplicate video"):
            prepare(self.source, [bare, bare])
        with self.assertRaisesRegex(ValueError, "Unknown video topic"):
            prepare(self.source, [dict(bare, topic=-1)])

    def test_video_text_is_inert(self):
        text = "</script><script>example()</script> & <!-- SCRIPT -->"
        data = prepare(self.source, [{"topic": 28, "url": "BV1234567890", "prompt": text}])
        page = render(data)["index.html"]
        self.assertNotIn(text, page)
        self.assertNotIn("<iframe", page)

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
