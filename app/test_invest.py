import unittest
from unittest.mock import patch

import invest


class InvestmentFeed(unittest.TestCase):
    @patch('news_sources.download')
    def test_filter_and_deduplicate(self, download):
        def entry(url, date):
            return f'<item><title>季度披露</title><link>{url}</link><pubDate>{date}T08:00:00Z</pubDate></item>'
        body = ''.join([entry('https://example.org/n', '2025-06-01'),
                        entry('https://other.org/n', '2025-04-07'),
                        entry('https://example.org/n?utm_source=abc', '2025-05-01'),
                        entry('https://example.org/future', '2099-05-01')])
        download.return_value = ('<rss><channel>' + body + '</channel></rss>').encode()
        rows = invest.feed(dict(url='https://example.org/rss', code='00700.HK'))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['at'], '2025-05-01T16:00:00+08:00')
        self.assertNotIn('00700.HK', str(download.call_args))

    @patch('news_sources.download')
    def test_invalid_sources(self, download):
        for url in ('http://example.org/feed', 'https://example.org/feed?token=X'):
            with self.assertRaises(ValueError):
                invest.feed(dict(url=url))
        download.assert_not_called()
