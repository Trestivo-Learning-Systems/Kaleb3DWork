"""Create offline WebMs from reviewed Drive MP4s, without network access."""
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
lessons = json.loads((root / 'src/tutorials/lessons.json').read_text())
catalog = json.loads((root / 'docs/tutorial-videos.json').read_text())['videos']
proof = {}
folder = root / 'public/assets'
folder.mkdir(exist_ok=True, parents=True)


def digest(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def run(*args):
    return subprocess.check_output(args, text=True)


def streams(path):
    return json.loads(run('ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path))


for number, lesson in enumerate(lessons, 1):
    key = lesson['id']
    name = f"Tutorial videos/{number:02} {lesson['title']}.mp4"
    source = root / 'release' / name
    if source.parent != root / 'release/Tutorial videos' or digest(source) != catalog[key]['sha256']:
        raise ValueError(f'Check the reviewed MP4 for {key}')
    if not key.isalnum() or lesson['file'] != f'lesson-{key}.webm':
        raise ValueError('Unexpected output filename')
    print(f'Encoding {name}', flush=True)
    dest = folder / lesson['file']
    with tempfile.TemporaryDirectory(dir=folder) as work:
        stage = Path(work) / dest.name
        run('ffmpeg', '-v', 'error', '-nostdin', '-xerror', '-i', source, '-map', '0:v:0',
            '-map', '0:a:0', '-map_chapters', '-1', '-map_metadata', '-1',
            '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-deadline', 'realtime', '-cpu-used', '5',
            '-row-mt', '1', '-threads', '6', '-b:v', '0', '-crf', '32', '-g', '60',
            '-c:a', 'libopus', '-b:a', '96k', '-ac', '2', stage)
        run('ffmpeg', '-v', 'error', '-nostdin', '-xerror', '-i', stage, '-f', 'null', '-')
        meta = streams(stage)
        video, audio = meta['streams']
        source_video = next(s for s in streams(source)['streams'] if s['codec_type'] == 'video')
        frames = int(run('ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets',
                         '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', stage))
        checks = dict(decoded=True, vp9=video['codec_name'] == 'vp9',
                      size=(video['width'], video['height']) == (1600, 900),
                      stereo=audio['codec_name'] == 'opus' and audio['channels'] == 2,
                      frames=frames == int(source_video['nb_frames']),
                      duration=abs(float(meta['format']['duration']) - lesson['seconds']) < .14)
        if not all(checks.values()):
            raise ValueError((key, checks))
        stage.replace(dest)
    proof[key] = dict(transfer=name, mp4=digest(source), webm=digest(dest), checks=checks,
                      duration=lesson['seconds'], steps=lesson['steps'], chapters=[dict(at=c['at'], title=c['title']) for c in lesson.get('chapters', [])])
    print(key, dest.stat().st_size, flush=True)
report = root / 'output/verification/tutorial-media.json'
report.parent.mkdir(exist_ok=True, parents=True)
report.write_text(json.dumps(proof, indent=2, ensure_ascii=False) + '\n')
