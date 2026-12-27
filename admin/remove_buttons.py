#!/usr/bin/env python3
"""
Take the Bee Jumble, Bee Grid and Bee Peek buttons, and the "Subscribers Only" heading, out of emails already scheduled in Ghost.
Each result must be exactly what the current template makes for that puzzle, or the email is left alone.
Changes only the body. Dates, recipients and everything else are checked after each change,
and at the first surprise the original body is put back and the run stops. Finished emails are skipped, so it can be run again.
"""

import difflib
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta, timezone

import requests

from generator import auth_headers, format_subscriber_html
from remove_peek import FORMATS, POSTS_URL, body_of, scheduled_posts, snapshot

OLD = re.compile(r'(?:jumble|grid|peek)\.html')
# One button's cell in the row, which holds a small table of its own
CELL = re.compile(r'<td [^>]*>\s*<table(?:(?!</?table).)*(?:jumble|grid|peek)\.html(?:(?!</?table).)*</table>\s*</td>\s*', re.S)
HEADING = re.compile(r'<!-- Header -->\s*<table(?:(?!</?table).)*>Subscribers Only</h1>(?:(?!</?table).)*</table>\s*', re.S)
EMPTY_ROW = re.compile(r'<tr>\s*(?:<!-- Second Row -->\s*)?</tr>\s*')
# Ghost swaps the site's address in the footer link for its own, which forwards to the site
GHOST, SITE = 'https://news.thecompletely', 'https://thecompletely'
LEAVE_ALONE = timedelta(hours=1)  # too close to sending to touch


def without_old_buttons(html):
    """Drop the old buttons and let Bee Sheet fill the row."""
    html = EMPTY_ROW.sub('', CELL.sub('', HEADING.sub('', html)))
    html = html.replace('<!-- Button Grid (2x2) -->', '<!-- Buttons -->').replace('<!-- First Row -->', '')
    return html.replace('<td width="50%"', '<td width="100%"')


def fetch(url):
    res = requests.get(url, headers=auth_headers(), timeout=60, params={'formats': FORMATS, 'include': 'newsletter'})
    res.raise_for_status()
    return res.json()['posts'][0]


def save(url, kind, body, updated_at):
    return requests.put(url, headers=auth_headers(), timeout=60, json={'posts': [{kind: body, 'updated_at': updated_at}]})


def main():
    preview = os.environ.get('PREVIEW') != 'false'
    limit = int(os.environ.get('LIMIT') or 0)
    start = os.environ.get('START') or ''
    done, days = Counter(), []
    for post in list(scheduled_posts()):
        if not post.get('email_only'):
            done['archive post, left alone'] += 1
            continue
        if post['published_at'] < start:
            done['email before the start date, left alone'] += 1
            continue
        name = f'{post["published_at"]} {post["title"]}'
        try:
            kind, doc, block = body_of(post)
            puzzle_id = re.search(r'sheet\.html\?puzzleid=([\w-]+)', block['html']).group(1)
        except (ValueError, KeyError, AttributeError) as err:
            done['email not as expected, left alone'] += 1
            print(f'? {name}: {err}')
            continue
        if not OLD.search(block['html']):
            done['email already done'] += 1
            continue
        html = without_old_buttons(block['html'])
        wanted = format_subscriber_html(ET.Element('puzzle', id=puzzle_id))
        if html.replace(GHOST, SITE).split() != wanted.split():
            done['email not as expected, left alone'] += 1
            print(f'? {name}: the result would not match the template')
            if done['email not as expected, left alone'] <= 2:
                print('\n'.join(difflib.unified_diff(html.replace(GHOST, SITE).split(), wanted.split(), 'result', 'template', n=2, lineterm='')))
            continue
        if datetime.fromisoformat(post['published_at'].replace('Z', '+00:00')) < datetime.now(timezone.utc) + LEAVE_ALONE:
            done['email about to go out, left alone'] += 1
            print(f'? {name}: about to go out')
            continue
        days.append(post['published_at'])
        if preview:
            done['email would change'] += 1
            continue

        block['html'] = html
        url = f'{POSTS_URL}{post["id"]}/'
        res = save(url, kind, json.dumps(doc), post['updated_at'])
        if not res.ok:
            sys.exit(f'Stopped at {name}: {res.status_code} {res.text}')
        now = fetch(url)
        if snapshot(now) != snapshot(post) or body_of(now)[2]['html'] != html:
            back = save(url, kind, post[kind], now['updated_at'])
            sys.exit(f'Stopped at {name}: something else changed. Original body put back: {back.ok}\n'
                     f'Before {snapshot(post)}\nAfter  {snapshot(fetch(url))}')
        done['email changed'] += 1
        print(f'\u2713 {name}, still {now["status"]} for {now["published_at"]}, '
              f'email only: {now["email_only"]}, to {now.get("email_segment")}')
        if limit and len(days) >= limit:
            print(f'Stopped after {limit}, as asked.')
            break

    print('Preview only, nothing was changed.' if preview else 'Finished.')
    if days:
        print(f'From {days[0]} to {days[-1]}')
    for label, count in sorted(done.items()):
        print(f'{count:4} {label}')


if __name__ == '__main__':
    main()
