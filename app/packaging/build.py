"""Build the Apple Silicon drag-install image from an explicit runtime manifest."""
import hashlib
import os
import platform
import plistlib
import shutil
import runpy
import struct
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PYTHON_URL = ('https://github.com/astral-sh/python-build-standalone/releases/download/20261215/'
              'cpython-3.12.16%2B20261215-aarch64-apple-darwin-pgo%2Blto-full.tar.zst')
PYTHON_SHA = '048c169011966390a1532ff083434b22a8e2fbbf8d70d8a315f4ed1b65152ba2'
YAML_URL = ('https://files.pythonhosted.org/packages/05/8e/'
            '961c0007c59b8dd7729d542c61a4d537767a59645b82a0b521206e1e25c2/pyyaml-6.0.3.tar.gz')
YAML_SHA = 'd76623373421df22fb4cf8817020cbb7ef15c725b9d5e45f17e189bfc384190f'
PILLOW_URL = ('https://files.pythonhosted.org/packages/39/4b/'
              'f2ed53d83aa44ac19599ac0a54897f867fafb95f406980d1e24083f8cbe3/'
              'pillow-13.0.0-cp312-cp312-macosx_11_0_arm64.whl')
PILLOW_SHA = 'fc481f742ccda20e9ed760b8f978dff50f2a4e9bc253ac167fb0a05b0783ef52'
APP_FILES = """voice-Serena.mp3 voice-Vivian.mp3 voice-Uncle_Fu.mp3 maker.css maker.js studio_auto.py studio_tts.py studio_voice.py studio_comfy.py studio_align.py studio_captions.py studio_ai.py production.py studio_render.py app.js knowledge.py knowledge_assets.py knowledge_repository.py knowledge_web.py knowledge_pdf.py knowledge_evidence.py knowledge_library.py knowledge_organize.py knowledge_removal.py knowledge_session.py knowledge-tool.cjs knowledge-pages.cjs knowledge_lens.py knowledge_audit.py knowledge_study.py knowledge_feeds.py knowledge_daily.py knowledge_digest.py knowledge_suggestions.py knowledge_topic.py knowledge_clock.py knowledge_topics.js knowledge_media.js knowledge_increment.js knowledge_media.py knowledge_increment.py knowledge_transcribe.py knowledge_frames.swift knowledge_semantic.js knowledge_semantic.py knowledge_vectors.py knowledge_index.py knowledge_bridge.py knowledge_bridge.js knowledge_radar.js knowledge_radar.py knowledge_radar_compare.py knowledge_decisions.js knowledge_decisions.py knowledge_reflection.py knowledge_reflection.js knowledge_followup.py knowledge_followup.js knowledge_brief.js knowledge_suggestions.js knowledge_firefly.js knowledge_firefly.css knowledge.js knowledge_desk.js knowledge_study.js knowledge.css daily.py daily_schedule.py daily_editor.py news_topics.py news_sources.py source_manager.js daily.js daily.css review.py review.js review_desk.js review_desk.css review-art.js review.css board.css board.js boards.py chat.css chat.js conversations.py
studio_archive.py studio_audit.py studio_autowriter.py studio_cinema.py
studio_commission.py studio_content.py studio_copyguard.py studio_covers.py
studio_cut.py studio_delivery.py studio_demo.py studio_demo_audio.py
studio_demo_render.py studio_design.py studio_direction.py studio_director_tools.py
studio_discovery.py studio_dossier.py studio_editorial.py studio_film.py
studio_inputs.py studio_inquiry.py studio_jacket.py studio_jobs.py
studio_local_models.py studio_longform.py studio_materials.py studio_pacing.py
studio_packaging.py studio_performance.py studio_pilot.py studio_pitch.py
studio_precision.py studio_progress.py studio_retouch.py studio_schedule.py
studio_screening.py studio_sound.py studio_soundscape.py studio_sources.py
studio_story.py studio_timeline.py studio_topics.py studio_versions.py
studio_visual_motion.py studio_visuals.py studio_writer.py
invest_market.js invest_chart.js invest.js invest.css
invest_research.js invest.py invest_store.py invest_disclosure.py invest_ai.py invest_filings.py invest_reading.py invest_brief.py invest_schedule.py
invest_quant.js
invest_portfolio.js
invest_data.js
invest_ai.js
invest_filings.js
invest_brief.js
investment/__init__.py investment/alerts.py investment/broker.py investment/commitments.py
investment/financial_review.py investment/hypothesis.py investment/impact.py investment/ledger.py
investment/matching.py investment/paper.py investment/personal_daily.py investment/portfolio.py
investment/relevance.py investment/retrospective.py investment/samples.py investment/sources.py
investment/statements.py investment/strategy.py investment/theses.py investment/thesis_review.py
investment/valuation.py investment/vault.py investment/wire.py
investment/company_archive.py investment/comparisons.py investment/counter_review.py
investment/discovery.py investment/event_study.py investment/experiment_archive.py
investment/experiment_review.py investment/experiments.py investment/factors.py
investment/industry.py investment/industry_metrics.py investment/portfolio_risk.py
investment/relationships.py investment/report_ideas.py investment/research_ai.py
investment/research_archive.py investment/research_calendar.py investment/research_changes.py
investment/research_evidence.py investment/research_reports.py investment/research_runs.py
investment/research_versions.py investment/simulation.py investment/stability.py
investment/validation.py
hub/__init__.py hub/api.py hub/tasks.py hub/store.py hub/schema.py hub/commitments.py hub/edits.py hub/links.py
hub/planner.py hub/plans.py hub/evidence.py hub/creative.py hub/relay.py hub/changes.py hub/decisions.py
books/__init__.py books/entry.js books/firefly.js books/archive.py books/backup.py books/comparison.py books/dispatch.py
books/epub.py books/genres.py books/library.py books/outcomes.py books/pdf.py books/records.py
books/reports.py books/roundtable.py books/routes.py books/search.py books/shore.epub books/mist.pdf
ai_providers/__init__.py ai_providers/codex.py ai_providers/dsh.py ai_providers/knowledge.py ai_providers/panel.py ai_providers/panel.js ai_providers/panel.css
desk.py dialogue.py engine.py model_selection.py model-catalog.cjs frame-bridge.js grid.js index.html learning.py
native_host.py restore_backup.py scenes.py server.py observation.py observation.js home.js home.css hub.js hub.css inbox.js commitments.js commitments.css plan.js lanhuan.css orbit.js orbit.css helix.js helix.css settings.js settings.css appearance.js appearance.css style.css symbio-web.cjs
firefly_memory.js firefly_memory.css
firefly_brief.js firefly_brief.css voice/research.py firefly_native.py firefly_files.py firefly_tools.py firefly_team.py firefly_route.py firefly_roles.py firefly_tools.js firefly_tools.css firefly_route.js firefly_team.js firefly_team.css
symbio.svg verify.py visuals.js knowledge_repository.js knowledge_editor.js knowledge_organize.js knowledge_removal.js knowledge_reading.js knowledge_region.js knowledge_chat.js knowledge_finding.py knowledge_tasks.py knowledge_plans.py knowledge_plan_report.py knowledge_gaps.py knowledge_tasks.js knowledge_plans.js knowledge_outcomes.py knowledge_outcomes.js knowledge_sharing.py knowledge_sharing.js knowledge_changes.py knowledge_impact.py knowledge_changes.js knowledge_rules.py knowledge_rules.js knowledge_research.py knowledge_progress.py knowledge_research.js vendor/marked.min.js vendor/highlight.min.js
vendor/marked-LICENSE.txt vendor/highlight-LICENSE.txt""".split()
SCENES = 'review inspiration read invest video career film radar media'.split()
MINIMUM = '26.0'
VERSION = '5.0.0'
NAME = f'Symbio-{VERSION}-macOS-arm64.dmg'


def run(*cmd, **kw):
    subprocess.run(cmd, check=True, **kw)


def digest(path):
    sha = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024*1024), b''):
            sha.update(chunk)
    return sha.hexdigest()


def download(path, url, expected):
    if not path.exists():
        run('/usr/bin/curl', '--fail', '--location', '--retry', '3', '--proto', '=https',
            '--proto-redir', '=https', '--max-time', '360', '--output', path, url)
    if digest(path) != expected:
        raise ValueError(f'Checksum mismatch for {path}')
    return path


def unpack(archive, selector, target):
    # Only extract regular files from verified archives. Do not follow archived links.
    for entry in archive:
        rel = selector(entry.name)
        if not rel or not entry.isfile():
            continue
        path = target / rel
        if not path.resolve().is_relative_to(target.resolve()):
            raise ValueError(entry.name)
        path.parent.mkdir(exist_ok=True, parents=True)
        with archive.extractfile(entry) as src, path.open('xb') as dst:
            shutil.copyfileobj(src, dst)
        if path.name == 'python3.12' or path.suffix == '.so':
            path.chmod(0o755)


def python_member(name):
    if name.startswith('python/licenses/'):
        return 'licenses/' + Path(name).name
    rel = name.removeprefix('python/install/')
    if rel == 'bin/python3.12':
        return 'runtime/' + rel
    stdlib = 'lib/python3.12/'
    if not rel.startswith(stdlib) or not rel.endswith(('.py', '.so', '/LICENSE.txt')):
        return None
    skip = {'site-packages', 'test', 'tests', 'ensurepip', 'venv', 'idlelib', 'tkinter',
            'turtledemo', 'lib2to3', 'config-3.12-darwin', '__pycache__'}
    if skip.intersection(Path(rel).parts) or Path(rel).name.startswith('_tkinter.'):
        return None
    return 'runtime/' + rel


def yaml_member(name):
    base = 'pyyaml-6.0.3/'
    if name == base + 'LICENSE':
        return 'licenses/LICENSE.pyyaml.txt'
    if name.startswith(base+'lib/yaml/') and name.endswith('.py'):
        return 'payload/app/' + name.removeprefix(base+'lib/')


def unpack_pillow(wheel, resources):
    # -I -S skips site-packages. Keep Pillow and its native libraries in the private runtime.
    with zipfile.ZipFile(wheel) as source:
        for item in source.infolist():
            name = item.filename
            if name == 'pillow-13.0.0.dist-info/licenses/LICENSE':
                target = resources/'licenses/LICENSE.pillow.txt'
            elif name.startswith('PIL/') and name.endswith(('.py', '.so', '.dylib')):
                target = resources/'runtime/lib/python3.12'/name
            else:
                continue
            if '..' in Path(name).parts or not target.resolve().is_relative_to(resources.resolve()):
                raise ValueError(name)
            target.parent.mkdir(exist_ok=True, parents=True)
            with source.open(item) as src, target.open('xb') as dst:
                shutil.copyfileobj(src, dst)
            if target.suffix in ('.so', '.dylib'):
                target.chmod(0o755)


def package(bundle, cache):
    import zstandard
    resources = bundle / 'Contents/Resources'
    # voice/pack.py already copied the allowlisted payload, YAML and licenses.
    deps = runpy.run_path(str(ROOT/'prototypes/voice-a/deps.py'))
    voice = deps['FILES']
    deps['check'](resources/'model.gguf', voice['model.gguf'][1])
    python = download(cache/'cpython.tar.zst', PYTHON_URL, PYTHON_SHA)
    pillow = download(cache/'pillow.whl', PILLOW_URL, PILLOW_SHA)
    with python.open('rb') as f, zstandard.ZstdDecompressor().stream_reader(f) as stream:
        with tarfile.open(fileobj=stream, mode='r|') as tar:
            unpack(tar, python_member, resources)
    unpack_pillow(pillow, resources)
    (resources/'licenses/SOURCES.txt').write_text(
        f'CPython 3.12.16 (python-build-standalone)\n{PYTHON_URL}\nSHA-256 {PYTHON_SHA}\n'
        f'PyYAML 6.0.3 (pure Python)\n{YAML_URL}\nSHA-256 {YAML_SHA}\n'
        f'Pillow 13.0.0 (arm64)\n{PILLOW_URL}\nSHA-256 {PILLOW_SHA}\n'
        + ''.join(f'{name}\n{url}\nSHA-256 {sha}\n' for name, (url, sha) in voice.items()))
    plist = bundle/'Contents/Info.plist'
    info = plistlib.loads(plist.read_bytes())
    info.update(SymbioStandalone=True, LSMinimumSystemVersion=MINIMUM,
                CFBundleShortVersionString=VERSION, CFBundleVersion='500')
    plist.write_bytes(plistlib.dumps(info))
    runtime = resources/'runtime'
    native = sorted(runtime.rglob('*.dylib')) + sorted(runtime.rglob('*.so'))
    for path in native + [runtime/'bin/python3.12', bundle]:
        run('/usr/bin/codesign', '--force', '--sign', '-', path, stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE)
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', bundle)


def layout(volume):
    from ds_store import DSStore
    (volume/'Applications').symlink_to('/Applications')
    with DSStore.open(str(volume/'.DS_Store'), 'w+') as view:
        view['.']['vSrn'] = ('long', 1)
        view['.']['icvl'] = ('type', b'icnv')
        view['.']['bwsp'] = dict(ShowStatusBar=False, ShowSidebar=False, ShowToolbar=False,
                                 ShowPathbar=False, ShowTabView=False, ContainerShowSidebar=False,
                                 WindowBounds='{{240, 180}, {580, 296}}')
        view['.']['icvp'] = dict(viewOptionsVersion=1, arrangeBy='none', iconSize=116.0,
                                 gridSpacing=115.0, gridOffsetX=0.0, gridOffsetY=0.0, textSize=14.0,
                                 showIconPreview=True, showItemInfo=False, labelOnBottom=True,
                                 backgroundType=0, scrollPositionX=0.0, scrollPositionY=0.0)
        view['Symbio.app']['Iloc'] = (152, 120)
        view['Applications']['Iloc'] = (428, 120)


def clear_finder_positions(raw):
    """Remove makehybrid's (-1,-1) icon positions from the new HFS+ catalog.

    Those positions expose a com.apple.FinderInfo xattr on every signed file.
    Only handle the contiguous catalog generated here. Never scan file data
    for byte patterns. The volume icon layout is stored separately in .DS_Store.
    """
    import mmap
    with raw.open('r+b') as handle, mmap.mmap(handle.fileno(), 0) as image:
        clear_catalog(image)


def clear_catalog(image):

    def number(offset, fmt='I'):
        return struct.unpack_from('>'+fmt, image, offset)[0]

    # Apple partition map, followed by the HFS+ volume header and catalog fork.
    partition = 1024
    if image[partition:partition+2] != b'PM' or image[partition+48:partition+58] != b'Apple_HFS\0':
        raise ValueError('Unexpected HFS partition map')
    volume = 512 * number(partition+8)
    header = volume+1024
    if image[header:header+4] != b'H+\x00\x04':
        raise ValueError('Unexpected HFS+ volume header')
    block = number(header+40)
    catalog = volume + block*number(header+288)
    length = number(header+272, 'Q')
    if not (block and length and length <= block*number(header+292) and catalog+length <= len(image)):
        raise ValueError('Expected a contiguous catalog')
    size = number(catalog+32, 'H')
    leaf = number(catalog+24)
    seen = set()
    records = 0
    if size < 512 or size > length:
        raise ValueError('Invalid catalog node size')
    while leaf:
        node = catalog + leaf*size
        if leaf in seen or node+size > catalog+length or image[node+8] != 0xff:
            raise ValueError('Invalid catalog leaf chain')
        seen.add(leaf)
        count = number(node+10, 'H')
        end = node+size
        offsets = [number(end-2*(i+1), 'H') for i in range(count+1)]
        if offsets[0] < 14 or offsets[-1] > size-2*len(offsets):
            raise ValueError('Invalid catalog record table')
        for lower, upper in zip(offsets, offsets[1:]):
            rec = node+lower+2+number(node+lower, 'H')
            if rec+2 > node+upper:
                raise ValueError('Invalid catalog key')
            records += 1
            if number(rec, 'H') not in (1, 2):  # folders and files only
                continue
            if rec+80 > node+upper:
                raise ValueError('Truncated Finder information')
            if image[rec+48:rec+80] == bytes(10)+b'\xff'*4+bytes(18):
                image[rec+58:rec+62] = bytes(4)
        leaf = number(node)
    if not records or records != number(catalog+20):
        raise ValueError('Incomplete catalog')


def build(destination, cache):
    if (platform.system(), platform.machine()) != ('Darwin', 'arm64'):
        raise SystemExit('Run the build on an Apple Silicon Mac.')
    destination.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    output = destination/NAME
    if output.exists() or output.with_suffix('.dmg.sha256').exists():
        raise FileExistsError(output)
    with tempfile.TemporaryDirectory(prefix='symbio-release-') as temp:
        base = Path(temp).resolve()
        volume = base/'Symbio'
        volume.mkdir()
        bundle = volume/'Symbio.app'
        run('/bin/bash', ROOT/'app/voice/build.sh', 'installed', bundle,
            env=dict(os.environ, MACOSX_DEPLOYMENT_TARGET=MINIMUM))
        package(bundle, cache)
        run('/usr/bin/python3', ROOT/'app/packaging/smoke.py', bundle)
        layout(volume)
        raw = base/'volume.dmg'
        run('/usr/bin/hdiutil','makehybrid','-hfs','-hfs-volume-name','Symbio',
            '-hfs-openfolder',volume,'-o',raw,volume)
        clear_finder_positions(raw)
        run('/usr/bin/hdiutil','convert',raw,'-format','UDZO','-o',base/NAME)
        run('/usr/bin/hdiutil','verify',base/NAME)
        shutil.copyfile(base/NAME, output)
    line = f'{digest(output)}  {NAME}\n'
    output.with_suffix('.dmg.sha256').write_text(line, encoding='ascii')
    print(line, end='')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: build.py OUTPUT_DIRECTORY CACHE_DIRECTORY')
    build(*(Path(arg).resolve() for arg in sys.argv[1:]))
