"""Native smoke run. Test build cannot open an input tap, uses local speech fixtures and a muted mixer."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / 'prototypes/voice-a/build/workbench-qa/Symbio-Voice-Desk.app/Contents'
CASES = ['为什么？', '第二条呢？', '等一下，直接说重点。', '帮我想一句关于海边的开场白。', '我的偏好。', '今日优先级。', '确认执行。', '结束对话。']


def run():
    if not (APP/'Resources/payload/app/voice/synthetic').is_file():
        raise SystemExit('Build the QA flavor first.')
    with tempfile.TemporaryDirectory(prefix='symbio-voice-') as tmp:
        live = os.environ.get('SYMBIO_TEST_WEATHER') == '1'
        if live:
            (Path(tmp)/'live-weather').touch()
        cases = CASES + (['最近南京天气如何？', '可以。', '明天呢？', '那上海呢？'] if live else [])
        search = os.environ.get('SYMBIO_TEST_SEARCH') == '1'
        if search:
            (Path(tmp)/'live-search').touch()
            cases = cases + ['今天有什么人工智能新闻？']
        for text in cases:
            subprocess.run(['say','-v','Tingting','-o',text+'.aiff',text],cwd=tmp,check=True)
        result = subprocess.run([APP/'MacOS/Symbio'],cwd=tmp,timeout=145,text=True,
                                stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        log = result.stdout
        if os.environ.get('SYMBIO_TEST_SHOTS'):
            out = Path(os.environ['SYMBIO_TEST_SHOTS'])
            out.mkdir(exist_ok=True,parents=True)
            for image in Path(tmp).glob('*.png'):
                shutil.copyfile(image,out/image.name)
        if os.environ.get('SYMBIO_TEST_HELIX') == '1' and any(
                f'["firefly", "{step}"]' not in log for step in ('focus', 'dashboard', 'reading', 'knowledge', 'memory', 'brief', 'team', 'route', 'tools')):
            raise SystemExit(log or 'Firefly desktop check failed')
        if ('["audition", "Tingting", false]' not in log or '["sample", "done"]' not in log
                or '["sample", "error"]' in log or '["fallback",' in log
                or ('["catalog", "Serena' in log and ('["narrator", "Uncle_Fu"]' not in log
                    or any('["audition", "'+name+'", false]' not in log for name in ('Serena','Vivian','Uncle_Fu','Ryan'))))):
            raise SystemExit(log or 'Audition check failed')
        if (result.returncode or log.count('["heard",') != len(cases) or (live and log.count('["forecast",') != 3)
                or (search and ('["search",' not in log or '["article", "open-meteo.com"]' not in log))
                or log.count('["cut", true]') < 3
                or '["plan", "执行记录 · 11 步"]' not in log
                or '["preference", "个人偏好' not in log
                or '["evidence", "第2项' not in log or '["model", "' not in log
                or '["model", ""]' in log or '["end", false, false, "ring"]' not in log
                or any('["'+key+'",' in log for key in ('failed','timeout','playFailed','setup error'))):
            raise SystemExit(log or 'Native check failed')
        print(log)


if __name__ == '__main__':
    run()
