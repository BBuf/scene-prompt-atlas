"""Regression tests for the public handbook. Run from the repository root."""

import json
import re
import unittest

from scripts.build import DATA, DOCS, prepare, render


class HandbookTests(unittest.TestCase):
    def setUp(self):
        self.source = json.loads(DATA.read_text(encoding="utf-8"))
        self.data = prepare(self.source)
        self.files = render(self.data)

    def test_checked_in_site_is_up_to_date(self):
        for name, content in self.files.items():
            with self.subTest(name=name):
                self.assertEqual((DOCS / name).read_bytes(), content.encode("utf-8"))

    def test_established_links_and_prompts(self):
        topics = {t["id"]: t for t in self.data["rows"]}
        self.assertTrue(set(range(1, 65)).issubset(topics))
        self.assertEqual(topics[23]["title"], "圆明园全园")
        self.assertEqual(topics[28]["title"], "《滕王阁序》")
        self.assertEqual(topics[55]["title"], "《秦时明月》墨家机关城")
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

    def test_duplicate_topic_fails(self):
        topics = self.source["groups"][0]["topics"]
        topics.append(topics[0])
        with self.assertRaisesRegex(ValueError, "duplicate topic ID"):
            prepare(self.source)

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
