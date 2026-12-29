"""Independently score COIL-100 and Tohoku turntable silhouettes against a verified sculpture run.

All views use the fixed camera stored in the run receipt. The evaluator uniformly
fits each reference mask and mesh projection for silhouette IoU. It never tunes the
design, camera, or scale to any photo, including photos marked unseen.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_fill_holes, label
import trimesh


def _load_assessor():
    path = Path(__file__).with_name('assess-real.py')
    spec = importlib.util.spec_from_file_location('kaleb_assess_real', path)
    if spec is None or spec.loader is None:
        raise RuntimeError('Could not load the shared run assessment helpers.')
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


assess_real = _load_assessor()
digest = assess_real.digest
require = assess_real.require
verify_run = assess_real.verify_run
normalized_reference = assess_real.normalized_reference
overlap_overlay = assess_real.overlap_overlay
run_native_slice = assess_real.run_native_slice


def load_metadata(path: Path) -> tuple[dict, Path]:
    path = path.resolve()
    require(path.is_file(), 'Metadata JSON does not exist.')
    try:
        data = json.loads(path.read_text())
    except Exception as exc:
        raise ValueError(f'Metadata JSON is unreadable: {exc}') from exc
    require(isinstance(data, dict), 'Metadata root must be an object.')
    if data.get('dataset') != 'Tohoku':
        require(isinstance(data.get('obj'), int) and 1 <= data['obj'] <= 100, 'Metadata obj must be a COIL-100 id from 1 to 100.')
    require(isinstance(data.get('photos'), list) and data['photos'], 'Metadata has no photo entries.')
    for view in data['photos']:
        require(isinstance(view, dict), 'Each photo entry must be an object.')
        require(view.get('role') in ('input', 'unseen', 'unused'), 'Photo role must be input, unseen, or unused.')
        require(isinstance(view.get('file'), str), 'Photo entry is missing its relative file path.')
        require(math.isfinite(float(view.get('angle', float('nan')))), 'Photo angle must be finite.')
        require(isinstance(view.get('sha256'), str) and re.fullmatch(r'[0-9a-fA-F]{64}', view['sha256']) is not None,
                'Photo entry needs a SHA-256 digest.')
    require(any(view['role'] == 'input' for view in data['photos']), 'Metadata has no input-role photos.')
    require(any(view['role'] == 'unseen' for view in data['photos']), 'Metadata has no unseen-role photos.')
    return data, path.parent


def coil_background_mask(path: Path) -> tuple[np.ndarray, dict]:
    """Segment non-background pixels, filling enclosed dark details such as noses."""
    rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
    height, width = rgb.shape[:2]
    require(width >= 80 and height >= 80, 'COIL reference image is unexpectedly small.')
    # Dark COIL backgrounds can have a small smooth illumination gradient and
    # some toys nearly touch the frame. Fit a robust affine RGB backdrop from
    # the perimeter, trimming foreground outliers as in the shared photo assessor.
    points = []
    step = max(1, int(max(width, height) / 500))
    for y in range(0, height, step):
        for x in range(0, width, step):
            if x < 4 or y < 4 or x >= width - 4 or y >= height - 4:
                points.append((x, y, rgb[y, x]))
    pxy = np.asarray([[1.0, x / width - 0.5, y / height - 0.5] for x, y, _ in points], dtype=np.float64)
    pc = np.asarray([color for _, _, color in points], dtype=np.float64)
    keep = np.ones(len(points), dtype=bool)
    coeff = None
    for _ in range(4):
        coeff, *_ = np.linalg.lstsq(pxy[keep], pc[keep], rcond=None)
        errors = np.linalg.norm(pc - pxy @ coeff, axis=1)
        median = float(np.median(errors[keep]))
        mad = float(np.median(np.abs(errors[keep] - median)))
        keep = errors <= median + max(7.0, 2.8 * mad)
    yy, xx = np.mgrid[0:height, 0:width]
    basis = np.stack((np.ones((height, width)), xx / width - 0.5, yy / height - 0.5), axis=-1)
    predicted_background = np.clip(basis @ coeff, 0, 255)
    delta = np.linalg.norm(rgb - predicted_background, axis=2)
    border_error = np.linalg.norm(pc - pxy @ coeff, axis=1)
    residual_median = float(np.median(border_error))
    residual_mad = float(np.median(np.abs(border_error - residual_median)))
    require(residual_mad <= 15, 'COIL background is too uneven for a trustworthy silhouette.')
    threshold = max(15.0, residual_median + 5.0 * residual_mad + 4.0)
    foreground = delta > threshold

    # A small isotropic close joins antialiased edges and near-touching visible
    # pieces. Filling enclosed regions restores dark facial/vehicle details that
    # share the backdrop color. All substantive components remain in the mask.
    foreground = binary_closing(np.pad(foreground, 2), structure=np.ones((3, 3), dtype=bool), iterations=1)[2:-2, 2:-2]
    foreground = binary_fill_holes(foreground)
    components, count = label(foreground, structure=np.ones((3, 3), dtype=np.uint8))
    if count:
        sizes = np.bincount(components.ravel())
        for component in np.flatnonzero(sizes < 4):
            if component:
                foreground[components == component] = False
    require(bool(foreground.any()), 'No COIL foreground silhouette found.')
    touches_frame = any(edge.any() for edge in (foreground[0], foreground[-1], foreground[:,0], foreground[:,-1]))
    fraction = float(foreground.mean())
    require(0.003 <= fraction <= 0.90, f'Suspicious COIL foreground fraction {fraction:.3f}.')
    ys, xs = np.where(foreground)
    return foreground, {
        'background_rgb_median': [round(float(c), 2) for c in np.median(pc[keep], axis=0)],
        'background_residual_mad': round(residual_mad, 4),
        'threshold_rgb_distance': round(threshold, 3),
        'foreground_fraction': round(fraction, 5),
        'bbox_xyxy': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
        'foreground_components': int(np.unique(components[foreground]).size),
        'boundary_clear': not touches_frame,
    }


def perspective_projection(mesh: trimesh.Trimesh, angle_deg: float, width: int, height: int,
                           elevation_deg: float, distance_factor: float) -> Image.Image:
    """Rasterize an opaque mesh from the immutable camera settings in the receipt."""
    vertices = np.asarray(mesh.vertices, dtype=np.float64)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    center = mesh.bounds.mean(axis=0)
    longest = float(mesh.extents.max())
    require(math.isfinite(longest) and longest > 0, 'Mesh has zero or invalid extent.')
    require(math.isfinite(distance_factor) and distance_factor > 1.05,
            'Receipt camera distance must be a finite multiplier greater than 1.05.')
    v = vertices - center
    az, el = math.radians(angle_deg), math.radians(elevation_deg)
    direction = np.array([math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)])
    cam = direction * longest * distance_factor
    forward = -direction
    right = np.cross(forward, np.array([0.0, 0.0, 1.0]))
    right /= np.linalg.norm(right)
    up = np.cross(right, forward)
    relative = v - cam
    depth = relative @ forward
    require(np.all(depth > 0), 'Receipt camera intersects or crosses the mesh.')
    uv = np.column_stack((relative @ right / depth, relative @ up / depth))
    low, high = uv.min(axis=0), uv.max(axis=0)
    extent = high - low
    require(float(extent.max()) > 0, 'Perspective view has no projected extent.')
    scale = 0.80 * min(width, height) / float(extent.max())
    center2 = (low + high) / 2
    xy = np.empty_like(uv)
    xy[:, 0] = (uv[:, 0] - center2[0]) * scale + width / 2
    xy[:, 1] = (center2[1] - uv[:, 1]) * scale + height / 2
    image = Image.new('1', (width, height), 0)
    draw = ImageDraw.Draw(image)
    for triangle in xy[faces]:
        draw.polygon([(float(p[0]), float(p[1])) for p in triangle], fill=1)
    return image


def unique_output(run_directory: Path) -> Path:
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    target = run_directory / f'scan-assessment-{stamp}'
    suffix = 1
    while target.exists():
        target = run_directory / f'scan-assessment-{stamp}-{suffix}'
        suffix += 1
    target.mkdir()
    return target


def assess(run_directory: Path, metadata_path: Path, do_slice: bool) -> Path:
    run_directory = run_directory.resolve()
    manifest, mesh = verify_run(run_directory)
    metadata, metadata_root = load_metadata(metadata_path)
    receipt = json.loads((run_directory / 'result.json').read_text())
    if 'source' in receipt:
        require(receipt['source']['packet_sha256'] == digest(metadata_path), 'Frozen packet has changed.')
        planned = [(p['angle'], p['sha256']) for p in metadata['photos'] if p['role'] == 'input']
        actual = [(p['angle'], p['sha256']) for p in receipt['source']['input_photos']]
        require(sorted(planned) == sorted(actual) and not set(x[1] for x in actual).intersection(
            p['sha256'] for p in metadata['photos'] if p['role'] == 'unseen'), 'Photo split mismatch.')
    camera = receipt.get('camera')
    require(isinstance(camera, dict), 'Run receipt is missing camera settings.')
    elevation = float(camera.get('elevation', float('nan')))
    distance = float(camera.get('distance', float('nan')))
    reverse = camera.get('reverse')
    require(math.isfinite(elevation) and -89 < elevation < 89, 'Receipt camera elevation must be between -89 and 89 degrees.')
    require(math.isfinite(distance) and distance > 1.05, 'Receipt camera distance must be a projection multiplier over 1.05.')
    require(isinstance(reverse, bool), 'Receipt camera reverse setting must be boolean.')
    out = unique_output(run_directory)
    evidence: dict = {
        'schema': 'kaleb3d-spin-silhouette-assessment-v1',
        'created_utc': datetime.now(timezone.utc).isoformat(),
        'run_directory': str(run_directory),
        'source': {'metadata_path': str(metadata_path.resolve()), 'metadata_sha256': digest(metadata_path.resolve()),
                   'metadata_id': metadata.get('id'), 'coil_object_id': metadata.get('obj'),
                   'description': metadata.get('source'), 'description_sha256': hashlib.sha256(
                       str(metadata.get('source', '')).encode('utf-8')).hexdigest()},
        'run_receipt_sha256': manifest['receipt'],
        'artifact_sha256': manifest['artifacts'],
        'geometry': manifest['mesh'],
        'parts': manifest['parts'],
        'camera': {'elevation_degrees': elevation, 'distance_factor': distance, 'reverse': reverse,
                   'angle_rule': 'photo.angle; negate when reverse is true'},
        'normalization': 'Each binary reference and opaque mesh projection is independently centered and uniformly scaled to 80% of a 512 px square. No aspect-axis stretching, camera fitting, or per-view scale search.',
        'views': {},
        'score_note': 'Silhouette IoU is a diagnostic, not 3D reconstruction accuracy. The fixed receipt camera is used unchanged. Input and unseen roles are reported separately; unseen views are scored only after the run is fixed and are never used for fitting.',
    }
    scored = [v for v in metadata['photos'] if v['role'] in ('input', 'unseen')]
    for view in sorted(scored, key=lambda item: (float(item['angle']), item['role'])):
        source = (metadata_root / view['file']).resolve()
        require(source.is_relative_to(metadata_root.resolve()), 'Study photo path escapes its metadata folder.')
        require(source.is_file(), f"COIL photo is missing: {view['file']}")
        source_hash = digest(source)
        require(source_hash.lower() == view['sha256'].lower(), f"COIL photo hash mismatch: {view['file']}")
        if metadata.get('dataset') == 'Tohoku':
            matte = (metadata_root / view['mask']).resolve()
            require(matte.is_relative_to(metadata_root.resolve()) and digest(matte) == view['mask_sha256'],
                    'Reference mask changed.')
            raw_mask = np.asarray(Image.open(matte).convert('L')) > 127
            require(0.015 < raw_mask.mean() < .9, 'Invalid reference mask.')
            mask_stats = {'mask_sha256': digest(matte), 'source': 'Frozen Tohoku blue-screen segmentation'}
        else:
            raw_mask, mask_stats = coil_background_mask(source)
        # Common canvas prevents a full-pixel polygon edge from dominating tiny photos.
        width = height = 512
        reference = normalized_reference(raw_mask, width, height)
        angle = float(view['angle'])
        used_angle = -angle if reverse else angle
        predicted = perspective_projection(mesh, used_angle, width, height, elevation, distance)
        score, overlay = overlap_overlay(reference, predicted)
        safe_name = re.sub(r'[^a-zA-Z0-9_-]+', '-', Path(view['file']).stem)
        overlay_name = f'{safe_name}-{view["role"]}-{angle:g}deg.png'
        overlay_path = out / overlay_name
        overlay.save(overlay_path)
        key = f'{view["role"]}:{angle:g}:{Path(view["file"]).name}'
        evidence['views'][key] = {
            'role': view['role'], 'angle_degrees': angle, 'projection_angle_degrees': used_angle,
            'source_relative_path': view['file'], 'source_sha256': source_hash,
            'reference_mask': mask_stats, 'silhouette_iou': round(score, 6),
            'overlay': overlay_name, 'overlay_sha256': digest(overlay_path),
        }
    evidence['summary'] = {}
    for role in ('input', 'unseen'):
        scores = [view['silhouette_iou'] for view in evidence['views'].values() if view['role'] == role]
        evidence['summary'][role] = {
            'views': len(scores),
            'mean_iou': round(float(np.mean(scores)), 6) if scores else None,
            'minimum_iou': round(float(np.min(scores)), 6) if scores else None,
            'over_90_percent': sum(score > 0.90 for score in scores),
        }
    if do_slice:
        evidence['slice'] = run_native_slice(run_directory / 'model.3mf', out, manifest['parts'])
    output = out / 'assessment.json'
    output.write_text(json.dumps(evidence, indent=2, allow_nan=False) + '\n')
    return output


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run_directory', type=Path,
                        help='Verified run folder containing design.json, model.stl, model.3mf, views.jpg and result.json.')
    parser.add_argument('metadata', type=Path,
                        help='COIL metadata JSON, for example Photo Scan V4/Working/cat.json.')
    parser.add_argument('--slice', action='store_true',
                        help='Also slice the unchanged 3MF with the shared native Flash Studio helper.')
    args = parser.parse_args()
    try:
        result = assess(args.run_directory, args.metadata, args.slice)
        print(result)
        return 0
    except Exception as exc:
        print(f'scan-assess failed: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
