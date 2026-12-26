#!/usr/bin/env python3
"""
Take the Bee Peek button out of newsletters and archive posts already scheduled in Ghost.
Changes only the body. Dates, recipients and everything else are checked after each change,
and the run stops at the first surprise. Finished items are skipped, so it can be run again.
"""

import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta, timezone

import requests

from generator import GHOST_ADMIN_API_URL, auth_headers, format_public_html, format_subscriber_html

POSTS_URL = f'{GHOST_ADMIN_API_URL}/posts/'
FORMATS = 'mobiledoc,lexical'
UNCHANGED = ['title', 'status', 'published_at', 'email_only', 'email_segment', 'visibility',
             'feature_image', 'custom_excerpt', 'slug']


def snapshot(post):
    return {**{key: post.get(key) for key in UNCHANGED}, 'newsletter': (post.get('newsletter') or {}).get('id')}


def scheduled_posts():
    page = 1
    while page:
        res = requests.get(POSTS_URL, headers=auth_headers(), timeout=60, params={
            'filter': 'status:scheduled', 'formats': FORMATS, 'include': 'newsletter',
            'limit': 100, 'page': page, 'order': 'published_at asc'})
        res.raise_for_status()
        data = res.json()
        yield from data['posts']
        page = data['meta']['pagination']['next']


def body_of(post):
    """The body's format, its JSON, and the one HTML block inside it."""
    kind = 'lexical' if post.get('lexical') else 'mobiledoc'
    doc = json.loads(post[kind])
    if kind == 'lexical':
        blocks = [n for n in doc['root']['children'] if n.get('type') == 'html']
    else:
        blocks = [card[1] for card in doc['cards'] if card[0] == 'html']
    if len(blocks) != 1:
        raise ValueError(f'{len(blocks)} HTML blocks')
    return kind, doc, blocks[0]


def without_peek(html, email):
    """Drop the Bee Peek button and let Bee Grid fill the row."""
    if email:
        start = html.index('<td width="50%"', html.index('<!-- Second Row -->'))
        end = html.index('<td width="50%"', start + 1)
        rest = html[end:].replace('<td width="50%"', '<td colspan="2"', 1)
        html = html.replace('<!-- Button Grid (2x2) -->', '<!-- Buttons -->')
        start, end = (i - len('<!-- Button Grid (2x2) -->') + len('<!-- Buttons -->') for i in (start, end))
    else:
        start = html.index('<a href="https://bee-box.github.io/bee-box/peek.html')
        end = html.index('<a href=', start + 1)
        rest = re.sub(r'(grid\.html\?puzzleid=[\w-]+" style=")', r'\1grid-column: 1 / -1; ', html[end:], count=1)
    return html[:start] + rest


def main():
    start, end = os.environ['START'], os.environ['END']
    preview = os.environ.get('PREVIEW') != 'false'
    done = Counter()
    for post in list(scheduled_posts()):
        email = bool(post.get('email_only'))
        what = 'email' if email else 'archive post'
        try:
            kind, doc, block = body_of(post)
            puzzle_id = re.search(r'sheet\.html\?puzzleid=((\d{4})(\d\d)(\d\d)-\w+)', block['html'])
            day = '-'.join(puzzle_id.groups()[1:])
        except (ValueError, KeyError, AttributeError) as err:
            done[f'not a puzzle {what}, left alone'] += 1
            print(f'? {post["title"]}: {err}')
            continue
        if not start <= day <= end:
            done[f'{what} outside the dates'] += 1
            continue
        if 'peek.html' not in block['html']:
            done[f'{what} already done'] += 1
            continue
        if datetime.fromisoformat(post['published_at'].replace('Z', '+00:00')) < datetime.now(timezone.utc) + timedelta(hours=1):
            done[f'{what} about to go out, left alone'] += 1
            continue

        # The result must be exactly what the current template makes for this puzzle
        html = without_peek(block['html'], email)
        template = format_subscriber_html if email else format_public_html
        if html.split() != template(ET.Element('puzzle', id=puzzle_id.group(1))).split():
            done[f'{what} unlike the template, left alone'] += 1
            print(f'? {day} {what}: body is not what was expected')
            continue
        if preview:
            done[f'{what} would change'] += 1
            continue

        block['html'] = html
        url = f'{POSTS_URL}{post["id"]}/'
        res = requests.put(url, headers=auth_headers(), timeout=60, json={
            'posts': [{kind: json.dumps(doc), 'updated_at': post['updated_at']}]})
        if not res.ok:
            sys.exit(f'Stopped at {day} {what}: {res.status_code} {res.text}')
        res = requests.get(url, headers=auth_headers(), timeout=60, params={'formats': FORMATS, 'include': 'newsletter'})
        res.raise_for_status()
        now = res.json()['posts'][0]
        if snapshot(now) != snapshot(post) or body_of(now)[2]['html'] != html:
            sys.exit(f'Stopped at {day} {what}: something else changed.\nBefore {snapshot(post)}\nAfter  {snapshot(now)}')
        done[f'{what} changed'] += 1
        print(f'\u2713 {day} {what}, still {now["status"]} for {now["published_at"]}, '
              f'{"to " + str(now.get("email_segment")) if email else "no email"}')

    print('Preview only, nothing was changed.' if preview else 'Finished.')
    for label, count in sorted(done.items()):
        print(f'{count:4} {label}')


if __name__ == '__main__':
    main()
