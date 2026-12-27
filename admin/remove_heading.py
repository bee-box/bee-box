#!/usr/bin/env python3
"""
Take the "Subscribers Only" heading out of emails already scheduled in Ghost.
Changes only the body. Dates, recipients and everything else are checked after each change,
and the run stops at the first surprise. Finished emails are skipped, so it can be run again.
"""

import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone

import requests

from generator import auth_headers
from remove_peek import FORMATS, POSTS_URL, body_of, scheduled_posts, snapshot

PHRASE = 'subscribers only'
# The heading's own small table, and the comment above it
HEADING = re.compile(r'<!-- Header -->\s*<table(?:(?!</?table).)*>Subscribers Only</h1>(?:(?!</?table).)*</table>\s*', re.S)
LEAVE_ALONE = timedelta(hours=6)  # too close to sending to touch


def main():
    preview = os.environ.get('PREVIEW') != 'false'
    limit = int(os.environ.get('LIMIT') or 0)
    done, days, shown = Counter(), [], False
    for post in list(scheduled_posts()):
        what = 'email' if post.get('email_only') else 'archive post'
        if PHRASE not in (post.get('lexical') or post.get('mobiledoc') or '').lower():
            done[f'{what} without the heading'] += 1
            continue
        name = f'{post["published_at"]} {post["title"]}'
        try:
            kind, doc, block = body_of(post)
        except (ValueError, KeyError) as err:
            done[f'{what} not as expected, left alone'] += 1
            print(f'? {name}: {err}')
            continue
        html, count = HEADING.subn('', block['html'])
        if count != 1 or PHRASE in html.lower():
            done[f'{what} not as expected, left alone'] += 1
            print(f'? {name}: heading found {count} times')
            continue
        if datetime.fromisoformat(post['published_at'].replace('Z', '+00:00')) < datetime.now(timezone.utc) + LEAVE_ALONE:
            done[f'{what} about to go out, left alone'] += 1
            print(f'? {name}: about to go out')
            continue
        days.append(post['published_at'])
        if preview:
            done[f'{what} would change'] += 1
            if not shown:
                print(f'What would come out of each one:\n{HEADING.search(block["html"]).group()}')
                shown = True
            continue

        block['html'] = html
        url = f'{POSTS_URL}{post["id"]}/'
        res = requests.put(url, headers=auth_headers(), timeout=60, json={
            'posts': [{kind: json.dumps(doc), 'updated_at': post['updated_at']}]})
        if not res.ok:
            sys.exit(f'Stopped at {name}: {res.status_code} {res.text}')
        res = requests.get(url, headers=auth_headers(), timeout=60, params={'formats': FORMATS, 'include': 'newsletter'})
        res.raise_for_status()
        now = res.json()['posts'][0]
        if snapshot(now) != snapshot(post) or body_of(now)[2]['html'] != html:
            sys.exit(f'Stopped at {name}: something else changed.\nBefore {snapshot(post)}\nAfter  {snapshot(now)}')
        done[f'{what} changed'] += 1
        print(f'\u2713 {name}, still {now["status"]}, to {now.get("email_segment")}')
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
