"""Geometry and perspective-silhouette assessment for held-out ABO spin photos.

Scores are diagnostic comparisons after independently centering and isotropically
fitting each silhouette. They are not camera-calibrated reconstruction metrics.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile

import numpy as np
import trimesh
from PIL import Image, ImageDraw
from scipy.ndimage import label

LIB = Path('/Users/djame/Documents/3D Models')
KIT = LIB / 'Modeling Toolkit/Reference Guided V1/Working'
BENCH = LIB / 'Kaleb3DWork/Real Photo V3/Working/Benchmarks/SetA'
sys.path.insert(0, str(KIT))
import modelkit


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def load_packet(path: Path) -> dict:
    path = path.resolve()
    require(path.is_relative_to(BENCH.resolve()), 'Packet must be inside the held-out SetA benchmark folder.')
    data = json.loads(path.read_text())
    require(isinstance(data.get('images'), dict) and len(data['images']) >= 2, 'Packet has no spin-photo views.')
    require(data.get('orientation', '').startswith('Z up'), 'Packet orientation must be Z-up.')
    for key, view in data['images'].items():
        image_path = Path(view['file']).resolve()
        require(image_path.is_relative_to(BENCH.resolve()), f'{key} photo is outside SetA.')
        require(image_path.is_file() and digest(image_path) == view['sha256'], f'{key} photo hash mismatch.')
        require(math.isfinite(float(view['angle'])), f'{key} camera angle is invalid.')
    return data


def verify_run(folder: Path) -> tuple[dict, trimesh.Trimesh]:
    folder = folder.resolve()
    require(folder.is_dir(), 'Run directory does not exist.')
    receipt_path = folder / 'result.json'
    require(receipt_path.is_file(), 'Run is missing result.json.')
    receipt = json.loads(receipt_path.read_text())
    require(receipt.get('status') == 'passed', 'Run receipt is not marked passed.')
    hashes = receipt.get('hashes')
    require(isinstance(hashes, dict), 'Run receipt has no artifact hashes.')
    files = {'design': 'design.json', 'stl': 'model.stl', 'project': 'model.3mf', 'sheet': 'views.jpg'}
    for key, name in files.items():
        path = folder / name
        require(path.is_file(), f'Run is missing {name}.')
        require(hashes.get(key) == digest(path), f'{name} does not match the receipt hash.')
    colors = receipt.get('parts')
    require(isinstance(colors, list) and 1 <= len(colors) <= 4, 'Receipt must list one to four filament colors.')
    require(all(isinstance(c, str) and re.fullmatch(r'#[0-9A-F]{6}', c) for c in colors), 'Colors must be uppercase hex.')

    mesh = trimesh.load_mesh(folder / 'model.stl', process=True)
    geom = modelkit.inspect_mesh(mesh, positive_bodies=1)
    require(np.isfinite(mesh.extents).all() and np.all(mesh.extents > 0), 'Mesh has invalid dimensions.')
    require(float(mesh.bounds[0, 2]) >= -0.05, 'Mesh extends below the declared Z-up print bed.')
    with zipfile.ZipFile(folder / 'model.3mf') as archive:
        names = archive.namelist()
        require(not any(n.lower().endswith(('.gcode', '.bgcode')) for n in names), 'Project unexpectedly contains sliced machine code.')
        settings = json.loads(archive.read('Metadata/project_settings.config'))
        require([x.upper() for x in settings.get('filament_colour', [])] == colors,
                '3MF filament colors do not match the run receipt.')
    return {'receipt': digest(receipt_path), 'artifacts': {k: digest(folder / v) for k, v in files.items()},
            'mesh': geom, 'parts': colors}, mesh


def background_mask(path: Path) -> tuple[np.ndarray, dict]:
    """Conservative background-distance mask for clean ABO studio photographs."""
    rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
    h, w = rgb.shape[:2]
    require(w >= 80 and h >= 80, 'Reference view is unexpectedly small.')
    border = np.concatenate((rgb[:4].reshape(-1, 3), rgb[-4:].reshape(-1, 3),
                             rgb[:, :4].reshape(-1, 3), rgb[:, -4:].reshape(-1, 3)), axis=0)
    # Robust affine illumination plane from the frame perimeter. Trimming prevents
    # a narrow cropped subject at the edge from steering the estimated backdrop.
    yy, xx = np.mgrid[0:h, 0:w]
    points = []
    step = max(1, int(max(w, h) / 500))
    for y in range(0, h, step):
        for x in range(0, w, step):
            if x < 4 or y < 4 or x >= w - 4 or y >= h - 4:
                points.append((x, y, rgb[y, x]))
    pxy = np.asarray([[1, x / w - 0.5, y / h - 0.5] for x, y, _ in points], dtype=np.float64)
    pc = np.asarray([c for _, _, c in points], dtype=np.float64)
    keep = np.ones(len(points), dtype=bool)
    coeff = None
    for _ in range(3):
        coeff, *_ = np.linalg.lstsq(pxy[keep], pc[keep], rcond=None)
        err = np.linalg.norm(pc - pxy @ coeff, axis=1)
        med = float(np.median(err[keep]))
        mad = float(np.median(np.abs(err[keep] - med)))
        keep = err <= med + max(7, 2.8 * mad)
    pred = np.stack((np.ones((h, w)), xx / w - 0.5, yy / h - 0.5), axis=-1) @ coeff
    delta = np.linalg.norm(rgb - np.clip(pred, 0, 255), axis=2)
    border_error = np.linalg.norm(pc - pxy @ coeff, axis=1)
    residual_mad = float(np.median(np.abs(border_error - np.median(border_error))))
    require(residual_mad <= 15, 'Reference background is too busy or uneven for a trustworthy silhouette.')
    threshold = max(27.0, float(np.median(border_error)) + 5 * residual_mad + 5)
    mask = delta > threshold
    # Remove only tiny speckle. Keep all substantive foreground components because
    # thin lamps and separated visible chair supports are valid silhouettes.
    labels, count = label(mask, structure=np.ones((3, 3), dtype=np.uint8))
    if count:
        sizes = np.bincount(labels.ravel())
        for component in np.where(sizes < 4)[0]:
            if component:
                mask[labels == component] = False
    require(mask.any(), 'No foreground silhouette found in the reference view.')
    require(not (mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any()),
            'Reference silhouette touches the photo boundary. Recrop or reject this view.')
    ratio = float(mask.mean())
    require(0.003 <= ratio <= 0.8, f'Suspicious reference foreground area ({ratio:.3f}).')
    return mask, {'foreground_fraction': round(ratio, 5), 'threshold_rgb_distance': round(threshold, 2),
                  'background_residual_mad': round(residual_mad, 3), 'boundary_clear': True}


def normalized_reference(mask: np.ndarray, width: int, height: int) -> Image.Image:
    ys, xs = np.where(mask)
    require(len(xs) > 0, 'Empty reference mask.')
    box_w, box_h = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
    target = 0.80 * min(width, height)
    scale = target / max(box_w, box_h)
    out = Image.new('1', (width, height), 0)
    fitted = Image.fromarray((mask * 255).astype(np.uint8)).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    fitted = fitted.resize((max(1, round(box_w * scale)), max(1, round(box_h * scale))), Image.Resampling.NEAREST)
    out.paste(fitted.convert('1'), ((width - fitted.width) // 2, (height - fitted.height) // 2))
    return out


def perspective_projection(mesh: trimesh.Trimesh, angle_deg: float, width: int, height: int,
                           elevation_deg: float = 8.0) -> Image.Image:
    vertices = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    center = mesh.bounds.mean(axis=0)
    longest = float(mesh.extents.max())
    require(longest > 0, 'Mesh has zero extent.')
    v = vertices - center
    az, el = math.radians(angle_deg), math.radians(elevation_deg)
    direction = np.array([math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)])
    cam = direction * longest * 6.0
    forward = -direction
    right = np.cross(forward, np.array([0.0, 0.0, 1.0]))
    right /= np.linalg.norm(right)
    up = np.cross(right, forward)
    relative = v - cam
    depth = relative @ forward
    require(np.all(depth > 0), 'Camera intersects or crosses the mesh.')
    uv = np.column_stack((relative @ right / depth, relative @ up / depth))
    lo, hi = uv.min(axis=0), uv.max(axis=0)
    extent = hi - lo
    require(float(extent.max()) > 0, 'Perspective view has no projected extent.')
    scale = 0.80 * min(width, height) / float(extent.max())
    center2 = (lo + hi) / 2
    xy = np.empty_like(uv)
    xy[:, 0] = (uv[:, 0] - center2[0]) * scale + width / 2
    xy[:, 1] = (center2[1] - uv[:, 1]) * scale + height / 2
    im = Image.new('1', (width, height), 0)
    draw = ImageDraw.Draw(im)
    for tri in xy[faces]:
        draw.polygon([(float(p[0]), float(p[1])) for p in tri], fill=1)
    return im


def overlap_overlay(ref: Image.Image, pred: Image.Image) -> tuple[float, Image.Image]:
    a, b = np.asarray(ref, dtype=bool), np.asarray(pred, dtype=bool)
    union = int(np.count_nonzero(a | b))
    score = float(np.count_nonzero(a & b) / union) if union else 0.0
    color = np.zeros((*a.shape, 3), dtype=np.uint8)
    color[:] = [246, 249, 252]
    color[a & ~b] = [220, 80, 135]
    color[~a & b] = [75, 116, 226]
    color[a & b] = [30, 165, 145]
    return score, Image.fromarray(color)


def run_native_slice(project: Path, out: Path, colors: list[str]) -> dict:
    cli = Path(os.environ.get('KALEB_FLASH_CLI', '/Applications/Flash Studio.app/Contents/MacOS/Flash Studio'))
    require(cli.is_file(), 'Flash Studio command-line application was not found at its standard macOS path.')
    log_path = out / 'slice.log'
    with log_path.open('wb') as log:
        p = subprocess.run([str(cli), '--datadir', str(out / 'ff-data'), '--debug', '2',
                            '--outputdir', str(out), '--slice', '0', str(project)],
                           cwd=out, stdout=log, stderr=subprocess.STDOUT, timeout=180)
    gcode = out / 'plate_1.gcode'
    require(p.returncode == 0 and gcode.is_file(), 'Native Flash Studio slicing failed. See slice.log.')
    body = gcode.read_text(errors='replace')
    require('; printer_settings_id = Flashforge AD5X 0.4 nozzle' in body, 'Sliced project selected the wrong printer profile.')
    require('; print_settings_id = 0.20mm Standard @FF AD5X' in body, 'Sliced project selected the wrong process profile.')
    observed = dict(re.findall(r'; <filament id="(\d+)" .*?color="(#[A-Fa-f0-9]{6})"', body))
    expected = {str(i + 1): c.upper() for i, c in enumerate(colors)}
    require(observed == expected, f'Slicer filament colors differ from receipt: {observed!r}.')
    return {'status': 'passed', 'gcode_sha256': digest(gcode), 'filaments': observed,
            'estimated_time': re.findall(r'; estimated printing time .*? = (.+)', body)[:1],
            'log_sha256': digest(log_path)}


def unique_output(folder: Path) -> Path:
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    target = folder / ('verification-' + stamp)
    suffix = 1
    while target.exists():
        target = folder / f'verification-{stamp}-{suffix}'
        suffix += 1
    target.mkdir()
    return target


def assess(folder: Path, packet_path: Path | None, do_slice: bool) -> Path:
    manifest, mesh = verify_run(folder)
    out = unique_output(folder.resolve())
    evidence = {
        'schema': 'kaleb3d-real-photo-assessment-v1',
        'created_utc': datetime.now(timezone.utc).isoformat(),
        'run_directory': str(folder.resolve()),
        'run_receipt_sha256': manifest['receipt'],
        'artifact_sha256': manifest['artifacts'],
        'geometry': manifest['mesh'],
        'colors': manifest['parts'],
        'coordinate_frame': {'world': 'Z-up; mesh center recentered for each image projection',
                             'front_camera': 'approaches origin from -Y', 'positive_azimuth': 'toward +X',
                             'elevation_degrees': 8, 'distance': '6 × mesh longest extent'},
        'view_scores': {},
        'score_note': 'Perspective silhouette IoU is a diagnostic only. Reference and mesh projections are independently centered and isotropically fit to a common longest-side target. ABO pose elevation, camera distance, lens and exact object scale are unknown.',
    }
    if packet_path is not None:
        packet = load_packet(packet_path)
        evidence['packet'] = {'path': str(packet_path.resolve()), 'sha256': digest(packet_path.resolve()),
                              'id': packet.get('id'), 'spin': packet.get('spin')}
        for key, view in packet['images'].items():
            source = Path(view['file']).resolve()
            ref_raw, ref_stats = background_mask(source)
            height, width = ref_raw.shape
            ref = normalized_reference(ref_raw, width, height)
            angle = float(view['angle'])
            predicted = perspective_projection(mesh, angle, width, height)
            score, overlay = overlap_overlay(ref, predicted)
            name = re.sub(r'[^a-zA-Z0-9_-]+', '-', key) + '-' + str(int(round(angle))) + 'deg.png'
            overlay_path = out / name
            overlay.save(overlay_path)
            group = 'supplied' if view.get('used') else 'held_out'
            evidence['view_scores'][key] = {
                'group': group, 'azimuth_degrees': angle, 'source_sha256': digest(source),
                'reference_mask': ref_stats, 'silhouette_iou': round(score, 5),
                'overlay': name, 'overlay_sha256': digest(overlay_path),
                'projection': 'perspective',
            }
        for group in ('supplied', 'held_out'):
            scores = [v['silhouette_iou'] for v in evidence['view_scores'].values() if v['group'] == group]
            evidence[group + '_summary'] = {
                'views': len(scores), 'mean_iou': round(float(np.mean(scores)), 5) if scores else None,
                'median_iou': round(float(np.median(scores)), 5) if scores else None,
            }
    else:
        evidence['geometry_only'] = True
        evidence['view_scores'] = None
    if do_slice:
        evidence['slice'] = run_native_slice(folder.resolve() / 'model.3mf', out, manifest['parts'])
    result_path = out / 'verification.json'
    result_path.write_text(json.dumps(evidence, indent=2, allow_nan=False) + '\n')
    return result_path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run_directory', type=Path)
    parser.add_argument('packet', help='ABO SetA packet JSON path, or - with --geometry-only')
    parser.add_argument('--slice', action='store_true', help='Run native Flash Studio slicing into the new verification folder.')
    parser.add_argument('--geometry-only', action='store_true', help='Skip real-photo scoring. Use packet - when no pose packet exists.')
    args = parser.parse_args()
    if args.packet == '-':
        require(args.geometry_only, 'Packet - requires --geometry-only.')
        packet = None
    else:
        require(not args.geometry_only, 'Use packet - with --geometry-only to skip image scoring.')
        packet = Path(args.packet)
    try:
        path = assess(args.run_directory, packet, args.slice)
        print(path)
        return 0
    except Exception as exc:
        print(f'assess-real failed: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
