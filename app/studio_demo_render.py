"""Encode an authored sequence for an approved selection. No browser paths or shell."""
import json
from pathlib import Path
import subprocess
import tempfile
import wave

from desk import check
import studio_render as media
from studio_content import FPS, DEMO_FRAMES, integer


def verify(movie, frames):
    """Probe presentation times and decode both streams before accepting a receipt."""
    integer(frames, 1, DEMO_FRAMES)
    return verify_av(movie, frames)


def verify_av(movie, frames):
    """Shared decoder for the trusted long-form assembler and the bounded demo."""
    from studio_content import MAX_FRAMES
    integer(frames, 1, MAX_FRAMES)
    check(movie.is_file() and not movie.is_symlink(), '视频文件不存在。')
    data = json.loads(media.run([media.tools()['ffprobe'], '-v', 'error', '-protocol_whitelist', 'file',
                                 '-format_whitelist', 'mov', '-show_entries',
                                 'stream=codec_name,codec_type,width,height,avg_frame_rate,nb_frames,duration,'
                                 'start_time,pix_fmt,sample_rate,channels:format=duration', '-of', 'json', movie]))
    streams = data['streams']
    check(len(streams) == 2 and [s['codec_name'] for s in streams] == ['h264', 'aac'], '样片需要一条视频和一条音轨。')
    video, sound = streams
    check((video['width'], video['height']) in ((1920, 1080), (1280, 720))
          and video['pix_fmt'] == 'yuv420p' and video['avg_frame_rate'] == '30/1'
          and int(video['nb_frames']) == frames and sound['sample_rate'] == '48000'
          and sound['channels'] == 2, '样片画幅、帧数或音轨不匹配。')
    check(all(abs(float(s['duration'])-frames/FPS) < .022 and abs(float(s.get('start_time', 0))) < .001
              for s in streams+[data['format']]), '音画时间与选段不匹配。')
    sound_pcm = media.ff(*media.media_input(movie), '-map', '0:v:0', '-f', 'null', '-',
                         '-map', '0:a:0', '-ar', 8000, '-ac', 1, '-f', 's16le', 'pipe:1')
    check(abs(len(sound_pcm)/16000-frames/FPS) < .04 and any(sound_pcm), '样片音轨不完整或静音。')
    return dict(frames=frames, fps=FPS, width=video['width'], height=video['height'],
                bytes=movie.stat().st_size, sha256=media.digest(movie))


def encode(directory, frames, pictures, size=(1920, 1080), progress=lambda i: None):
    """Consume exactly one RGB24 frame per tick. Only promote a verified result."""
    integer(frames, 1, DEMO_FRAMES)
    check(size in ((1920, 1080), (1280, 720)), '请选择横版 720p 或 1080p。')
    width, height = size
    mix = directory/'mix.wav'
    with wave.open(str(mix), 'rb') as src:
        check((src.getframerate(), src.getsampwidth(), src.getnchannels(), src.getnframes())
              == (48000, 2, 2, frames*1600), '请检查混音长度和格式。')
    dest = directory/'demo.mp4'
    check(not dest.exists() and not dest.is_symlink(), '请在新的版本目录制作样片。')
    with tempfile.TemporaryDirectory(dir=directory, prefix='encode-') as work:
        movie = Path(work)/'preview.mp4'
        cmd = [media.tools()['ffmpeg'], '-v', 'error', '-nostdin', '-xerror', '-f', 'rawvideo',
               '-pix_fmt', 'rgb24', '-s', '%dx%d' % size, '-framerate', str(FPS), '-i', 'pipe:0',
               *media.media_input(mix), '-map', '0:v', '-map', '1:a', '-vf', 'scale=out_color_matrix=bt709',
               '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', '60',
               '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
               '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', movie]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, env={'PATH':'/usr/bin:/bin','LANG':'en_US.UTF-8'})
        try:
            count = 0
            for rgb in pictures:
                check(len(rgb) == width*height*3 and count < frames, '画面数量或尺寸与计划不符。')
                proc.stdin.write(rgb)
                count += 1
                if count % FPS == 0:
                    progress(count)
            check(count == frames, '缺少部分画面。')
            proc.stdin.close()
            check(proc.wait(timeout=90) == 0, '样片编码失败。')
        except (BrokenPipeError, subprocess.TimeoutExpired):
            raise ValueError('样片编码器意外停止或超时。') from None
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            if not proc.stdin.closed:
                proc.stdin.close()
        result = verify(movie, frames)
        movie.rename(dest)
    return result
