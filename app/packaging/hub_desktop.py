"""H20 macOS only. Instrument disposable copies of the real AppKit builds."""
import argparse
import json
import os
from pathlib import Path
import plistlib
import runpy
import shutil
import socket
import subprocess
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[2]

# Run in the actual main-frame page world, after the first native navigation callback.
PROBE = r"""
const require = (ok,what)=>{if(!ok)throw Error(what)}
const has = q=>!!document.querySelector(q)
const wait = async q=>{
  for(let i=0;i<80;i++){
    if(has(q))return
    await new Promise(r=>setTimeout(r,100))
  }
  throw Error(q)
}
await wait('#hcontent')
require(Object.keys(S.scenes).length===9&&!practice,'startup')
require(!!window.VoiceA===voice,'flavor')
const links='[data-home=hub],[data-home=projects]'
const write='#hAttention,[data-home=plan]'
require(has(links)===(mode==='readonly')&&!has(write),'formal access')
if(mode==='readonly'){
  document.querySelector('[data-home=projects]').click()
  await wait('#commitments [data-cmd=list]')
  document.querySelector('#commitments [data-cmd=list]').click()
  await wait('#commitments:not([inert])')
  require(!has('#commitments input'),'read-only')
  document.querySelector('dialog[open]').close()
}
require(await switchZone(true),'practice')
require(has(links)===(mode!=='off')&&has(write)===(mode!=='off'),'practice access')
if(mode!=='off'){
  document.querySelector('[data-home=hub]').click()
  await wait('#hub [name=hubScene]')
  require(document.querySelectorAll('[name=hubScene]').length===9,'scene picker')
  document.querySelector('dialog[open]').close()
  const view=await api('hubProjectOpen')
  require(view.practice&&view.projects.length===0,'clean library')
  await api('hubProjectClose',{scope:view.scope})
}
require(await switchZone(false),'back')
await new Promise(r=>setTimeout(r,400))
require(!has(write)&&!practice,'return')
return 'checked'
"""

# Prevent any real activation before it could reach the voice engine.
BRIDGE = """
        if([@[@"begin",@"authorize",@"preview"] containsObject:m.body[@"op"]]){
            fprintf(stderr,"unexpected voice start\\n"); exit(28);
        }
"""
CALL = """
    if(!self.loaded){
        NSString *probe=[NSString stringWithContentsOfFile:NSProcessInfo.processInfo.environment[@"PROBE"]
                                      encoding:NSUTF8StringEncoding error:NULL];
        [self.board callAsyncJavaScript:probe arguments:@{@"mode":NSProcessInfo.processInfo.environment[@"SYMBIO_HUB_MODE"],
              @"voice":@(NSProcessInfo.processInfo.environment[@"VOICE"].boolValue)}
              inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id value,NSError *error){
              if(error||![value isEqual:@"checked"]){NSLog(@"Probe failed %@ %@",value,error);exit(29);}
              puts("native checked");fflush(stdout);[NSApp terminate:nil];
        }];
    }
"""
AUDIT = """
def audit(event,args):
    if event=='socket.connect' and isinstance(args[1],tuple) and args[1][0] not in ('127.0.0.1','::1'):
        os._exit(31)
    if event=='subprocess.Popen' and 'launchctl' in str(args[0]) and 'print' not in args[1]:
        os._exit(32)
sys.addaudithook(audit)
"""


def replace(path, before, after):
    text = path.read_text()
    if text.count(before) != 1:
        raise ValueError(before)
    path.write_text(text.replace(before, after))


def instrument(app):
    # Never build against or send a stop request to an existing desktop service.
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = str(listener.getsockname()[1])
    native = app/'Symbio.m'
    native.write_text(native.read_text().replace('18761', port).replace('18764', port)
        .replace('NSHomeDirectory()', 'NSProcessInfo.processInfo.environment[@"HOME"]'))
    replace(app/'server.py', "('127.0.0.1',18761)", "('127.0.0.1',"+port+")")
    replace(app/'voice/desktop.py', '18765 if qa else 18764', port)
    replace(native, '    self.loaded=YES;', CALL+'    self.loaded=YES;')
    replace(native, 'if([m.name isEqual:@"voice"]){', 'if([m.name isEqual:@"voice"]){'+BRIDGE)
    replace(native, '    installVideoDownloads(cfg.userContentController,self);',
            '    cfg.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;\n    installVideoDownloads(cfg.userContentController,self);')
    replace(native, '[w makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];', '[w orderBack:nil];')
    replace(native, 'NSApplicationActivationPolicyRegular', 'NSApplicationActivationPolicyAccessory')
    replace(app/'server.py', 'import desk,threading,re,native_host', AUDIT+'\nimport desk,threading,re,native_host')
    replace(app/'server.py', "        print('READY '", """        def report():
            names=sorted(t.name for t in threading.enumerate() if t.name.endswith('-clock'))
            with open(os.environ['CLOCKS'],'a') as f:print(','.join(names),file=f)
        report()
        print('READY '""")
    replace(app/'server.py', "            if command.strip()!='STOP':continue",
            "            if command.strip()!='STOP':continue\n            report()")


def plain_payload(work):
    """Only the plain app's runtime manifest and shared scene/document support."""
    dest = work/'plain-runtime'
    manifest = runpy.run_path(str(work/'app/packaging/build.py'))
    files = ['app/'+name for name in manifest['APP_FILES']]
    files += ['dsh-core/dsh_route.py', 'dsh-core/remote.yml', 'workspace/AGENTS.md',
              'docs/system-blueprint.html', 'docs/github-project-comparison.html']
    files += [f'workspace/.dsh/skills/desk-{name}/SKILL.md' for name in manifest['SCENES']]
    for name in files:
        src = work/name
        assert src.resolve() == src and src.is_file()
        (dest/name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest/name)
    return dest/'Plain.app'


def exercise(work, kind, bundle, env):
    plist = bundle/'Contents/Info.plist'
    info = plistlib.loads(plist.read_bytes())
    info['CFBundleIdentifier'] = 'local.symbio.hubtest.'+uuid.uuid4().hex
    plist.write_bytes(plistlib.dumps(info))
    subprocess.run(['codesign','--force','-s','-',bundle], check=True)
    subprocess.run(['codesign','--verify','--deep','--strict',bundle], check=True)
    expected = '' if kind=='voice' else 'daily-clock,invest-clock,knowledge-clock'
    for mode in ('off', 'practice', 'readonly'):
        home = work/(kind+'-'+mode)
        home.mkdir()
        clocks = home/'clocks'
        if mode=='readonly' and kind=='voice':
            # Exercise the startup path with no local inference file.
            (bundle/'Contents/Resources/model.gguf').rename(home/'missing.gguf')
        child = dict(env, HOME=str(home), CFFIXED_USER_HOME=str(home), CODEX_HOME=str(home/'.codex'),
                     CLOCKS=str(clocks), SYMBIO_HUB_MODE=mode, VOICE=str(int(kind!='plain')))
        result = subprocess.run([bundle/'Contents/MacOS/Symbio'], env=child, cwd=home, timeout=40,
                                stdout=subprocess.PIPE, text=True, check=True)
        assert 'native checked' in result.stdout
        assert clocks.read_text().splitlines() == [expected,expected]
        assert not (home/'Library/LaunchAgents').exists()
        assert not list(home.rglob('hub.sqlite3'))
        print('AppKit and WebKit passed', kind, mode, expected or 'no schedulers', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True, help='Verified Python and Pillow build cache')
    parser.add_argument('--staged', action='store_true')
    parser.add_argument('--only', choices=['plain', 'voice', 'installed'])
    args = parser.parse_args()
    if not __debug__:
        parser.error('Assertions required')
    with tempfile.TemporaryDirectory(prefix='symbio-h20-native-') as tmp:
        work = Path(tmp).resolve()
        revision = subprocess.check_output(['git','write-tree'], cwd=ROOT, text=True).strip() if args.staged else 'HEAD'
        with tempfile.TemporaryFile() as archive:
            subprocess.run(['git','archive',revision], cwd=ROOT, stdout=archive, check=True)
            archive.seek(0)
            subprocess.run(['tar','-xf','-','-C',work], stdin=archive, check=True)
        probe = work/'probe.js'
        probe.write_text(PROBE)
        instrument(work/'app')
        cache = os.environ.get('SYMBIO_VOICE_CACHE', str(Path.home()/'Library/Caches/SymbioVoiceA'))
        env = dict(PATH=os.environ['PATH'], HOME=str(work), SYMBIO_VOICE_CACHE=cache,
                   PROBE=str(probe), COPYFILE_DISABLE='1', LANG='en_US.UTF-8')
        for kind in ([args.only] if args.only else ['plain','voice','installed']):
            if kind=='plain':
                bundle = plain_payload(work)
                cmd = ['zsh','app/build-mac.sh',bundle]
            elif kind=='voice':
                bundle = work/'prototypes/voice-a/build/workbench-release/Symbio-Voice-Desk.app'
                cmd = ['bash','app/voice/build.sh','release']
            else:
                bundle = work/'Installed.app'
                cmd = ['bash','app/voice/build.sh','installed',bundle]
            subprocess.run(cmd, cwd=work, env=env, check=True)
            if kind=='installed':
                runpy.run_path(str(work/'app/packaging/build.py'))['package'](bundle, args.cache.resolve())
            exercise(work, kind, bundle, env)


if __name__ == '__main__':
    main()
