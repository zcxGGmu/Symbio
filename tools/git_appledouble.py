#!/usr/bin/python3 -IB
"""Quarantine AppleDouble sidecars in a local Git directory on macOS.

Run with the Git directory as the argument to inspect, add --apply to move.
An optional, reviewed copy in hooks/reference-transaction runs after ref writes.
Never run Git from this hook or read executable code from the worktree.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import time


MAGIC = bytes.fromhex("00051607 00020000")  # AppleDouble v2
PACK = re.compile(r"pack-(?:[a-f0-9]{40}|[a-f0-9]{64})\.(?:idx|pack|rev|mtimes|bitmap)")
LOOSE = re.compile(r"(?:[a-f0-9]{38}|[a-f0-9]{62})")


def candidates(root):
    objects = root / "objects"
    pack = objects / "pack"
    if pack.is_dir() and not pack.is_symlink():
        for item in pack.glob("._*"):
            name = item.name[2:]
            if PACK.fullmatch(name) or name == "multi-pack-index":
                yield item
    for folder in objects.glob("[0-9a-f][0-9a-f]"):
        if folder.is_dir() and not folder.is_symlink():
            for item in folder.glob("._*"):
                if LOOSE.fullmatch(item.name[2:]):
                    yield item
    for directory, dirs, files in os.walk(root / "refs", followlinks=False):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for name in files:
            if name.startswith("._") and len(name) > 2 and not name.endswith(".lock"):
                yield Path(directory) / name


def inspect_sidecar(path):
    # Both files must still exist. Never follow a symlink or touch the peer.
    peer = path.with_name(path.name[2:])
    if peer.name.startswith(".") or peer.is_symlink() or not peer.exists():
        return None
    entry = path.lstat()
    if not stat.S_ISREG(entry.st_mode) or not 26 <= entry.st_size <= 1048576:
        return None
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as src:
        data = src.read(1048577)
    if len(data) != entry.st_size or not data.startswith(MAGIC):
        return None
    return entry, data


def sweep(root, apply, quiet=False):
    if not all((root / d).is_dir() and not (root / d).is_symlink()
               for d in ("objects", "refs")) or not (root / "HEAD").is_file():
        raise ValueError("Expected a local Git directory with objects, refs and HEAD")
    archive = root / "appledouble-backup"
    for path in candidates(root):
        try:
            result = inspect_sidecar(path)
            if not result:
                continue
            entry, data = result
            rel = str(path.relative_to(root))
            if not quiet:
                print(("Quarantine " if apply else "Found ") + rel)
            if not apply:
                continue
            archive.mkdir(mode=0o700, exist_ok=True)
            if archive.is_symlink():
                raise ValueError("Refusing symlinked archive")
            # Identical sidecars share one backup on large-cluster volumes.
            digest = hashlib.sha256(data).hexdigest()
            target = archive / (digest + ".appledouble")
            if target.is_symlink() or (target.exists() and target.read_bytes() != data):
                raise ValueError("Unexpected backup file")
            record = json.dumps([time.time_ns(), rel, digest]) + "\n"
            flags = os.O_APPEND | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW
            with os.fdopen(os.open(archive / "paths.jsonl", flags, 0o600), "ab") as log:
                log.write(record.encode("ascii"))
            current = path.lstat()
            if (os.path.samestat(entry, current) and entry.st_mtime_ns == current.st_mtime_ns
                    and entry.st_size == current.st_size):
                os.replace(path, target)
        except FileNotFoundError:
            # A simultaneous transaction may already have moved this sidecar.
            continue


def main():
    here = Path(__file__).resolve()
    if here.name == "reference-transaction" and here.parent.name == "hooks":
        for _ in sys.stdin.buffer:
            pass
        if sys.argv[1:] == ["committed"]:
            try:
                sweep(here.parent.parent, True, quiet=True)
            except (OSError, ValueError) as error:
                print("AppleDouble cleanup:", error, file=sys.stderr)
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("git_dir", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    sweep(args.git_dir.resolve(), args.apply)


if __name__ == "__main__":
    main()
