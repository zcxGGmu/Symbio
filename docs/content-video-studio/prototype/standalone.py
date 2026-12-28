"""Bundle the offline review into one HTML file without a build dependency."""
from base64 import b64encode
from pathlib import Path
import json
import mimetypes
import re
import sys

ROOT = Path(__file__).resolve().parent


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def data_url(name):
    mime = mimetypes.guess_type(name)[0]
    data = b64encode((ROOT / name).read_bytes()).decode("ascii")
    return f"data:{mime};base64,{data}"


def bundle():
    page = read("index.html")
    css = read("studio.css")
    page = page.replace('<link rel="stylesheet" href="studio.css">', f"<style>{css}</style>")
    page = page.replace("connect-src 'none'", "script-src 'unsafe-inline'; connect-src 'none'")
    scripts = "\n".join(read(p) for p in re.findall(r'<script defer src="(.*?)"></script>', page))
    page = re.sub(r'<script defer src=".*?"></script>\n?', "", page)
    scripts = scripts.replace("assets/symbio.svg", data_url("assets/symbio.svg"))
    page = page.replace("assets/symbio.svg", data_url("assets/symbio.svg"))
    for name in ["night.jpg", "topics.jpg"]:
        scripts = scripts.replace("assets/" + name, data_url("assets/" + name))
    voices = {p.stem[6:]: data_url("assets/" + p.name) for p in (ROOT / "assets").glob("voice-*.mp3")}
    scripts = scripts.replace("'assets/voice-'+name+'.mp3'", json.dumps(voices) + "[name]")
    return page.replace("</body>", "<script>\n" + scripts + "\n</script>\n</body>")


if __name__ == "__main__":
    if len(sys.argv) != 2 or Path(sys.argv[1]).resolve() == ROOT / "index.html":
        sys.exit("Pass a new HTML output path outside the prototype.")
    Path(sys.argv[1]).write_text(bundle(), encoding="utf-8")
