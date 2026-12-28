"""Prepare platform copy and verify the two independently composed cover sizes."""
from desk import check
import studio_content as content
import studio_render as media

SIZES = {'standard': (1600, 1200), 'wide': (1920, 1080)}


def chapter_text(chapters):
    lines = []
    for chapter in chapters:
        minute, second = divmod(chapter['start']//content.FPS, 60)
        lines.append('%02d:%02d  %s' % (minute, second, chapter['title']))
    return '\n'.join(lines)


def edition(chapters, titles, introductions, artwork, folder):
    """Return portable data only. Chosen title and artwork use the same numbering."""
    check(10 <= len(titles) <= 20 and len(artwork) == 3, '请检查标题与封面方案的数量。')
    titles = [content.text(t, 180) for t in titles]
    check(len(set(titles)) == len(titles), '标题重复。')
    platforms = []
    check(set(introductions) == set(content.PLATFORMS), '请分别填写两平台简介。')
    for name in content.PLATFORMS:
        info = introductions[name]
        index = content.integer(info['index'], 1, len(titles))
        number = content.integer(info['cover'], 1, len(artwork))
        intro = content.text(info['description'], 10000)
        check(intro.count('{chapters}') == 1, '简介需要预留一份章节表。')
        platforms.append(dict(name=name, title=titles[index-1], cover=number,
                              description=intro.replace('{chapters}', chapter_text(chapters)),
                              comment=content.text(info['comment'], 1200)))
    return dict(titles=titles, platforms=platforms, covers=verify_covers(artwork,folder))


def verify_covers(artwork,folder):
    check(len(artwork)==3,'请准备三组封面。')
    covers = []
    for i, caption in enumerate(artwork, 1):
        row = dict(caption=content.text(caption, 120))
        for aspect, size in SIZES.items():
            name = str(i)+aspect+'.jpg'
            path = folder/name
            check(path.is_file() and not path.is_symlink(), '缺少对应画幅的封面。')
            with path.open('rb') as image:
                check(image.read(3) == b'\xff\xd8\xff', '请使用 JPEG 封面。')
            stream = media.probe(path)['streams'][0]
            check((stream['width'], stream['height']) == size, '请检查封面尺寸。')
            media.ff(*media.media_input(path), '-frames:v', '1', '-f', 'null', '-')
            row[aspect] = dict(name=name, sha256=media.digest(path), width=size[0], height=size[1])
        covers.append(row)
    check(len({r[k]['sha256'] for r in covers for k in SIZES}) == 6, '封面文件重复。')
    return covers
