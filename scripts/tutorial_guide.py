"""Keep public transcripts, Drive links and the reviewed MP4 copies together."""
import argparse
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
GUIDE = ROOT / 'docs/Tutorials.md'
MARKER = '<!-- Generated from src/tutorials/lessons.json -->'


def read(name):
    return json.loads((ROOT / name).read_text(encoding='utf-8'))


def timestamp(seconds):
    minutes, seconds = divmod(int(seconds), 60)
    return f'{minutes}:{seconds:02}'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_guide(*, write=False, release=False):
    lessons = read('src/tutorials/lessons.json')
    catalog = read('docs/tutorial-videos.json')
    videos = catalog['videos']
    guide = GUIDE.read_text(encoding='utf-8')
    header, marker, _ = guide.partition(MARKER)
    readme = (ROOT / 'README.md').read_text(encoding='utf-8')
    require(marker and guide.count(MARKER) == 1, 'Missing or duplicate transcript marker')
    require([item['id'] for item in lessons] == list(videos), 'Update the Drive lesson index')
    folder = catalog['folder']
    require(folder in header and folder in readme, 'Check the tutorial folder links')
    require(re.fullmatch(r'https://drive\.google\.com/drive/folders/[\w-]+', folder), 'Invalid folder URL')
    media = read('output/verification/tutorial-media.json') if release else None
    seen = set()
    lines = [header + marker, '', '## Written lessons', '',
             'Times show where to start in each video. Pick a title to watch on Drive.', '']
    for i, lesson in enumerate(lessons, 1):
        key, title = lesson['id'], lesson['title']
        video = videos[key]
        url = video['url']
        match = re.fullmatch(r'https://drive\.google\.com/file/d/([\w-]+)/view(?:\?usp=drivesdk)?', url)
        require(match and match[1] not in seen, f'{key}: invalid or repeated Drive file')
        seen.add(match[1])
        require(f'[{title}]({url})' in readme, f'{key}: check the README link')
        require(re.fullmatch(r'[0-9a-f]{64}', video['sha256']), f'{key}: expected a SHA-256')
        if media is not None:
            proof = media[key]
            name = f'Tutorial videos/{i:02} {title}.mp4'
            require(Path(name).parent == Path('Tutorial videos') and name == proof['transfer'],
                    f'{key}: unexpected transfer filename')
            path = ROOT / 'release' / name
            require(path.is_file() and not path.is_symlink(), f'{key}: missing regular MP4')
            with path.open('rb') as f:
                digest = hashlib.file_digest(f, 'sha256').hexdigest()
            require(proof['checks'] and all(proof['checks'].values()) and proof['mp4'] == digest,
                    f'{key}: verify the media review before publishing')
            require(digest == video['sha256'], f'{key}: update the Drive copy and checksum in docs/tutorial-videos.json')
        lines.extend([f'### {title}', '', f'[Watch lesson {i} on Drive]({url}) · {timestamp(lesson["seconds"])}', ''])
        chapters = {c['at']: c['title'] for c in lesson.get('chapters', [])}
        for step in lesson['steps']:
            at = step['at']
            if at in chapters:
                lines.extend([f'#### {chapters.pop(at)}', ''])
            lines.append(f'- **{timestamp(at)}** {step["text"]}')
        require(not chapters, f'{key}: chapter without a matching step')
        lines.append('')
    expected = '\n'.join(lines)
    if write:
        GUIDE.write_text(expected, encoding='utf-8')
    else:
        require(guide == expected, 'Refresh transcripts with python3 scripts/tutorial_guide.py --write')
    print(f'Checked {len(lessons)} lesson links and {sum(len(s["steps"]) for s in lessons)} steps.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='Rebuild the transcript section')
    parser.add_argument('--release', action='store_true', help='Compare with locally reviewed release media')
    check_guide(**vars(parser.parse_args()))
