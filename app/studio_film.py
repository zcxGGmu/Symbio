"""Trusted chapter assembly for content videos. Browser requests never supply paths."""
from pathlib import Path
import shutil
import tempfile
import wave

from desk import check
import studio_content as content
import studio_demo_render as encoder
import studio_render as media
from studio_timeline import Timeline, stamp


def plan(project, timeline):
    refs = project['refs']
    approved = project['approvals'].get('demo')
    check(approved and approved['inputs'] == refs and 'film' not in refs,
          '请先确认与本次制作一致的样片。')
    check(timeline['project'] == project['projectId'] and timeline['refs'] == refs,
          content.CONFLICT)
    shots = project['documents']['script']['shots']
    sequence = Timeline.build(shots)
    check(timeline['fps'] == content.FPS and timeline['frames'] == sequence.frames and
          len(timeline['shots']) == len(shots), '全片时长或镜头数量与脚本不符。')
    chapters = []
    start = 0
    cues = iter(timeline['captions'])
    cue = next(cues, None)
    for shot, row, stop in zip(shots, timeline['shots'], sequence.stops):
        check((row['id'], row['start'], row['end'], row['line'], row['visual']) ==
              (shot['id'], start, stop, shot['line'], shot['visual']), '全片镜头与确认稿不一致。')
        if not chapters or chapters[-1]['title'] != shot['chapter']:
            chapters.append(dict(title=shot['chapter'], start=start))
        lines = []
        last = start
        while cue is not None and cue['start'] < stop:
            at = content.integer(cue['start'], last, stop-1)
            last = content.integer(cue['end'], at+1, stop)
            check(cue['text'].strip(), '空字幕。')
            lines.append(cue['text'])
            cue = next(cues, None)
        check(''.join(lines) == shot['line'], '请核对本镜的全片字幕。')
        start = stop
    check(cue is None, '字幕超出全片时间轴。')
    return chapters


def srt(timeline):
    return ''.join('%d\n%s --> %s\n%s\n\n' % (i, stamp(c['start']), stamp(c['end']), c['text'])
                   for i, c in enumerate(timeline['captions'], 1))


def assemble(folder, project, timeline, parts, mix):
    """Join encoded chapters without transcoding pictures. Encode one continuous PCM master."""
    chapters = plan(project, timeline)
    return join(folder, timeline, parts, mix, chapters)


def concat_time(frame):
    return (frame*1000000+content.FPS//2)//content.FPS


def join(folder, timeline, parts, mix, chapters):
    frames = timeline['frames']
    check(parts and len(parts) <= 2240 and sum(r['frames'] for _, r in parts) == frames,
          '章节总帧数与确认稿不符。')
    movie = folder/'film.mp4'
    check(not movie.exists() and not movie.is_symlink(), '请使用新的成片版本目录。')
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        scratch = Path(tmp)
        master = scratch/'mix.wav'
        check(mix.is_file() and not mix.is_symlink(), '缺少全片混音。')
        shutil.copyfile(mix, master)
        with wave.open(str(master), 'rb') as audio:
            check(audio.getparams()[:4] == (2, 2, 48000, frames*1600) and
                  master.stat().st_size >= frames*6400, '混音长度或格式不匹配。')
        manifest = []
        elapsed = 0
        for i, (path, report) in enumerate(parts):
            check(path.is_file() and not path.is_symlink(), '请核对章节文件。')
            part = scratch/('%05d.mp4' % i)
            shutil.copyfile(path, part)
            check(media.digest(part) == report['sha256'], '章节已改变，请重新核验。')
            info = media.probe(part)
            video = next((s for s in info['streams'] if s['codec_type'] == 'video'), {})
            check(video.get('codec_name') == 'h264' and int(video['nb_frames']) == report['frames']
                  and (video['width'], video['height']) == (parts[0][1]['width'], parts[0][1]['height']),
                  '章节画面参数不匹配。')
            # The concat demuxer truncates to microseconds. Derive each duration
            # from absolute frame edges, so rounding cannot accumulate over shots.
            end = elapsed + report['frames']
            micros = concat_time(end) - concat_time(elapsed)
            manifest.extend(['file '+part.name, 'duration %d.%06d' % divmod(micros,1000000)])
            elapsed = end
        listing = scratch/'chapters.txt'
        listing.write_text('\n'.join(manifest)+'\n', encoding='ascii')
        temp = scratch/'output.mp4'
        # Keep zero-based picture PTS. AAC priming in the chapter files starts before zero.
        media.ff('-copyts', '-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', listing,
                 *media.media_input(master), '-map', '0:v:0', '-map', '1:a:0', '-map_metadata', '-1',
                 '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', temp)
        result = encoder.verify_av(temp, frames)
        result.update(chapters=chapters, shots=len(timeline['shots']), cues=len(timeline['captions']),
                      parts=[r['sha256'] for _, r in parts], mix=media.digest(master))
        temp.rename(movie)
        return result
