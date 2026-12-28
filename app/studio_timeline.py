"""Frame-accurate plans for content videos. All intervals are [start, end)."""
from bisect import bisect_right
from dataclasses import dataclass
from itertools import accumulate

from desk import check, ident
from studio_content import FPS, DEMO_FRAMES, MAX_FRAMES, integer


def at_rate(frame, rate):
    """Round absolute boundaries, never add independently rounded durations."""
    integer(frame, 0, MAX_FRAMES)
    integer(rate, 1, 384000)
    return (frame * rate + FPS // 2) // FPS


def stamp(frame):
    ms = at_rate(frame, 1000)
    return '%02d:%02d:%02d,%03d' % (ms//3600000, ms//60000 % 60, ms//1000 % 60, ms % 1000)


@dataclass(frozen=True)
class Clip:
    shot: str
    start: int          # frame in the resulting timeline
    original: int       # frame in the original film
    offset: int         # frame in the shot
    frames: int

    @property
    def end(self):
        return self.start + self.frames

    def samples(self, rate):
        return at_rate(self.start, rate), at_rate(self.end, rate)


@dataclass(frozen=True)
class Timeline:
    ids: tuple
    stops: tuple

    @classmethod
    def build(cls, shots):
        check(0 < len(shots) <= 2000, '请先保存有效分镜。')
        ids = tuple(ident(x['id']) for x in shots)
        check(len(set(ids)) == len(ids), '镜头编号重复。')
        stops = tuple(accumulate(integer(x['frames'], 1, MAX_FRAMES) for x in shots))
        integer(stops[-1], 1, MAX_FRAMES)
        return cls(ids, stops)

    @property
    def frames(self):
        return self.stops[-1]

    def locate(self, frame):
        i = bisect_right(self.stops, integer(frame, 0, self.frames-1))
        return self.ids[i], frame - (self.stops[i-1] if i else 0)

    def relocate(self, shot, offset):
        """Keep the original shot-local anchor. Never slide a deleted note onto a neighbor."""
        integer(offset, 0, MAX_FRAMES)
        if shot not in self.ids:
            return None
        i = self.ids.index(shot)
        target = (self.stops[i-1] if i else 0) + offset
        return target if target < self.stops[i] else None

    def segment(self, start, end, output=0):
        integer(start, 0, self.frames-1)
        integer(end, start+1, self.frames)
        integer(output, 0, MAX_FRAMES-(end-start))
        i = bisect_right(self.stops, start)
        clips = []
        while start < end:
            frames = min(end, self.stops[i])-start
            offset = start - (self.stops[i-1] if i else 0)
            clips.append(Clip(self.ids[i], output, start, offset, frames))
            start += frames
            output += frames
            i += 1
        return clips

    def demo(self, ranges=None):
        """Allow a deliberate cut order but reject repeated material and padding."""
        length = min(self.frames, DEMO_FRAMES)
        if ranges is None:
            ranges = [(0, length)]
        check(isinstance(ranges, (list, tuple)) and 0 < len(ranges) <= 120, '选段数量无效。')
        seen, result, total = [], [], 0
        for span in ranges:
            check(isinstance(span, (list, tuple)) and len(span) == 2, '请选择起止帧。')
            start, end = span
            clips = self.segment(start, end, total)
            check(all(end <= a or b <= start for a, b in seen), '样片选段不能重叠。')
            seen.append((start, end))
            result.extend(clips)
            total += end - start
            check(total <= length, '样片超出时长。')
        check(total == length, '请选满 120 秒，短片请使用全部内容。')
        return result

    def chunks(self, size):
        integer(size, 1, MAX_FRAMES)
        for start in range(0, self.frames, size):
            yield self.segment(start, min(start + size, self.frames), start)


def remap_cues(clips, cues):
    """Project already timed, non-overlapping original cues onto a cut, even in a new order."""
    ends = []
    lower = 0
    for cue in cues:
        start = integer(cue['start'], lower, MAX_FRAMES-1)
        lower = integer(cue['end'], start+1, MAX_FRAMES)
        ends.append(lower)
    for clip in clips:
        index = bisect_right(ends, clip.original)
        stop = clip.original + clip.frames
        delta = clip.start - clip.original
        while index < len(cues) and cues[index]['start'] < stop:
            cue = cues[index]
            yield dict(cue, start=max(cue['start'], clip.original)+delta,
                       end=min(cue['end'], stop)+delta)
            index += 1
