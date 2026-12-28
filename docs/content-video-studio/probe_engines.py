"""Offline R01 check for installed macOS bundles. No login, sessions or model requests."""
import json
from pathlib import Path
import plistlib
import subprocess
import tempfile


def describe(bundle, tool, args, methods=()):
    path = Path("/Applications", bundle + ".app", "Contents")
    if not (path / "Info.plist").is_file():
        return {"installed": False}
    with (path / "Info.plist").open("rb") as f:
        info = plistlib.load(f)
    result = {"app": info.get("CFBundleShortVersionString"), "build": info.get("CFBundleVersion")}
    if methods:
        result["codexScheme"] = any("codex" in url.get("CFBundleURLSchemes", [])
                                    for url in info.get("CFBundleURLTypes", []))
    with tempfile.TemporaryDirectory(prefix="symbio-r01-") as temp:
        root = Path(temp)
        (root / "codex").mkdir()
        env = dict(PATH="/usr/bin:/bin:/usr/sbin:/sbin", LANG="en_US.UTF-8",
                   TMPDIR=temp, HOME=temp, CODEX_HOME=str(root / "codex"),
                   DSH_HOME=str(root / "dsh"), DSH_AGENTS_HOME=str(root / "agents"),
                   DSH_TELEMETRY_DISABLED="1")

        def run(*flags):
            cmd = [str(path / "Resources" / tool), *flags]
            return subprocess.run(cmd, cwd=temp, env=env, check=True, text=True,
                                  stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, timeout=15).stdout

        try:
            result["cli"] = run("--version").strip()[:80]
            for command, options in args.items():
                help_text = run(command, "--help")
                result[command] = {name: name in help_text for name in options}
            if methods:
                run("app-server", "generate-json-schema", "--out", "schema", "--experimental")
                found = set()
                for file in (root / "schema").rglob("*.json"):
                    content = file.read_text(encoding="utf-8")
                    found.update(m for m in methods if json.dumps(m) in content)
                result["schema"] = {m: m in found for m in methods}
        except (OSError, subprocess.SubprocessError) as exc:
            result["unverified"] = type(exc).__name__
    return result


if __name__ == "__main__":
    print(json.dumps({
        "dsh": describe("DeepSeek Harness", "runtime/cli/bin/dsh",
                        {"headless": ["--session-id", "--json", "--approval-policy", "--permission-mode"]}),
        "codex": describe("ChatGPT", "codex-cli/CodexCLI.app/Contents/MacOS/codex",
                          {"exec": ["--json", "resume"], "queue": ["--thread", "--resume"]},
                          ("thread/start", "thread/resume", "thread/read", "turn/start",
                           "turn/interrupt", "turn/completed", "item/agentMessage/delta",
                           "item/commandExecution/requestApproval", "thread/tokenUsage/updated")),
    }, indent=2))
