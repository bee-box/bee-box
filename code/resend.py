#!/usr/bin/env python3
"""
Resend – resend.py

Sends the daily email (built by newsletter.py) through Resend. Run by .github/workflows/newsletter.yaml.

    python code/resend.py pictures   save the pictures for the coming days in mail/, to be committed
    python code/resend.py plan       show what "queue" would do; changes nothing
    python code/resend.py queue      schedule the coming days that aren't scheduled yet
    python code/resend.py test       send tomorrow's email now, only to the segment "Newsletter test"
    python code/resend.py copy       copy the newsletter's subscribers from Ghost to Resend

A week of emails waits in Resend, so a day when GitHub skips the job doesn't miss an email. Running
"queue" again is safe: each email's name holds its date and a fingerprint of its content. A day that is
already there is left alone, and one whose content has changed (a new design, say) is replaced.

NOTHING goes to readers until the repository variable NEWSLETTER_FIRST_DAY holds a date.
This repository is public, so nothing here may print an email address.
"""

import hashlib
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

import newsletter

API = os.environ.get("RESEND_API", "https://api.resend.com")
SENDER = "The Completely Unauthorized Games Toolbox <beekeeper@thecompletelyunauthorizedgamestoolbox.com>"
READERS, TESTERS = "Newsletter", "Newsletter test"   # segments in Resend
CHICAGO = ZoneInfo("America/Chicago")
HOUR = 3                         # when it arrives, Chicago time
DAYS = 7                         # how many days wait in Resend
LOW = 3                          # fewer than this found waiting means the job had stopped: warn
SETTLED = timedelta(hours=6)     # an email due sooner than this is never replaced
NAME = re.compile(r"Newsletter (\d{4}-\d\d-\d\d) (\w+)$")


def fail(message):
    raise SystemExit(f"✗ {message}")


# ── Resend ────────────────────────────────────────────────────────────────────

def call(method, path, body=None, params=None):
    """One request. Only reads are retried: repeating a create could send an email twice."""
    key = os.environ.get("RESEND_API_KEY", "").strip() or fail("RESEND_API_KEY is not set. Add it as a repository secret on GitHub.")
    for attempt in range(4):
        time.sleep(float(os.environ.get("RESEND_PAUSE", ".25")))  # Resend allows 10 requests a second
        res = requests.request(method, API + path, json=body, params=params, timeout=30,
                               headers={"Authorization": f"Bearer {key}", "User-Agent": "newsletter"})
        if res.status_code != 429 and not (method == "GET" and res.status_code >= 500):
            break
        time.sleep(min(10, int(res.headers.get("retry-after") or 2)))
    if not res.ok:
        try:
            reason = res.json().get("message", "")
        except ValueError:
            reason = ""
        fail(f"Resend refused {method} {path.split('/')[1]}: {res.status_code} {re.sub(r'[^ @]+@[^ ]+', '(address)', reason)}")
    return res.json()


def everything(path, **params):
    """Every item of a list, page by page."""
    found = []
    while True:
        page = call("GET", path, params={"limit": 100, **params})
        found += page["data"]
        if not page.get("has_more") or not page["data"]:
            return found
        params["after"] = page["data"][-1]["id"]


def segment(name, create=False):
    for item in everything("/segments"):
        if item["name"] == name:
            return item["id"]
    return call("POST", "/segments", {"name": name})["id"] if create else fail(f'There is no segment called "{name}" in Resend.')


# ── The coming days ───────────────────────────────────────────────────────────

def due(day):
    return datetime(day.year, day.month, day.day, HOUR, tzinfo=CHICAGO)


def coming(now, first):
    """The next days to have waiting, from the first day the newsletter is live."""
    start = now.astimezone(CHICAGO).date()
    days = [start + timedelta(n) for n in range(DAYS + 1)]
    return [d for d in days if due(d) > now + timedelta(minutes=30) and d >= first][:DAYS]


def first_day():
    text = os.environ.get("NEWSLETTER_FIRST_DAY", "").strip()
    try:
        return date.fromisoformat(text) if text else None
    except ValueError:
        fail(f"NEWSLETTER_FIRST_DAY should look like 2027-01-31, not {text!r}")


def build(days, folder="newsletter_out", first=None):
    os.makedirs(folder, exist_ok=True)
    games, ids = newsletter.throwbacks(days[-1]), newsletter.puzzle_ids()
    return {day: newsletter.email(day, games, ids, folder, first=day == first) for day in days}


def name_of(day, subject, page):
    return f"Newsletter {day} {hashlib.sha256((SENDER + subject + page).encode()).hexdigest()[:10]}"


def check_pictures(page):
    """The email is worthless with broken pictures, so they have to be online first."""
    urls = re.findall(r'<img src="([^"]+)"', page)
    for url in urls:
        for attempt in range(int(os.environ.get("PICTURE_TRIES", "20"))):
            if requests.head(url, timeout=30, allow_redirects=True).ok:
                break
            time.sleep(30)  # the website takes a few minutes to update
        else:
            fail(f"This picture isn't online: {url}")


def create(name, target, subject, page, when=None):
    body = {"name": name, "segment_id": target, "from": SENDER, "subject": subject, "html": page, "send": True}
    if when:
        body["scheduled_at"] = when.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    return call("POST", "/broadcasts", body)


def queue(now, change):
    first = first_day()
    if not first:
        print("The newsletter is off: NEWSLETTER_FIRST_DAY is not set. Nothing to do.")
        return
    if change and not os.environ.get("NEWSLETTER_ADDRESS", "").strip():
        fail("NEWSLETTER_ADDRESS is not set. Every email needs a mailing address at the bottom.")
    days = coming(now, first)
    if not days:
        print(f"The first email is for {first}, more than {DAYS} days away. Nothing to do yet.")
        return
    emails = build(days, first=first)
    there = {}
    for item in everything("/broadcasts"):
        if (match := NAME.match(item["name"] or "")) and item["status"] not in ("draft", "canceled"):
            there.setdefault(date.fromisoformat(match[1]), []).append(item)
    target = segment(READERS)
    waiting = sum(day in there for day in days)

    for day, (subject, page) in emails.items():
        name, old = name_of(day, subject, page), there.get(day, [])
        if any(item["name"] == name for item in old):
            print(f"{day}  already waiting")
            continue
        if old and (due(day) - now < SETTLED or any(item["status"] != "scheduled" for item in old)):
            print(f"{day}  has older content, but it is too late to replace it")
            continue
        if not change:
            print(f"{day}  would be {'replaced' if old else 'scheduled'}: {subject}")
            continue
        check_pictures(page)
        for item in old:
            call("DELETE", f"/broadcasts/{item['id']}")
        create(name, target, subject, page, due(day))
        print(f"{day}  {'replaced' if old else 'scheduled'}: {subject}")

    if change and there and waiting < min(LOW, len(days)):
        fail(f"Only {waiting} emails were waiting, so this job had not been running. It has now caught up.")


def test(now):
    day = max(now.astimezone(CHICAGO).date(), newsletter.START) + timedelta(1)
    subject, page = build([day])[day]
    check_pictures(page)
    create(f"Test of {day}, {now:%Y-%m-%d %H:%M}", segment(TESTERS), f"[Test] {subject}", page)
    print(f'Sent the email for {day} to the segment "{TESTERS}"')


# ── Subscribers ───────────────────────────────────────────────────────────────

def copy():
    """Add Ghost's newsletter readers to Resend. People already there are left alone, so nobody who
    unsubscribed in Resend comes back. Prints counts only."""
    sys.path.insert(0, "admin")
    import generator
    readers, page = set(), 1
    while page:
        res = requests.get(f"{generator.GHOST_ADMIN_API_URL}/members/", headers=generator.auth_headers(), timeout=30,
                           params={"limit": 100, "page": page, "include": "newsletters"})
        if not res.ok:
            fail(f"Ghost refused: {res.status_code}")
        data = res.json()
        readers |= {m["email"].strip().lower() for m in data["members"]
                    if m.get("newsletters") and not (m.get("email_suppression") or {}).get("suppressed")}
        page = data["meta"]["pagination"]["next"]
    known = {c["email"].strip().lower() for c in everything("/contacts")}
    new, target = readers - known, segment(READERS, create=True)
    print(f"Ghost has {len(readers)} newsletter readers. {len(readers & known)} are already in Resend.")
    if len(known | readers) > 1000:
        fail("That would be over 1,000 contacts, the most Resend's free plan allows. Nothing was copied.")
    for email in new:
        call("POST", "/contacts", {"email": email, "unsubscribed": False, "segments": [{"id": target}]})
    print(f"Copied {len(new)}.")


def main():
    now = datetime.now(timezone.utc)
    command = sys.argv[1] if len(sys.argv) == 2 else ""
    if command == "pictures":
        today = now.astimezone(CHICAGO).date()
        build([max(today, newsletter.START) + timedelta(n) for n in range(1, DAYS + 2)], "mail")
    elif command in ("plan", "queue"):
        queue(now, command == "queue")
    elif command == "test":
        test(now)
    elif command == "copy":
        copy()
    else:
        fail("Choose one: pictures, plan, queue, test, copy")


if __name__ == "__main__":
    main()
