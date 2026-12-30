"""Local progress, personal commitments and explicit project tracking."""

import os


def access(practice):
    """Deployment choice. A web request may select a zone, never its rollout level."""
    mode = os.environ.get('SYMBIO_HUB_MODE', 'off')
    if mode == 'full' or (practice is True and mode in ('practice', 'readonly')):
        return 'full'
    return 'readonly' if mode == 'readonly' else 'off'
