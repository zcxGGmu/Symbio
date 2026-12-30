"""Run the synthetic input fixture via the real macOS recognizer, without mic access."""
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "build/qa/Symbio-Voice-A.app/Contents/MacOS/SymbioVoice"
CASES = ["为什么？", "第二条呢？", "等一下，直接说重点。", "那你能讲个小猫的故事吗？", "结束对话。"]


def run():
    with tempfile.TemporaryDirectory(prefix="voice-a-") as directory:
        for text in CASES:
            subprocess.run(["say", "-v", "Tingting", "-o", text + ".aiff", text], cwd=directory, check=True)
        out = subprocess.run([str(APP)], cwd=directory, timeout=135, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, check=True).stdout
        heard = [line for line in out.splitlines() if '["heard",' in line]
        passed = (len(heard) == len(CASES) and out.count('["cut", true]') >= 3
                  and '["model", "' in out and '["model", ""]' not in out
                  and '["end", false, false, "ring"]' in out
                  and not any('["' + s + '",' in out for s in
                              ("failed", "closed", "timeout", "setup error", "playFailed")))
        if not passed:
            raise SystemExit(out)
        print(*heard, sep="\n")
        print("OK: five synthetic turns, voice interruption, local inference, close and ring")


if __name__ == "__main__":
    run()
