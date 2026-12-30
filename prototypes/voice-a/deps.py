"""Pin local inference dependencies. Download only when explicitly requested."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import zipfile

CACHE = Path(os.environ.get("SYMBIO_VOICE_CACHE", Path.home() / "Library/Caches/SymbioVoiceA"))
REPO = "https://github.com/ggml-org/llama.cpp"
MODEL = "https://www.modelscope.cn/models/Qwen/Qwen3-1.7B-GGUF/resolve/master"
FILES = {
    "llama.zip": (
        REPO + "/releases/download/b6500/llama-b6500-bin-macos-arm64.zip",
        "4f34ae19823ee22e8036d6da91f083ca62ab926c2a0a4a5ce9df34897360087b",
    ),
    "source.tar.gz": (
        "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b6500",
        "f2a188b194f25178460eecda7a7619b34d0b53421588faa2e6f0287a96674f28",
    ),
    "model.gguf": (
        MODEL + "/Qwen3-1.7B-Q8_0.gguf",
        "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a",
    ),
    "Qwen-LICENSE": (
        MODEL + "/LICENSE",
        "5de36594c10839788a8c589443a8ef9d8b8d17c65a1b5807206ae037fc36c6bd",
    ),
}


def check(path, sha):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(2**20), b""):
            digest.update(block)
    if digest.hexdigest() != sha:
        raise SystemExit(f"Checksum mismatch: {path}")


def prepare(fetch):
    for name, (url, sha) in FILES.items():
        path = CACHE / name
        if not path.is_file():
            if not fetch:
                raise SystemExit(f"Missing {path}. Run python3 deps.py --fetch to populate the cache.")
            CACHE.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=CACHE) as temp:
                target = Path(temp) / name
                subprocess.run(["curl", "-fL", "--retry", "2", "--proto", "=https",
                                "--proto-redir", "=https", "-o", target, url], check=True)
                check(target, sha)
                target.replace(path)
        else:
            check(path, sha)


def unpack(root):
    inc = root / "include"
    lib = root / "lib"
    inc.mkdir()
    lib.mkdir()
    names = ["ggml", "ggml-cpu", "ggml-alloc", "ggml-backend", "ggml-opt", "gguf"]
    with tarfile.open(CACHE / "source.tar.gz") as src:
        for name in ["include/llama.h"] + [f"ggml/include/{n}.h" for n in names]:
            (inc / Path(name).name).write_bytes(src.extractfile("llama.cpp-b6500/" + name).read())
    with zipfile.ZipFile(CACHE / "llama.zip") as binary:
        libs = ["ggml", "ggml-metal", "ggml-blas", "ggml-base", "ggml-rpc", "ggml-cpu", "llama"]
        for name in ["LICENSE", "ggml-metal.metal", "ggml-common.h", "ggml-metal-impl.h"] + [
            f"lib{n}.dylib" for n in libs
        ]:
            (lib / name).write_bytes(binary.read("build/bin/" + name))
    for name in ("model.gguf", "Qwen-LICENSE"):
        (root / name).symlink_to((CACHE / name).resolve())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--unpack", type=Path)
    args = parser.parse_args()
    prepare(args.fetch)
    if args.unpack:
        unpack(args.unpack)
