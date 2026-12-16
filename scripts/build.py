"""Build the self-contained handbook and its UTF-8 prompt collections."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "handbook.json"
MODELS = ROOT / "data" / "models.json"
VIDEOS = ROOT / "data" / "videos.json"
SRC = ROOT / "src"
DOCS = ROOT / "docs"


def video_id(value):
    """Accept BV IDs and public watch links. Discard all tracking parameters."""
    if not isinstance(value, str):
        raise ValueError("Expected a Bilibili video URL or BV ID")
    bv = r"BV[0-9A-Za-z]{10}"
    if re.fullmatch(bv, value):
        return value, 1
    url = urlsplit(value)
    match = re.fullmatch(r"/video/(" + bv + r")/?", url.path)
    if (url.scheme not in ("https", "http")
            or url.netloc not in ("www.bilibili.com", "m.bilibili.com", "bilibili.com")
            or not match):
        raise ValueError(f"Invalid Bilibili video URL: {value}")
    page = parse_qs(url.query, keep_blank_values=True).get("p", ["1"])
    if len(page) != 1 or not re.fullmatch(r"[1-9][0-9]{0,4}", page[0]):
        raise ValueError(f"Invalid Bilibili page: {page}")
    return match[1], int(page[0])


def validate_models(catalog):
    """Model IDs include the run mode. The default only controls presentation."""
    models = catalog["models"]
    if not isinstance(models, dict) or catalog.get("defaultModel") not in models:
        raise ValueError("Unknown default model")
    labels = set()
    for key, spec in models.items():
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]*", key) or not isinstance(spec, dict):
            raise ValueError(f"Invalid model: {key}")
        for field in ("provider", "name", "mode"):
            if field == "mode" and field not in spec:
                continue
            value = spec.get(field)
            if not isinstance(value, str) or not value.strip() or value != value.strip():
                raise ValueError(f"Invalid model {field}: {key}")
        label = (spec["provider"], spec["name"], spec.get("mode"))
        if label in labels:
            raise ValueError(f"Duplicate model label: {key}")
        labels.add(label)


def full_prompt(row):
    return row["rec"] + row["tail"]


def attach_videos(rows, videos, models):
    """A rerun can cite a verbatim input on the same topic, in either file order."""
    by_id = {row["id"]: row for row in rows}
    seen = set()
    originals = {}
    references = []
    for video in videos:
        topic = video["topic"]
        if type(topic) is not int or topic not in by_id:
            raise ValueError(f"Unknown video topic: {topic}")
        row = by_id[topic]
        bvid, page = video_id(video["url"])
        key = (topic, bvid, page)
        if key in seen:
            raise ValueError(f"Duplicate video for topic {topic}: {bvid} P{page}")
        seen.add(key)
        model = video.get("model")
        if not isinstance(model, str) or model not in models:
            raise ValueError(f"Missing or unknown model for {bvid}: {model}")
        item = {"bvid": bvid, "page": page, "model": model}
        if "promptFrom" in video:
            if "prompt" in video:
                raise ValueError(f"Use only one of prompt and promptFrom for {bvid}")
            references.append((item, (topic, *video_id(video["promptFrom"]))))
        for field in ("title", "caption", "duration", "prompt"):
            if field in video:
                value = video[field]
                if not isinstance(value, str) or not value.strip():
                    raise ValueError(f"Invalid video {field} for topic {topic}")
                if field == "prompt":
                    originals[key] = value
                    references.append((item, key))
                else:
                    item[field] = value
        item.setdefault("title", row["title"])
        cover = f"covers/{bvid}.jpg"
        if (DOCS / cover).is_file():
            item["cover"] = cover
        credits = f"credits/{bvid}.html"
        if (DOCS / credits).is_file():
            item["credits"] = credits
        row.setdefault("videos", []).append(item)

    # Only direct references to an original are allowed. Resolve after validation
    # so reordering records cannot create chains or change the selected input.
    for item, key in references:
        if key not in originals:
            raise ValueError(f"promptFrom must point to a recorded original on the same topic: {key}")
        # The page compares recordings by exact input, without embedding past text.
        prompt = originals[key]
        item["inputKey"] = hashlib.sha256(prompt.encode("utf-8")).hexdigest()
        item["matchesText"] = prompt == full_prompt(by_id[key[0]])


def prepare(source, videos=(), catalog=None):
    """Build one prompt per topic for the site and every collection."""
    if catalog is None:
        catalog = json.loads(MODELS.read_text(encoding="utf-8"))
    validate_models(catalog)
    groups, rows = [], []
    ids, slugs = set(), set()
    for index, group in enumerate(source["groups"]):
        slug = group["slug"]
        if slug in slugs or not group["topics"]:
            raise ValueError(f"Duplicate or empty group: {slug}")
        slugs.add(slug)
        groups.append({
            "slug": slug,
            "name": group["name"],
            "desc": group["desc"],
            "ids": [topic["id"] for topic in group["topics"]],
        })
        review_loop = group.get("reviewLoop", source["reviewLoop"])
        tail = "\n\n" + source["quality"] + review_loop + group["closing"]
        for topic in group["topics"]:
            number = topic["id"]
            if type(number) is not int or number < 1 or number in ids:
                raise ValueError(f"Invalid or duplicate topic ID: {number}")
            ids.add(number)
            fields = ("title", "nav", "meta", "key", "focus", "check", "duration", "rec")
            row = {field: topic[field] for field in fields}
            if not all(isinstance(s, str) and s.strip() for s in row.values()):
                raise ValueError(f"Missing text in topic {number}")
            if row["rec"].count("{duration}") != 1:
                raise ValueError(f"Expected one duration in topic {number}")
            row["rec"] = row["rec"].replace("{duration}", row["duration"])
            if source["quality"] in row["rec"]:
                raise ValueError(f"Duplicate quality clause in topic {number}")
            rows.append(dict(
                row,
                id=number,
                no=f"{number:02d}",
                group=index,
                tail=tail,
            ))

    if "anime" not in slugs:
        raise ValueError("An anime group is required for the anime.txt download")
    shortcuts = source["shortcuts"]
    if source["defaultTopic"] not in ids or any(s["id"] not in ids for s in shortcuts):
        raise ValueError("Unknown topic ID in defaultTopic or shortcuts")
    collections = {}
    for slug, spec in source.get("collections", {}).items():
        if not re.fullmatch(r"[a-z][a-z0-9-]*", slug) or slug in ("anime", "prompts", "originals"):
            raise ValueError(f"Invalid collection slug: {slug}")
        if isinstance(spec, dict):
            name = spec["name"]
            members = spec.get("ids")
            if not isinstance(members, list):
                raise ValueError(f"Invalid collection IDs: {slug}")
            seen = set()
            for number in members:
                if type(number) is not int or number not in ids or number in seen:
                    raise ValueError(f"Invalid or duplicate collection topic: {number}")
                seen.add(number)
        else:
            name = spec
            members = sorted(r["id"] for r in rows if r["title"].startswith(f"《{name}》"))
        if not members:
            raise ValueError(f"Empty collection: {name}")
        collections[slug] = {"name": name, "ids": members}
    attach_videos(rows, videos, catalog["models"])
    return {
        "models": catalog["models"],
        "defaultModel": catalog["defaultModel"],
        "rows": rows,
        "groups": groups,
        "collections": collections,
        "shortcuts": shortcuts,
        "defaultTopic": source["defaultTopic"],
    }


def text_export(rows):
    """Export full prompts in the given order, including curated sequences."""
    return "\n\n".join(
        f"{row['no']}　{row['title']}\n{full_prompt(row)}"
        for row in rows
    ) + "\n"


def render(data):
    """Embed styles, script and inert JSON so index.html also works via file://."""
    groups = data["groups"]
    rows = sorted(data["rows"], key=lambda row: row["id"])
    anime = [row for row in rows if groups[row["group"]]["slug"] == "anime"]
    template = (SRC / "index.html").read_text(encoding="utf-8")
    styles = (SRC / "style.css").read_text(encoding="utf-8")
    script = (SRC / "app.js").read_text(encoding="utf-8")
    # An editable prompt must never be able to close the JSON script element.
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", r"\u003c")
    replacements = {
        "{{COUNT}}": str(len(rows)),
        "{{ANIME_COUNT}}": str(len(anime)),
        "<!-- STYLES -->": f"<style>\n{styles}</style>",
        "<!-- SCRIPT -->": f"<script>\n{script}</script>",
        "<!-- DATA -->": f'<script type="application/json" id="atlas-data">{payload}</script>',
    }
    for marker, content in replacements.items():
        if marker not in template:
            raise ValueError(f"Missing template marker: {marker}")
        template = template.replace(marker, content)
    files = {
        "index.html": template,
        "prompts.txt": text_export(rows),
        "anime.txt": text_export(anime),
        ".nojekyll": "",
    }
    by_id = {row["id"]: row for row in rows}
    for slug, collection in data["collections"].items():
        files[f"{slug}.txt"] = text_export(by_id[i] for i in collection["ids"])
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if docs/ is out of date")
    args = parser.parse_args()
    source = json.loads(DATA.read_text(encoding="utf-8"))
    data = prepare(source, json.loads(VIDEOS.read_text(encoding="utf-8")))
    files = render(data)
    if not args.check:
        DOCS.mkdir(exist_ok=True)
    stale = []
    for name, content in files.items():
        path = DOCS / name
        encoded = content.encode("utf-8")
        if not args.check:
            path.write_bytes(encoded)
        elif not path.is_file() or path.read_bytes() != encoded:
            stale.append(name)
    if stale:
        raise SystemExit("Run python3 scripts/build.py to update: " + ", ".join(stale))
    action = "Checked" if args.check else "Built"
    count = sum(len(row.get("videos", [])) for row in data["rows"])
    print(f"{action} {len(data['rows'])} topics, {len(data['groups'])} groups, {count} videos.")


if __name__ == "__main__":
    main()
