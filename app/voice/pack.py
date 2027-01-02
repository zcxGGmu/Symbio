"""Assemble one local desktop flavor. Share both the runtime manifest and original 3D renderer."""
from pathlib import Path
import json
import plistlib
import runpy
import shutil
import sys
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
APP = HERE.parent
ROOT = APP.parent
UI = ROOT/'prototypes/voice-a/ui'


def script(qa=False, installed=False):
    parts = [UI/(name+'.js') for name in ('mesh', 'renderer', 'particles')]
    parts += [HERE/(name+'.js') for name in ('facts','models','scenes','flows','execution','ideas','drafts','research','study','voices','conversation','firefly','workspace')]
    code = '\n'.join(p.read_text() for p in parts)
    code = 'const cities='+json.dumps(list(runpy.run_path(str(HERE/'weather.py'))['CITIES']))+'\n'+code
    return "'use strict'\nwindow.VoiceA=(()=>{\nconst installedVoice="+json.dumps(installed)+"\nconst synthetic="+('true' if qa else 'false')+"\n"+code+"\nreturn {markup,mount,signal,synthetic,library,sourceId:()=>sourceId}\n})()\n"


def page(source):
    anchor = '<script src="/home.js" defer></script>'
    assert source.count(anchor) == 1
    source = source.replace('<script src="/appearance.js">', '<meta name="symbio-voice" content="orbit">\n<script src="/appearance.js">')
    return source.replace(anchor, '<script src="/voice-a.js" defer></script>\n'+anchor).replace(
        '<link rel="stylesheet" href="/orbit.css">', '<link rel="stylesheet" href="/voice-a.css">\n<link rel="stylesheet" href="/orbit.css">')


def pack(dest, mode):
    manifest = runpy.run_path(str(APP/'packaging/build.py'))
    files = ['app/'+name for name in manifest['APP_FILES']]
    files += ['app/voice/helix.png','app/voice/firefly.bin']
    files += ['app/voice/desktop.py','app/voice/neural.py','app/voice/source.py','app/voice/linked.py','app/voice/formal.py','app/voice/study.py','app/voice/tools.py','app/voice/models.py','app/voice/scenes.py','app/voice/flows.py',
              'app/voice/weather.py','dsh-core/dsh_route.py','dsh-core/remote.yml','workspace/AGENTS.md',
              'docs/system-blueprint.html','docs/github-project-comparison.html']
    files += [f'workspace/.dsh/skills/desk-{name}/SKILL.md' for name in manifest['SCENES']]
    payload = dest/'Resources/payload'
    for name in files:
        src, target = ROOT/name, payload/name
        if src.resolve() != src or not src.is_file():
            raise ValueError(name)
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,target)
    # Match the standalone distribution. The desktop runs with -I, so user
    # site-packages must never be needed to read the DSH model catalog.
    cache = runpy.run_path(str(UI.parent/'deps.py'))['CACHE']
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache/'pyyaml.tar.gz'
    url, checksum = manifest['YAML_URL'], manifest['YAML_SHA']
    if not archive.is_file():
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            manifest['download'](Path(tmp)/archive.name, url, checksum).replace(archive)
    with tarfile.open(manifest['download'](archive, url, checksum)) as tar:
        manifest['unpack'](tar, manifest['yaml_member'], dest/'Resources')
    (dest/'Resources/licenses/PyYAML-source.txt').write_text(f'{url}\nSHA-256 {checksum}\n')
    assets = payload/'app/voice'
    index = payload/'app/index.html'
    index.write_text(page(index.read_text()))
    (assets/'workbench.js').write_text(script(mode=='qa', mode=='installed'))
    shutil.copyfile(HERE/'workbench.css',assets/'workbench.css')
    if mode=='qa':
        (assets/'synthetic').touch()
    plist = dest/'Info.plist'
    info = plistlib.loads(plist.read_bytes())
    info.update(CFBundleName='共生语音工作台', CFBundleDisplayName='Symbio · 深空工作台',
                CFBundleIdentifier='local.symbio.voiceworkbench.'+mode, LSMinimumSystemVersion='26.0',
                NSCalendarsWriteOnlyAccessUsageDescription='仅按你确认的标题与时间，向默认日历新增日程。',
                NSRemindersFullAccessUsageDescription='仅用来将你确认的提醒添加到默认列表，不遍历已有事项。',
                NSMicrophoneUsageDescription='仅在本次语音对话中使用麦克风，用于本机普通话识别和打断。结束后关闭，不保存录音。',
                NSSpeechRecognitionUsageDescription='在本机把语音转换为文字，用于当前对话。')
    if mode == 'installed':
        info.update(CFBundleName='共生 · Symbio', CFBundleDisplayName='共生 · Symbio',
                    CFBundleIdentifier='local.symbio.workbench', SymbioStandalone=True)
    plist.write_bytes(plistlib.dumps(info))


if __name__=='__main__':
    pack(Path(sys.argv[1]),sys.argv[2])
