"""User-triggered public feed preview. No portfolio or symbol data is sent."""
from datetime import datetime, timedelta, timezone

import news_sources
import review


def feed(data):
    spec = news_sources.custom(dict(
        name='投资订阅', region='cn', url=data.get('url'), host=data.get('host', '')))
    now = datetime.now(timezone(timedelta(hours=8)))
    raw = news_sources.download(spec)
    items = {}
    for entry in review.feed_entries(spec, raw, now):
        if datetime.fromisoformat(entry['at']) > now:
            continue
        key = entry['url']
        if key not in items or entry['at'] < items[key]['at']:
            items[key] = dict(title=entry['title'], text=entry['text'][:1000],
                              url=key, at=entry['at'], source=spec['host'])
    return sorted(items.values(), key=lambda item: item['at'], reverse=True)[:80]
