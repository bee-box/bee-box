#!/usr/bin/env python3
"""
Newsletter – newsletter.py

Builds the daily "Throwback Bee" email. It only writes files: resend.py sends them.

    python code/newsletter.py 2027-01-01              one day, into newsletter_out/
    python code/newsletter.py 2027-01-01 2027-01-07   a range of days
    python code/newsletter.py 2027-01-01 --preview    same, with pictures loaded from the folder itself

The game is the puzzle from the same date in an earlier year, so an email needs nothing from
today's puzzle and can be made weeks ahead. Its answer is in the next day's email.
"""

import argparse
import functools
import html
import json
import os
import re
from datetime import date, timedelta
from urllib.parse import quote

from PIL import Image, ImageDraw, ImageFont

SITE = "https://thecompletelyunauthorizedgamestoolbox.com"
BEE = "https://www.nytimes.com/puzzles/spelling-bee"
PICTURES = f"{SITE}/mail"                        # where the email's pictures are read from
UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}"     # the mail service fills this in for each reader
ADDRESS = os.environ.get("NEWSLETTER_ADDRESS", "").strip() or "Your mailing address goes here"  # a GitHub secret
START = date(2026, 12, 26)                       # the first game. Changing this changes every game after it
FONT = "Rubik,'Helvetica Neue',Helvetica,Arial,sans-serif"

DARK = """.page{background-color:#141414!important}.card{background-color:#222220!important}
.ink{color:#f4f3ee!important}.soft{color:#bdbbb1!important}.honey{background-color:#35321f!important}
.play{border-color:#ffdc00!important}.share{background-color:#222220!important;border-color:#f4f3ee!important}
.line{border-color:#44433d!important}"""


# ── The game ──────────────────────────────────────────────────────────────────

@functools.cache
def puzzle(day):
    path = f"data/{day}.json"
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def pangram(p):
    """The puzzle's pangram, if it has exactly one: the game needs a single answer."""
    found = [word for word, _, is_pangram in p["words"] if is_pangram]
    return found[0] if len(found) == 1 else None


def throwbacks(last):
    """The game for each day from START to the last one asked for.

    Each is the date's past puzzle with the longest pangram. No puzzle repeats until all the date's
    puzzles have had a turn, and no answer repeats within 60 days: the same word two days running
    would give the game away. Going through the days in order gives the same games every time.
    """
    games, used, day = {}, set(), START
    while day <= last:
        past = [p for year in range(2018, day.year) if (p := puzzle(f"{year}-{day:%m-%d}")) and pangram(p)]
        if not past:
            raise SystemExit(f"No past puzzle to use for {day}")
        if all(p["date"] in used for p in past):
            used -= {p["date"] for p in past}
        recent = {pangram(games[d]) for n in range(1, 61) if (d := day - timedelta(n)) in games}
        fresh = [p for p in past if p["date"] not in used]
        fresh = [p for p in fresh if pangram(p) not in recent] or [p for p in past if pangram(p) not in recent] or past
        games[day] = max(fresh, key=lambda p: len(pangram(p)))
        used.add(games[day]["date"])
        day += timedelta(1)
    return games


# ── Pictures ──────────────────────────────────────────────────────────────────

def photo(day, folder):
    """A light JPEG of the day's picture: some mail apps can't show WebP, and the originals are 2 to 3 MB."""
    picture = Image.open(f"images/{day:%m-%d}.png").convert("RGB")
    picture.thumbnail((1000, 1200))
    name = f"photo-{day:%m-%d}.jpg"
    picture.save(f"{folder}/{name}", quality=80)
    return name, 420 if picture.height > picture.width * 1.2 else 536


def hive(p, folder):
    """The seven letters as a honeycomb. Only the center letter is yellow."""
    scale = 6  # drawn large, then shrunk for smooth edges
    image = Image.new("RGBA", (240 * scale, 256 * scale))
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("style/rubik.woff2", round(33 * scale))
    font.set_variation_by_axes([800])
    unit = 240 * scale / 248
    outer = [c for c in p["letters"] if c != p["center"]]
    spots = [(124, 134), (124, 48), (198, 91), (198, 177), (124, 220), (50, 177), (50, 91)]
    for i, (letter, (x, y)) in enumerate(zip([p["center"], *outer], spots)):
        corners = [((x + a) * unit, (y + b) * unit)
                   for a, b in ((46, 0), (23, 40), (-23, 40), (-46, 0), (-23, -40), (23, -40))]
        draw.polygon(corners, fill="#e4e2d8" if i else "#ffdc00")
        draw.line([*corners, corners[0], corners[1]], fill="#1a1a1a", width=2 * scale, joint="curve")
        draw.text((x * unit, y * unit), letter, fill="#000", font=font, anchor="mm")
    name = f"hive-{p['date']}.png"
    image.resize((720, 768), Image.LANCZOS).quantize(64, method=Image.Quantize.FASTOCTREE).save(f"{folder}/{name}")
    return name, f"{p['center']} in the center, with {', '.join(outer)}"


# ── The email ─────────────────────────────────────────────────────────────────
# Mail apps need tables and inline styles. The classes are for phones and dark mode, where supported.

def long_date(day):
    return f"{day:%B}&nbsp;{day.day},&nbsp;{day.year}"


def row(inner, padding):
    return f'<tr><td class="pad" style="padding:{padding};">{inner}</td></tr>'


def text(words, size=17, color="ink", style="margin:0 0 14px;"):
    return (f'<p class="{color}" style="{style}font-family:{FONT};font-size:{size}px;line-height:{size + 8}px;'
            f'color:{"#1a1a1a" if color == "ink" else "#55544e"};text-align:center;">{words}</p>')


def link(words, url):
    return f'<a href="{html.escape(url)}" class="ink" style="color:#1a1a1a;text-decoration:underline;font-weight:700;">{words}</a>'


def button(words, url, background, color, name):
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
            f'<td class="{name}" align="center" bgcolor="{background}" style="background-color:{background};border:2px solid #1a1a1a;border-radius:8px;">'
            f'<a href="{html.escape(url)}"{" class=" + chr(34) + "ink" + chr(34) if name == "share" else ""} style="display:block;padding:14px 6px;font-family:{FONT};'
            f'font-size:17px;line-height:20px;font-weight:700;color:{color};text-decoration:none;">{words}</a></td></tr></table>')


def email(day, games, ids, folder, pictures=PICTURES, first=False):
    """One day's email: its subject and its HTML. Its pictures are saved in the folder.
    The first one ever sent has no answer from yesterday, because nobody saw that game."""
    before = day - timedelta(1)
    game, last = games[day], games[before]
    answer, year = pangram(game), date.fromisoformat(game["date"])
    subject = f"Can you find the pangram from {year.year}?"
    hive_name, hive_alt = hive(game, folder)
    photo_name, photo_width = photo(day, folder)
    share = ("mailto:?subject=" + quote("A free daily bee for you")
             + "&body=" + quote(f"I get this fun little Spelling Bee email every morning. It's free: {SITE}"))

    buttons = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
               f'<td width="50%" valign="top" style="padding-right:6px;">{button("Play The Bee", BEE, "#1a1a1a", "#ffdc00", "play")}</td>'
               f'<td width="50%" valign="top" style="padding-left:6px;">{button("Bee Sheet", f"{SITE}/sheet.html?puzzleid={ids[str(day)]}", "#ffdc00", "#1a1a1a", "sheet")}</td>'
               f'</tr></table>')
    play = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
            f'<td class="honey" bgcolor="#fff2b3" style="background-color:#fff2b3;border-radius:12px;padding:24px 18px 10px;">'
            f'<h2 class="ink" style="margin:0 0 6px;font-family:{FONT};font-size:26px;line-height:30px;font-weight:800;color:#1a1a1a;text-align:center;">Throwback Bee</h2>'
            + text(f"These were the letters on {long_date(year)}.<br>Can you find the pangram, the word that uses all seven?")
            + f'<img src="{pictures}/{hive_name}" width="230" alt="{hive_alt}" style="display:block;margin:0 auto;width:230px;max-width:100%;height:auto;border:0;">'
            + text(f"Clue: it has {len(answer)} letters and starts with&nbsp;{answer[0]}.", style="margin:16px 0 14px;font-weight:700;")
            + text("Answer in tomorrow's email, or " + link("on its Bee Sheet", f"{SITE}/sheet.html?puzzleid={game['id']}") + ".")
            + "</td></tr></table>"
            + ("" if first else text(f"Yesterday's answer: <b>{pangram(last)}</b>, from {long_date(date.fromisoformat(last['date']))}.", style="margin:16px 0 0;")))
    picture = (f'<img src="{pictures}/{photo_name}" width="{photo_width}" alt="The bee picture for {day:%B} {day.day}" '
               f'style="display:block;margin:0 auto;width:{photo_width}px;max-width:100%;height:auto;border:0;border-radius:12px;">'
               + text("Photo Du Jour", 14, "soft", "margin:8px 0 0;"))
    footer = (text(f"You signed up for this free daily reminder at {link('our website', SITE + '/')}.<br>{link('Unsubscribe', UNSUBSCRIBE)}", 14, "soft", "margin:0 0 8px;")
              + text(html.escape(ADDRESS), 14, "soft", "margin:0 0 8px;")
              + text("Made by Kevin Kolb. Unofficial, and not affiliated with The New York Times.", 14, "soft", "margin:0;"))

    return subject, f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>{subject}</title>
<style>:root{{color-scheme:light dark;supported-color-schemes:light dark}}
@media (max-width:480px){{.pad{{padding-left:18px!important;padding-right:18px!important}}.name{{font-size:27px!important;line-height:34px!important}}}}
@media (prefers-color-scheme:dark){{{DARK}}}</style></head>
<body class="page" style="margin:0;padding:0;background-color:#f4f3ee;">
<div style="display:none;max-height:0;overflow:hidden;">Seven letters, one {len(answer)}-letter answer. Plus today's Bee.</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f3ee" style="background-color:#f4f3ee;"><tr><td align="center">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;">
<tr><td class="pad" align="center" bgcolor="#ffdc00" style="background-color:#ffdc00;padding:20px 32px 18px;font-family:{FONT};color:#1a1a1a;">
<a href="{SITE}/" class="name" style="font-size:23px;line-height:32px;font-weight:800;letter-spacing:-.5px;color:#1a1a1a;text-decoration:none;">The Completely <span style="background-color:#1a1a1a;color:#ffdc00;border-radius:4px;padding:0 5px;">Unauthorized</span> Games Toolbox</a>
<div style="padding-top:8px;font-size:17px;line-height:22px;font-weight:600;">{day:%A, %B} {day.day}</div></td></tr>
{row(buttons, "22px 32px")}
{row(play, "0 32px 26px")}
{row(picture, "0 32px 26px")}
{row(button("Share With A Friend", share, "#ffffff", "#1a1a1a", "share"), "0 32px 28px")}
<tr><td class="pad line" style="padding:20px 32px 28px;border-top:1px solid #dddbd2;">{footer}</td></tr>
</table></td></tr></table></body></html>
"""


def puzzle_ids():
    """The Bee Sheet ID for every date, future ones included."""
    with open("xml/puzzles.xml", encoding="utf-8") as f:
        return dict(re.findall(r'<puzzle date="([\d-]+)" id="([^"]+)"', f.read()))


def main():
    parser = argparse.ArgumentParser(description="Build the daily email. Writes files only, sends nothing.")
    parser.add_argument("start", type=date.fromisoformat, help="first day, YYYY-MM-DD")
    parser.add_argument("end", type=date.fromisoformat, nargs="?", help="last day (default: same as the first)")
    parser.add_argument("--out", default="newsletter_out", help="folder to write to")
    parser.add_argument("--preview", action="store_true", help="load pictures from the folder, to look at it before they are online")
    args = parser.parse_args()
    if args.start <= START:
        parser.error(f"the first email is for {START + timedelta(1)}")
    games = throwbacks(args.end or args.start)

    ids = puzzle_ids()
    os.makedirs(args.out, exist_ok=True)
    day = args.start
    while day <= (args.end or args.start):
        subject, page = email(day, games, ids, args.out, "." if args.preview else PICTURES)
        with open(f"{args.out}/{day}.html", "w", encoding="utf-8") as f:
            f.write(page)
        print(f"{day}  {subject}")
        day += timedelta(1)


if __name__ == "__main__":
    main()
