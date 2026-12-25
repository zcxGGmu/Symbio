"""Offline text transport for isolated tests. Never imported by the application."""
from contextlib import contextmanager
from unittest.mock import patch

import engine


@contextmanager
def mock_text(reply: str):
    """Keep real preview, ticket, persona and trace handling around a fixed reply."""
    def resolve(candidate=None):
        # profile() appends plugins in place, so each call needs a fresh route.
        return dict(info=dict(configured=True, provider='mock', model='fixture',
                              host='offline.invalid'), patch=[])

    with patch.object(engine.model_selection, 'resolve', side_effect=resolve), \
            patch.object(engine, '_tickets', {}), \
            patch('dialogue.run', side_effect=AssertionError('Text tests cannot open chat')), \
            patch.object(engine, 'run', autospec=True, return_value=reply) as send:
        yield send
