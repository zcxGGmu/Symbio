"""Offline INV-79 packaging checks. Never import build.py or start the HTTP server."""
import argparse
import ast
from collections import Counter
from html.parser import HTMLParser
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

APP = Path(__file__).resolve().parent
SCRIPTS = """invest_market.js invest_chart.js invest.js invest_research.js invest_quant.js
invest_portfolio.js invest_data.js invest_ai.js invest_filings.js invest_brief.js""".split()
WEB = {*SCRIPTS, 'invest.css'}


def assignment(file, name):
    for node in ast.parse((APP / file).read_text()).body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            return node.value
    raise ValueError('未找到 ' + name)


def manifest():
    value = assignment('packaging/build.py', 'APP_FILES')
    if (isinstance(value, ast.Call) and isinstance(value.func, ast.Attribute)
            and value.func.attr == 'split' and not value.args and not value.keywords):
        return ast.literal_eval(value.func.value).split()
    raise ValueError('APP_FILES 格式变化，请人工核对清单。')


def runtime():
    # Compare the source inventory only. Do not use it to select files for packaging.
    return WEB | {str(p.relative_to(APP)) for pattern in ('invest*.py', 'investment/*.py')
                  for p in APP.glob(pattern)}


def inventory_errors(names):
    expected = runtime()
    entries = Counter(names)
    for name in sorted(expected - entries.keys()):
        yield '缺少 ' + name
    for name, count in entries.items():
        if name.startswith(('invest', 'test_invest')) or 'mist-research-lab.html' in name:
            if name not in expected:
                yield '额外文件 ' + name
            if count > 1:
                yield '重复 ' + name


def copy_errors(root):
    expected = runtime()
    for name in sorted(expected):
        path = root / name
        if not path.is_file() or path.resolve() != path or path.read_bytes() != (APP / name).read_bytes():
            yield '缺失、链接或字节不符 ' + name
    for pattern in ('invest*', 'test_invest*', 'investment/**/*'):
        for path in root.glob(pattern):
            if path.is_file() and str(path.relative_to(root)) not in expected:
                yield '不应随包 ' + str(path.relative_to(root))


class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        src = attrs.get('src', '')
        if tag == 'script' and src.startswith('/invest'):
            self.sources.append((src[1:], 'defer' in attrs and 'async' not in attrs))


def web_checks():
    scripts = Scripts()
    scripts.feed((APP / 'index.html').read_text())
    if scripts.sources != [(name, True) for name in SCRIPTS]:
        raise ValueError('投资脚本顺序或 defer 不符。')
    assets = assignment('server.py', 'ASSETS')
    routes = [(k.value, ast.literal_eval(v)) for k, v in zip(assets.keys, assets.values)
              if isinstance(k, ast.Constant) and k.value.startswith('/invest')]
    expected = [('/' + p, (p, 'text/css' if p.endswith('.css') else 'application/javascript')) for p in WEB]
    if sorted(routes) != sorted(expected):
        raise ValueError('投资静态资源白名单不符。')
    for name in WEB | {'index.html', 'server.py'}:
        if 'mist-research-lab.html' in (APP / name).read_text():
            raise ValueError('发现原型引用 ' + name)


PROBE = """
import sys
from pathlib import Path
sys.path.insert(0, str(Path('app').resolve()))
import desk, engine
assert engine.STORAGE == Path.home() / 'Library/Application Support/Symbio'
for zone in (False, True):
    for op, key in (('Sources','sessions'), ('PaperList','items'), ('Store','stocks'),
                    ('Capacity','runs'), ('Discover','items'), ('RunList','items'),
                    ('ReportList','items'), ('IndustryRead','topics'), ('ExperimentList','items')):
        data = dict(scene='invest', practice=zone, op='invest' + op)
        if op in ('RunList','ReportList','IndustryRead','ExperimentList'):
            data['code'] = '00700.HK'
        result = desk.action(data)
        if op == 'Sources':
            assert set(result[key]) == {'CN','HK'}
        else:
            assert not result[key], op
"""


def projection(names):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve() / 'Contents/Resources/payload'
        for name in names:
            if not name.endswith('.py') and name not in WEB:
                continue
            src = APP / name
            if src.resolve() != src or not src.is_relative_to(APP) or not src.is_file():
                raise ValueError('清单路径无效 ' + name)
            dest = root / 'app' / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest)
        (root / 'dsh-core').mkdir()
        shutil.copyfile(APP.parent / 'dsh-core/dsh_route.py', root / 'dsh-core/dsh_route.py')
        env = dict(HOME=tmp, TMPDIR=tmp, PATH=os.defpath)
        for _ in range(2):
            subprocess.run([sys.executable, '-ISB', '-c', PROBE], cwd=root, env=env, check=True, timeout=30)
        return list(copy_errors(root / 'app'))


class Payload(unittest.TestCase):
    def test_projection(self):
        web_checks()
        names = manifest()
        self.assertEqual(list(inventory_errors(names)), [])
        self.assertEqual(projection(names), [])

    def test_missing_extra_duplicate_and_changed_files(self):
        names = sorted(runtime())
        bad = names[1:] + [names[-1], 'investment/prototypes/mist-research-lab.html', 'test_invest_ai.py']
        self.assertEqual(len(list(inventory_errors(bad))), 4)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            (root / 'invest.js').write_text('stale')
            (root / 'test_invest_ai.py').touch()
            errors = list(copy_errors(root))
            self.assertIn('缺失、链接或字节不符 invest.js', errors)
            self.assertIn('不应随包 test_invest_ai.py', errors)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--payload-app', type=Path, help='只读比对隔离安装副本中的 Contents/Resources/payload/app')
    args = parser.parse_args()
    web_checks()
    names = manifest()
    errors = list(inventory_errors(names))
    if args.payload_app:
        errors.extend(copy_errors(args.payload_app.resolve()))
    print('投资资源', len(runtime()), '清单或副本问题', len(errors), flush=True)
    if errors:
        print(*errors, sep='\n')
        sys.exit(1)
    if projection(names):
        sys.exit('清单投影与源码不符')
    print('清单投影及两次隔离进程检查通过。安装副本比对', '通过' if args.payload_app else '未执行')
