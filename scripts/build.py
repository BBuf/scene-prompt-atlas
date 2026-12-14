"""Build the self-contained handbook and its two UTF-8 downloads."""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "handbook.json"
SRC = ROOT / "src"
DOCS = ROOT / "docs"


def prepare(source):
    """Derive display fields and assemble both versions from one set of endings."""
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
        tail = source["quality"] + group.get("closing", source["defaultClosing"])
        for topic in group["topics"]:
            number = topic["id"]
            if type(number) is not int or number < 1 or number in ids:
                raise ValueError(f"Invalid or duplicate topic ID: {number}")
            ids.add(number)
            fields = ("title", "nav", "meta", "key", "reason", "check", "lead")
            row = {field: topic[field] for field in fields}
            row["rec"] = topic.get("rec", row["lead"])
            if not all(isinstance(s, str) and s.strip() for s in row.values()):
                raise ValueError(f"Missing text in topic {number}")
            if any(source["quality"] in row[k] for k in ("lead", "rec")):
                raise ValueError(f"Duplicate quality clause in topic {number}")
            brief = (
                f"让没参与制作的子 Agent 分两组复看样片。{group['review']}"
                f"收齐意见后，{row['check']}核实问题再改，复看后交片。"
            )
            rows.append(dict(
                row,
                id=number,
                no=f"{number:02d}",
                group=index,
                tail=tail,
                unchanged=row["rec"] == row["lead"],
                brief=brief,
            ))

    if "anime" not in slugs:
        raise ValueError("An anime group is required for the anime.txt download")
    shortcuts = source["shortcuts"]
    if source["defaultTopic"] not in ids or any(s["id"] not in ids for s in shortcuts):
        raise ValueError("Unknown topic ID in defaultTopic or shortcuts")
    return {
        "rows": rows,
        "groups": groups,
        "shortcuts": shortcuts,
        "defaultTopic": source["defaultTopic"],
    }


def text_export(rows):
    """Export full suggested prompts in stable numerical order."""
    return "\n\n".join(
        f"{row['no']}　{row['title']}\n{row['rec']}{row['tail']}"
        for row in sorted(rows, key=lambda item: item["id"])
    ) + "\n"


def render(data):
    """Embed styles, script and inert JSON so index.html also works via file://."""
    groups = data["groups"]
    rows = data["rows"]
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
    return {
        "index.html": template,
        "prompts.txt": text_export(rows),
        "anime.txt": text_export(anime),
        ".nojekyll": "",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if docs/ is out of date")
    args = parser.parse_args()
    source = json.loads(DATA.read_text(encoding="utf-8"))
    data = prepare(source)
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
    print(f"{action} {len(data['rows'])} topics in {len(data['groups'])} groups.")


if __name__ == "__main__":
    main()
