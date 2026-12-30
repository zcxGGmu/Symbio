"""Assemble the offline WebView and check the phrase-to-clip contract."""
import json
from pathlib import Path
import subprocess
import sys
import wave

ROOT = Path(__file__).resolve().parent
UI = ROOT / "ui"
ASSETS = ROOT / "assets"


def build(destination):
    lines = json.loads((ASSETS / "phrases.json").read_text())
    clips = ASSETS / "clips"
    if len(lines) != 17 or {p.stem for p in clips.glob("*.wav")} != {f"{i:02d}" for i in range(17)}:
        raise ValueError("Voice index and recordings disagree")
    for i, text in enumerate(lines):
        with wave.open(str(clips / f"{i:02d}.wav")) as audio:
            if (not text.strip() or audio.getparams()[:3] != (1, 2, 24000)
                    or not 4800 < audio.getnframes() <= 24000 * 30):
                raise ValueError(f"Invalid clip {i}")
    units = ["icons", "mesh", "renderer", "particles", "workbench", "views", "conversation", "mount"]
    scripts = [(UI / (name + ".js")).read_text() for name in units]
    scripts.insert(5, "const lines=" + json.dumps(lines, ensure_ascii=False).replace("<", r"\u003c"))
    js = "\n;\n".join(scripts)
    subprocess.run(["node", "--check"], input=js, text=True, check=True)
    if "</script" in js.lower():
        raise ValueError("Unsafe script boundary")
    page = (UI / "index.html").read_text()
    html = page.replace("@@STYLE@@", (UI / "workbench.css").read_text()).replace("@@SCRIPT@@", js)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(html)


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build/ui/index.html")
