"""Build a self-contained, hash-checked before/after real-photo report."""
from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
import hashlib
import html
import json
from pathlib import Path
import re
import sys
from typing import Any


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def read_json(path: Path) -> dict:
    value = json.loads(path.read_text())
    require(isinstance(value, dict), f'{path.name} is not a JSON object.')
    return value


def latest_verification(run: Path) -> tuple[Path, dict]:
    files = list(run.glob('verification-*/verification.json'))
    direct = run / 'verification.json'
    if direct.is_file():
        files.append(direct)
    require(files, f'No assess-real verification.json under {run.name}.')
    path = max(files, key=lambda p: p.stat().st_mtime_ns)
    return path, read_json(path)


def image_data(path: Path) -> str:
    suffix = path.suffix.lower()
    mime = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}.get(suffix)
    require(mime is not None, f'Unsupported inline image type: {path.suffix}')
    raw = base64.b64encode(path.read_bytes()).decode('ascii')
    return f'data:{mime};base64,{raw}'


def checked_run(run: Path, set_a: Path) -> dict:
    run = run.resolve()
    receipt_path = run / 'result.json'
    design_path = run / 'design.json'
    mesh_path = run / 'model.stl'
    project_path = run / 'model.3mf'
    sheet_path = run / 'views.jpg'
    for path in (receipt_path, design_path, mesh_path, project_path, sheet_path):
        require(path.is_file(), f'Missing {path.name} in {run.parent.name}/{run.name}.')
    receipt = read_json(receipt_path)
    expected = receipt.get('hashes', {})
    actual = {'design': digest(design_path), 'stl': digest(mesh_path),
              'project': digest(project_path), 'sheet': digest(sheet_path)}
    for key, value in actual.items():
        require(expected.get(key) == value, f'{run.parent.name}/{run.name} {key} hash mismatch.')
    verify_path, verification = latest_verification(run)
    require(verification.get('run_receipt_sha256') == digest(receipt_path),
            f'{run.parent.name}/{run.name} verification receipt hash mismatch.')
    for key, value in actual.items():
        require(verification.get('artifact_sha256', {}).get(key) == value,
                f'{run.parent.name}/{run.name} verification {key} hash mismatch.')
    packet_meta = verification.get('packet') or {}
    packet_path = Path(packet_meta['path']).resolve() if packet_meta.get('path') else None
    packet_candidates = [set_a / f'{run.parent.name}.json']
    if packet_path:
        packet_candidates.insert(0, packet_path)
    packet = None
    for candidate in packet_candidates:
        if candidate.is_file():
            packet = read_json(candidate)
            require(packet_meta.get('sha256') == digest(candidate),
                    f'{run.parent.name}/{run.name} benchmark packet hash mismatch.')
            break
    require(packet is not None, f'No verified SetA packet for {run.parent.name}.')
    require(packet.get('id') == run.parent.name, f'Packet subject does not match {run.parent.name}.')
    view_scores = verification.get('view_scores')
    require(isinstance(view_scores, dict) and len(view_scores) >= 2,
            f'{run.parent.name}/{run.name} has no photo view scores.')
    views = []
    for key, source in packet.get('images', {}).items():
        score = view_scores.get(key)
        if not score:
            continue
        photo = Path(source['file']).resolve()
        require(photo.is_file() and digest(photo) == source['sha256'],
                f'{run.parent.name}/{key} source photo hash mismatch.')
        require(score.get('source_sha256') == source['sha256'],
                f'{run.parent.name}/{key} verification source hash mismatch.')
        overlay = verify_path.parent / score['overlay']
        require(overlay.is_file() and digest(overlay) == score['overlay_sha256'],
                f'{run.parent.name}/{run.name}/{key} overlay hash mismatch.')
        views.append({'key': key, 'label': {'rearAngle':'Rear diagonal','diagonal':'Front diagonal','side':'Right'}.get(key,key.title()),
                      'group': score.get('group', 'unknown'), 'angle': score.get('azimuth_degrees', source.get('angle')),
                      'iou': float(score['silhouette_iou']), 'photo': image_data(photo),
                      'overlay': image_data(overlay)})
    require(len(views) >= 2, f'{run.parent.name}/{run.name} has too few matching photo views.')
    require(len(views) == 6 and len(packet['images']) == 6,
            f'{run.parent.name}/{run.name} must include all six packet views.')
    design = read_json(design_path)
    sculpt = design.get('sculpt') if isinstance(design.get('sculpt'), dict) else {}
    forms = sculpt.get('forms', design.get('forms', []))
    mesh_stats = verification.get('geometry', {})
    measure = receipt.get('measure', {})
    balance = measure.get('balance') or mesh_stats.get('balance')
    if balance is None:
        balance_text = 'No flat contact' if measure.get('footprint')==0 else 'Not measured'
    elif isinstance(balance, dict) and balance.get('margin') is not None:
        balance_text = f"{float(balance['margin']):.1f} mm margin"
    else:
        balance_text = 'Recorded'
    return {
        'run_name': run.name,
        'design': design,
        'form_count': len(forms) if isinstance(forms, list) else None,
        'balance': balance_text,
        'dimensions': mesh_stats.get('bounds_mm'),
        'positive_bodies': mesh_stats.get('positive_bodies'),
        'views': views,
        'summary': None,
        'slice': verification.get('slice'),
        'verified_files': len(actual) + 2,
        'verification_time': verification.get('created_utc'),
    }


def short_number(value: Any) -> str:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return f'{value:.3g}'
    if isinstance(value, list):
        return ' × '.join(short_number(v) for v in value)
    if isinstance(value, dict):
        return ', '.join(f'{k} {short_number(v)}' for k, v in value.items())
    text = str(value)
    text = re.sub(r'(?<!\w)/(?:Users|home|private|tmp)/[^\s<>]+', '[local path omitted]', text)
    text = re.sub(r'\b[A-Z]:\\[^\s<>]+', '[local path omitted]', text)
    return text


def score_table(before: dict, after: dict) -> str:
    b = {x['key']: x for x in before['views']}
    a = {x['key']: x for x in after['views']}
    names = list(dict.fromkeys([x['key'] for x in before['views']] + [x['key'] for x in after['views']]))
    rows = []
    for key in names:
        x, y = b.get(key), a.get(key)
        if not x or not y:
            continue
        delta = (y['iou'] - x['iou']) * 100
        rows.append(f'<tr><th>{html.escape(x["label"])}</th><td>{html.escape(str(x["group"]).replace("_", " "))}</td>'
                    f'<td>{float(x["angle"]):.0f}°</td><td>{x["iou"]:.1%}</td><td>{y["iou"]:.1%}</td>'
                    f'<td class="{"up" if delta >= 0 else "down"}">{delta:+.1f} pp</td></tr>')
    return '<table><thead><tr><th>View</th><th>Set</th><th>Angle</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>' + ''.join(rows) + '</tbody></table>'


def view_cards(before: dict, after: dict) -> str:
    b = {x['key']: x for x in before['views']}
    a = {x['key']: x for x in after['views']}
    cards = []
    for key in dict.fromkeys([x['key'] for x in before['views']] + [x['key'] for x in after['views']]):
        if key not in b or key not in a:
            continue
        x, y = b[key], a[key]
        cards.append(
            '<article class="view-card"><header><b>' + html.escape(x['label']) + '</b><span>' +
            html.escape(str(x['group']).replace('_', ' ')) + f' · {float(x["angle"]):.0f}°</span></header>' +
            '<details><summary>Zoom source photo</summary><img class="zoomable" alt="ABO source photo, ' +
            html.escape(x['label']) + '" src="' + x['photo'] + '"></details>' +
            '<div class="overlays"><figure><img class="zoomable" src="' + x['overlay'] + '" alt="Before overlay, ' +
            html.escape(x['label']) + '"><figcaption>Before · ' + f'{x["iou"]:.1%}' + '</figcaption></figure>' +
            '<figure><img class="zoomable" src="' + y['overlay'] + '" alt="After overlay, ' +
            html.escape(y['label']) + '"><figcaption>After · ' + f'{y["iou"]:.1%}' + '</figcaption></figure></div></article>')
    return ''.join(cards)


def design_summary(data: dict) -> str:
    design = data['design']
    name = html.escape(str(design.get('name', 'Untitled model')))
    kind = html.escape(str(design.get('kind', design.get('recipe', 'model'))))
    forms = 'Not recorded' if data['form_count'] is None else str(data['form_count'])
    dim = data.get('dimensions')
    dims = 'Not recorded'
    if isinstance(dim, list) and len(dim) == 2:
        try:
            dims = ' × '.join(f'{max(0, float(dim[1][i]) - float(dim[0][i])):.1f}' for i in range(3)) + ' mm'
        except (TypeError, ValueError, IndexError):
            pass
    return f'<div class="facts"><div><small>Design</small><b>{name}</b><span>{kind}</span></div>' + \
           f'<div><small>Recipe forms</small><b>{forms}</b><span>Input form count</span></div>' + \
           f'<div><small>Mesh size</small><b>{html.escape(dims)}</b><span>{data.get("positive_bodies", "?")} positive body</span></div>' + \
           f'<div><small>Balance</small><b>{html.escape(data["balance"])}</b><span>Where recorded</span></div></div>'


def summary_block(path: Path) -> str:
    if not path.is_file():
        return '<p class="muted">No iteration summary was supplied.</p>'
    data = read_json(path)
    notes = data.get('notes', []) or []
    html_notes = []
    for note in notes:
        title = html.escape(short_number(note.get('title', 'Note')))
        detail = html.escape(short_number(note.get('detail', '')))
        accepted = 'Kept' if note.get('accepted') else 'Not kept'
        scores = note.get('scores')
        score_text = f'<small>Estimated overlaps · {html.escape(short_number(scores))}</small>' if scores is not None else ''
        html_notes.append(f'<li><b>{title}</b> <span>{accepted}</span><p>{detail}</p>{score_text}</li>')
    calls = html.escape(str(data.get('calls', 'Not recorded')))
    start = html.escape(short_number(data.get('start', 'Not recorded')))
    end = html.escape(short_number(data.get('end', 'Not recorded')))
    cameras = data.get('cameras', [])
    camera_text = html.escape(short_number(cameras)) if cameras else 'Not recorded'
    return f'<details class="notes"><summary>Review iterations · {calls} calls</summary>' + \
           f'<p>The app estimated these views independently. The table uses a fixed reference camera.<br>Start {start} · End {end}<br>Camera estimates {camera_text}</p><ul>{"".join(html_notes)}</ul></details>'


def slice_summary(data: dict) -> str:
    result = data.get('slice')
    if not result:
        return '<span class="status neutral">Native slice not recorded</span>'
    if result.get('status') != 'passed':
        return '<span class="status bad">Native slice did not pass</span>'
    colors = ', '.join(html.escape(str(x)) for x in result.get('filaments', {}).values()) or 'No colors recorded'
    eta = result.get('estimated_time') or []
    eta_text = html.escape(str(eta[0])) if eta else 'Not reported'
    return f'<span class="status good">Native Flash Studio slice passed</span><p>Filaments {colors}<br>Estimated time {eta_text}</p>'


def subject_section(name: str, before: dict, after: dict, summary_path: Path) -> str:
    mean_before = sum(v['iou'] for v in before['views']) / len(before['views'])
    mean_after = sum(v['iou'] for v in after['views']) / len(after['views'])
    display={'lamp':'Reading lamp','chair':'Armchair','swivel':'Swivel chair'}[name]
    held=lambda d: sum(x['iou'] for x in d['views'] if x['group']=='held_out')/4
    return (
        f'<section id="{html.escape(name)}"><div class="section-head"><div><p class="eyebrow">REAL PHOTO TEST</p>'
        f'<h2>{html.escape(display)}</h2></div><div class="big-score"><b>{mean_before:.1%} → {mean_after:.1%}</b><small>all six angles</small></div></div>'
        '<div class="columns"><div class="run"><h3>Before</h3>' + design_summary(before)
        + '<img class="sheet zoomable" src="' + before['sheet'] + '" alt="Before six-view WebGL mesh sheet">'
        + '</div><div class="run"><h3>After</h3>' + design_summary(after)
        + '<img class="sheet zoomable" src="' + after['sheet'] + '" alt="After six-view WebGL mesh sheet">'
        + f'</div></div><p><b>Four unseen angles · {held(before):.1%} → {held(after):.1%}</b> &nbsp; The model saw only the front and right photos. Look for any angle that got worse.</p>' + score_table(before, after)
        + '<h3>Spin views and overlays</h3><div class="view-grid">' + view_cards(before, after) + '</div>'
        + '<div class="report-bottom"><div><h3>Build iteration notes</h3>' + summary_block(summary_path)
        + '</div><div><h3>Native slicing</h3><p><b>Before</b> ' + slice_summary(before) + '</p><p><b>After</b> '
        + slice_summary(after) + '</p></div></div></section>'
    )


def load_subject(root: Path, name: str) -> tuple[dict, dict]:
    out = []
    for variant in ('original', 'final'):
        run = root / name / variant
        data = checked_run(run, root.parent / 'Benchmarks' / 'SetA')
        data['sheet'] = image_data(run / 'views.jpg')
        out.append(data)
    return out[0], out[1]


def build(root: Path, output: Path) -> Path:
    root, output = root.resolve(), output.resolve()
    require(root.is_dir(), 'Input root does not exist.')
    subjects = []
    for name in ('chair', 'lamp', 'swivel'):
        before, after = load_subject(root, name)
        subjects.append(subject_section(name, before, after, root / name / 'summary.json'))
    created = datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    page = '''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Real photo model gallery</title><style>
:root{color-scheme:light;--ink:#173349;--muted:#5f7281;--line:#d8e2e8;--teal:#087d75;--blue:#315fb3;--paper:#f4f8fa}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:1220px;margin:auto;padding:28px 24px 70px}header.hero{padding:34px;border-radius:22px;background:linear-gradient(135deg,#153a52,#1a756c);color:#fff}h1{font-size:clamp(2rem,4vw,3.5rem);line-height:1.05;margin:5px 0 14px}h2{font-size:2rem;margin:0}h3{font-size:1.1rem;margin:25px 0 12px}.eyebrow{letter-spacing:.12em;text-transform:uppercase;font-weight:750;font-size:.72rem;opacity:.78;margin:0}header.hero p{max-width:800px;margin:0;color:#e7f3f6}.limit{padding:13px 16px;background:#fff4d8;border:1px solid #f0d99a;border-radius:13px;margin:18px 0;color:#5b4515}.nav{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 28px}.nav a{background:#fff;border:1px solid var(--line);border-radius:999px;padding:8px 14px;color:var(--ink);text-decoration:none}section{background:white;border:1px solid var(--line);border-radius:20px;padding:24px;margin:24px 0;box-shadow:0 8px 24px #21445b0a}.section-head{display:flex;align-items:center;justify-content:space-between;gap:14px}.section-head .eyebrow{color:var(--teal);opacity:1}.big-score{text-align:right}.big-score b{display:block;font-size:1.45rem}.big-score small,.facts small,.facts span{display:block;color:var(--muted)}.columns{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}.run{border:1px solid var(--line);border-radius:14px;padding:15px;min-width:0}.run h3{margin:0 0 12px}.facts{display:grid;grid-template-columns:repeat(2,1fr);gap:9px}.facts>div{background:#f5f9fa;border-radius:10px;padding:10px}.facts small{font-size:.7rem;text-transform:uppercase;letter-spacing:.04em}.facts b{display:block;margin:2px 0}.facts span{font-size:.75rem}.sheet{width:100%;height:auto;margin-top:12px;border:1px solid var(--line);border-radius:10px;background:white}.zoomable{cursor:zoom-in;max-width:100%;transition:transform .16s ease;transform-origin:center}.zoomable.zoomed{position:fixed;inset:0;z-index:4;width:100vw;height:100vh;max-width:100vw;object-fit:contain;background:#122739ed;cursor:zoom-out;box-sizing:border-box;padding:3vh 3vw;transform:none!important;margin:0!important;width:100vw!important;height:100vh!important}.run .sheet.zoomed{transform:scale(1.12)}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{text-align:left;padding:10px;border-bottom:1px solid var(--line)}thead{background:#eef5f6}.up{color:#087d75;font-weight:700}.down{color:#a94839;font-weight:700}.view-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.view-card{border:1px solid var(--line);border-radius:14px;padding:12px;overflow:visible}.view-card header{display:flex;justify-content:space-between;gap:10px;margin-bottom:10px}.view-card header span{color:var(--muted);font-size:.85rem}.view-card details{margin-bottom:10px}.view-card details img{display:block;width:100%;margin-top:8px;border-radius:8px}.overlays{display:grid;grid-template-columns:1fr 1fr;gap:10px}.overlays figure{margin:0}.overlays img{width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:8px}.overlays figcaption{font-size:.83rem;margin-top:5px;color:var(--muted)}.report-bottom{display:grid;grid-template-columns:1fr 1fr;gap:18px}.notes{padding:10px 12px;background:#f4f8fa;border-radius:10px}.notes summary{cursor:pointer;font-weight:700}.notes li{margin:12px 0}.notes li span{font-size:.78rem;color:var(--teal);margin-left:8px}.notes li p{margin:4px 0}.status{font-weight:700}.good{color:var(--teal)}.neutral{color:var(--muted)}.bad{color:#a94839}.muted,footer{color:var(--muted)}footer{padding:20px 2px;font-size:.88rem}.legend{display:flex;gap:15px;flex-wrap:wrap;color:var(--muted);font-size:.86rem}.swatch{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px}.ref{background:#dc5087}.pred{background:#4b74e2}.same{background:#1ea591}@media(max-width:760px){table{display:block;overflow-x:auto;white-space:nowrap}th,td{padding:6px;font-size:12px}main{padding:14px}.columns,.report-bottom,.view-grid{grid-template-columns:1fr}.section-head{align-items:flex-start;flex-direction:column}.big-score{text-align:left}.facts{grid-template-columns:repeat(2,1fr)}section{padding:16px}.zoomable.zoomed{transform:scale(1.15)}}@media print{body{background:#fff}main{max-width:none;padding:0}section{box-shadow:none;break-before:page}.zoomable.zoomed{transform:none}}
</style></head><body><main><header class="hero"><p class="eyebrow">Offline family review</p><h1>Real-photo model gallery</h1><p>Before-and-after shape checks for a chair, desk lamp and swivel chair. Each view compares a real turntable photo with a perspective projection of the full mesh. Pictures and overlays are embedded in this file.</p></header>
<div class="limit"><b>How to read this report.</b> Overlap scores are diagnostic shape comparisons. Each photo silhouette and mesh silhouette is independently centered and fitted, so these scores do not prove camera calibration, hidden-surface accuracy, physical strength or a successful print. Look over the complete mesh in Flash Studio and test any print with an adult.</div>
<p class="legend"><span><i class="swatch ref"></i>Photo only</span><span><i class="swatch pred"></i>Mesh only</span><span><i class="swatch same"></i>Overlap</span></p><nav class="nav"><a href="#chair">Chair</a><a href="#lamp">Lamp</a><a href="#swivel">Swivel chair</a></nav>
__SUBJECTS__
<footer><h3>Image and data credit</h3><p>Product photographs are from Amazon Berkeley Objects (ABO), credited to Amazon.com. The team included Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu Arora and Jasmine Collins (Amazon.com), and Jitendra Malik (UC Berkeley). The ABO dataset is licensed under Creative Commons Attribution 4.0 International (CC BY 4.0). See the enclosed license and registry.opendata.aws/amazon-berkeley-objects/. This report includes resized display copies, foreground masks and generated comparison overlays. No endorsement is implied.</p><p>Form counts describe the input sculpt recipe. Native slice status records whether the associated verification included a successful Flash Studio slice. Balance estimates are shown only when recorded by the supplied evidence.</p><p>Generated __CREATED__. All report media is embedded. Opening this HTML file makes no network requests.</p></footer></main><script>document.addEventListener('click',e=>{const i=e.target.closest('img.zoomable');if(i)i.classList.toggle('zoomed')});document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelector('.zoomed')?.classList.remove('zoomed')});</script></body></html>'''
    page = page.replace('__SUBJECTS__', ''.join(subjects)).replace('__CREATED__', created)
    require('/Users/' not in page, 'Private path in study report')
    require('http://' not in page and 'https://' not in page, 'Report unexpectedly contains remote resources.')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(page, encoding='utf-8')
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    try:
        result = build(args.root, args.output)
        print(result)
        return 0
    except Exception as exc:
        print(f'real-gallery failed: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
