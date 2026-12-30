"""Read an already-opened Symbio root in a short-lived, isolated interpreter."""
import json
import os
from pathlib import Path
import sys


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import desk
    from voice import scenes
    # Do not change a live server's DATA, cache, cwd or write destination. There
    # is no path, arbitrary operation or practice-zone selector in the request.
    os.fchdir(int(sys.argv[1]))
    desk.DATA = Path('.')
    queries = json.load(sys.stdin)
    cards = [scenes.snapshot(query, False) for query in queries]
    print(json.dumps(cards, ensure_ascii=False))


if __name__ == '__main__':
    main()
