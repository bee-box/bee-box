#!/usr/bin/env python3
"""
Post – post.py

Adds a page to the website for each new puzzle, and makes the small copy of that day's picture.
Run after split.py.
"""

import json
import os
from datetime import date, timedelta

from PIL import Image

POSTS_DIR = "_posts"
SMALL_DIR = "images/small"


def ordinal(n):
    return f"{n}{'th' if 11 <= n <= 13 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def small_picture(day):
    """A light copy of the day's picture. The originals are 2 to 3 MB each."""
    source, small = f"images/{day:%m-%d}.png", f"{SMALL_DIR}/{day:%m-%d}.webp"
    if not os.path.exists(source):
        return "share/toolbox.png"
    picture = Image.open(source).convert("RGB")
    picture.thumbnail((720, 720))
    picture.save(small, "WEBP", quality=80)
    return small


def main():
    with open("data/latest.json", encoding="utf-8") as f:
        latest = date.fromisoformat(json.load(f)["latest"])
    posted = {name[:10] for name in os.listdir(POSTS_DIR)}
    slugs = {name[11:-5] for name in os.listdir(POSTS_DIR)}

    day = date.fromisoformat(max(posted)) + timedelta(1)
    while day <= latest:
        puzzle_file = f"data/{day}.json"
        if os.path.exists(puzzle_file):
            with open(puzzle_file, encoding="utf-8") as f:
                puzzle_id = json.load(f)["id"]
            title = f"{day:%A, %B} {ordinal(day.day)}"
            slug = title.lower().replace(", ", "-").replace(" ", "-") + "-games-toolbox-archive"
            if slug in slugs:
                slug += f"-{day.year}"
            slugs.add(slug)
            with open(f"{POSTS_DIR}/{day}-{slug}.html", "w", encoding="utf-8") as f:
                f.write(f'---\ntitle: "{title}"\npermalink: /{slug}/\nimage: {small_picture(day)}\npuzzle: {puzzle_id}\n---\n')
            print(f"Added a page for {day}")
        day += timedelta(1)


if __name__ == "__main__":
    main()
