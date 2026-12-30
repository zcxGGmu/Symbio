"""H20. Execute the two versions in separate processes with disposable records."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
COMMON = r"""
from pathlib import Path
import sys, os, json, zipfile
sys.path.insert(0,str(Path.cwd()/'app'))
import desk, restore_backup
home = Path.home()
desk.engine.STORAGE = home
desk.DATA = home/'本地资料'
def call(op, **kw):
    return desk.action(dict(op=op, practice=False, **kw))
def backup(filename):
    Path(call('backup')['path']).rename(home/filename)
"""

BASELINE = r"""
sample = call('save', scene='film', title='合成观影观察', step=desk.SCENES['film']['steps'][0],
              fields=['示例','','',''], state='进行中', text='待验证的假设')
(home/'fixture.json').write_text(json.dumps(sample))
backup('stable.zip')
assert not list(desk.DATA.glob('中枢'))
"""

UPGRADE = r"""
from hub import store
expected = json.loads((home/'fixture.json').read_text())
desk.DATA = restore_backup.restore(home/'stable.zip', home/'upgrade', practice=False)
assert not store.path(desk.DATA).exists()
assert desk.records('任务') == [expected]
view = call('hubProjectOpen')
ticket = call('hubEditPreview', scope=view['scope'], revision=view['revision'],
              change=dict(action='goal', id='', title='保留六版目标', success='核对资料', horizon='月'))
call('hubEditCommit', scope=view['scope'], ticket=ticket['ticket'], requestId=ticket['requestId'])
original = store.read(desk.DATA, False)
assert len(original.data['goals']) == 1
os.environ['SYMBIO_HUB_MODE'] = 'off'
assert call('state')['hubAccess'] == 'off'
backup('current.zip')
with zipfile.ZipFile(home/'current.zip') as z:
    assert store.ARCHIVE in z.namelist() and not any(n.endswith('.sqlite3') for n in z.namelist())
desk.DATA = restore_backup.restore(home/'current.zip', home/'recovery', practice=False)
restored = store.read(desk.DATA, False)
assert restored.data == original.data and restored.library != original.library and not restored.grants
assert desk.records('任务') == [expected]
"""

ROLLBACK = r"""
try:
    restore_backup.restore(home/'current.zip', home/'refuse', practice=False)
except ValueError as exc:
    assert '不是共生' in str(exc), str(exc)
else:
    raise AssertionError('5.0 unexpectedly accepted the 6.0 archive')
assert not list((home/'refuse').glob('*'))
desk.DATA = restore_backup.restore(home/'stable.zip', home/'rollback', practice=False)
assert not (desk.DATA/'中枢').exists()
expected = json.loads((home/'fixture.json').read_text())
assert call('state')['tasks'][0]['id'] == expected['id']
assert desk.records('任务') == [expected]
saved = call('save', **dict(expected, title='仅在回退副本修改'))
assert saved['rev']==2 and desk.read('任务',expected['id'],1)==expected
backup('rollback.zip')
desk.DATA = restore_backup.restore(home/'rollback.zip', home/'check', practice=False)
assert desk.records('任务') == [saved]
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--staged', action='store_true')
    args = parser.parse_args()
    if not __debug__:
        parser.error('Assertions required')
    with tempfile.TemporaryDirectory(prefix='symbio-h20-rollback-') as tmp:
        base = Path(tmp).resolve()
        home = base/'sandbox'
        home.mkdir()
        env = dict(PATH=os.defpath, HOME=str(home), CODEX_HOME=str(home/'.codex'), SYMBIO_HUB_MODE='full')
        current = subprocess.check_output(['git','write-tree'], cwd=ROOT, text=True).strip() if args.staged else 'HEAD'
        for variant, revision in [('stable','v5.0.0'), ('current',current)]:
            folder = base/variant
            folder.mkdir()
            with tempfile.TemporaryFile() as archive:
                subprocess.run(['git','archive',revision,'app','dsh-core'], cwd=ROOT, stdout=archive, check=True)
                archive.seek(0)
                subprocess.run(['tar','-xf','-','-C',folder], stdin=archive, check=True)

        def run(version, script):
            subprocess.run([sys.executable,'-IB','-c',COMMON+script], env=env, cwd=base/version,
                           check=True, timeout=60)

        def digest(name):
            return hashlib.sha256((home/name).read_bytes()).digest()

        run('stable', BASELINE)
        source = digest('stable.zip')
        run('current', UPGRADE)
        upgraded = digest('current.zip')
        run('stable', ROLLBACK)
        assert source == digest('stable.zip') and upgraded == digest('current.zip')
        print('5.0 archive -> 6.0 -> disabled backup and recovery passed')
        print('5.0 rejected the new format and restored, edited and backed up a separate old copy')


if __name__ == '__main__':
    main()
