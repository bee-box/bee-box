#!/usr/bin/env python3
"""
Splitter – split.py

Turns xml/puzzles.xml into one small file per puzzle, so a page downloads the
puzzle it shows and not all of them. Run after waxer.py.

- data/YYYY-MM-DD.json  one filled puzzle
- data/latest.json      newest and first puzzle dates, and dates with no puzzle
- data/ids.json         date for each old-style ID (new IDs start with the date)
"""

import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import date, timedelta

import segno

PUZZLES_XML = "xml/puzzles.xml"
DATA_DIR = "data"
PAGE_URL = "https://bee-box.github.io/bee-box/{}.html?puzzleid={}"


def write_json(name, value):
    """Write only when the content changed, so the daily commit stays small."""
    path = os.path.join(DATA_DIR, name)
    text = json.dumps(value, separators=(",", ":")) + "\n"
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            if f.read() == text:
                return 0
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return 1


def qr_rows(page, puzzle_id):
    """The scan code printed on a worksheet, which opens that page for that day. One hex number per row."""
    matrix = segno.make(PAGE_URL.format(page, puzzle_id), error="m", micro=False).matrix
    return [f"{int(''.join(str(int(bool(m))) for m in row), 2):x}" for row in matrix]


def puzzle_data(puzzle):
    return {
        "id": puzzle.get("id"),
        "date": puzzle.get("date"),
        "center": puzzle.get("letter1"),
        "letters": "".join(sorted(puzzle.get("letters"))),
        "pangrams": int(puzzle.get("pangrams") or 0),
        "perfect": int(puzzle.get("perfectpangrams") or 0),
        "bingo": puzzle.get("bingo") == "BINGO",
        "queenbee": int(puzzle.get("queenbee") or 0),
        "words": [[w.text, w.get("jumbled"), int(w.get("pangram") == "yes")]
                  for w in sorted(puzzle.findall("word"), key=lambda w: w.text)],
        "qr": {page: qr_rows(page, puzzle.get("id")) for page in ("sheet", "jumble", "grid")},
    }


def split():
    os.makedirs(DATA_DIR, exist_ok=True)
    puzzles, old_ids = {}, {}
    for puzzle in ET.parse(PUZZLES_XML).getroot().findall("puzzle"):
        day, puzzle_id = puzzle.get("date"), puzzle.get("id")
        if not re.match(r"\d{8}-", puzzle_id):
            old_ids[puzzle_id] = day
        if puzzle.find("word") is not None:
            puzzles.setdefault(day, puzzle)

    changed = sum(write_json(f"{day}.json", puzzle_data(p)) for day, p in puzzles.items())
    first, latest = min(puzzles), max(puzzles)
    start = date.fromisoformat(first)
    days = (date.fromisoformat(latest) - start).days
    every = [(start + timedelta(n)).isoformat() for n in range(days + 1)]
    changed += write_json("ids.json", old_ids)
    changed += write_json("latest.json", {"latest": latest, "first": first,
                                          "missing": [d for d in every if d not in puzzles]})
    print(f"Wrote {changed} changed files for {len(puzzles)} puzzles, newest {latest}")


if __name__ == "__main__":
    split()
