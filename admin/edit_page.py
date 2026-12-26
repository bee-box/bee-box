#!/usr/bin/env python3
"""Replace one piece of text on a Ghost page (not a post or newsletter), such as About."""

import json
import os
import sys

import requests

from generator import GHOST_ADMIN_API_KEY, GHOST_ADMIN_API_URL, create_token


def main():
    slug, find, replace = (os.environ[name].strip() for name in ('PAGE', 'FIND', 'REPLACE'))
    if not (slug and find and replace):
        sys.exit('Page, find and replace are all needed.')
    headers = {'Authorization': f'Ghost {create_token(GHOST_ADMIN_API_KEY)}', 'Accept-Version': 'v5.0'}
    res = requests.get(f'{GHOST_ADMIN_API_URL}/pages/slug/{slug}/', headers=headers, timeout=30)
    res.raise_for_status()
    page = res.json()['pages'][0]

    # The page body is JSON, so escape the text the way it appears there
    body = page['lexical']
    old, new = (json.dumps(text, ensure_ascii=False)[1:-1] for text in (find, replace))
    if body.count(old) != 1:
        sys.exit(f'Found that text {body.count(old)} times on "{page["title"]}", so nothing was changed.')
    body = body.replace(old, new)
    json.loads(body)

    print(f'{page["title"]}\n- {find}\n+ {replace}')
    if os.environ.get('PREVIEW') != 'false':
        print('Preview only, nothing was changed.')
        return
    res = requests.put(f'{GHOST_ADMIN_API_URL}/pages/{page["id"]}/', headers=headers, timeout=30,
                       json={'pages': [{'lexical': body, 'updated_at': page['updated_at']}]})
    res.raise_for_status()
    print('Saved.')


if __name__ == '__main__':
    main()
