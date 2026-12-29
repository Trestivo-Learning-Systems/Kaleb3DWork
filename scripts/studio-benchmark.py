#!/usr/bin/env python3
"""Create registered synthetic 3D toy references for multi-view model studies.

All geometry and materials are original procedural designs. The renderer is a
small CPU orthographic triangle rasterizer using interpolated vertex normals.
No network, model service, external image, or user project is used.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
from pathlib import Path
from typing import Iterable

import numpy as np
import trimesh
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline

LIB = Path('/Users/djame/Documents/3D Models')
DEFAULT_OUT = LIB / 'Kaleb3DWork/Photo Sculpt V2/Working/Benchmarks/20261228-synthetic-multiview-r3'
RES = 1024
CAMERA_NAMES = ('front', 'right', 'angle', 'back', 'top')
PALETTE = {
    'dino_blue': (46, 139, 211, 255),
    'dino_blue_light': (82, 177, 232, 255),
    'dino_belly': (248, 220, 155, 255),
    'dino_crest': (255, 128, 93, 255),
    'dino_eye': (26, 42, 60, 255),
    'dino_glint': (255, 255, 255, 255),
    'plane_body': (255, 150, 44, 255),
    'plane_wing': (252, 199, 63, 255),
    'plane_trim': (36, 154, 144, 255),
    'plane_dark': (38, 55, 75, 255),
    'plane_glass': (111, 204, 225, 255),
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def unit(v: np.ndarray) -> np.ndarray:
    length = float(np.linalg.norm(v))
    if length < 1e-12:
        raise ValueError('cannot normalize a zero-length vector')
    return v / length


def colored(mesh: trimesh.Trimesh, color: tuple[int, int, int, int]) -> trimesh.Trimesh:
    mesh.visual = trimesh.visual.ColorVisuals(mesh=mesh, face_colors=np.tile(np.asarray(color, dtype=np.uint8), (len(mesh.faces), 1)))
    mesh.fix_normals()
    mesh.remove_unreferenced_vertices()
    return mesh


def ellipsoid(name: str, center: Iterable[float], radii: Iterable[float], color: tuple[int, int, int, int], subdivisions: int = 3) -> trimesh.Trimesh:
    mesh = trimesh.creation.icosphere(subdivisions=subdivisions, radius=1.0)
    mesh.vertices *= np.asarray(tuple(radii), dtype=float)
    mesh.vertices += np.asarray(tuple(center), dtype=float)
    mesh.metadata['name'] = name
    return colored(mesh, color)


def capsule(name: str, start: Iterable[float], end: Iterable[float], radius: float, color: tuple[int, int, int, int]) -> trimesh.Trimesh:
    a = np.asarray(tuple(start), dtype=float)
    b = np.asarray(tuple(end), dtype=float)
    delta = b - a
    length = float(np.linalg.norm(delta))
    if length <= 0:
        raise ValueError('capsule endpoints must be distinct')
    mesh = trimesh.creation.capsule(radius=radius, height=length, count=[16, 16])
    rotation = trimesh.geometry.align_vectors([0, 0, 1], delta / length)
    mesh.apply_transform(rotation)
    mesh.apply_translation((a + b) / 2)
    mesh.metadata['name'] = name
    return colored(mesh, color)


def tapered_tail(name: str, control_points: np.ndarray, radii: np.ndarray, color: tuple[int, int, int, int]) -> trimesh.Trimesh:
    distances = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(control_points, axis=0), axis=1))]
    spline = CubicSpline(distances, control_points, axis=0, bc_type='natural')
    radius_spline = CubicSpline(distances, radii, bc_type='clamped')
    samples = np.linspace(0, distances[-1], 66)
    centers = spline(samples)
    tangents = np.gradient(centers, axis=0)
    tangents = np.asarray([unit(t) for t in tangents])
    rings = 28
    verts: list[np.ndarray] = []
    for center, tangent, s in zip(centers, tangents, samples, strict=True):
        reference = np.array([0.0, 1.0, 0.0])
        if abs(float(np.dot(tangent, reference))) > 0.93:
            reference = np.array([0.0, 0.0, 1.0])
        normal = unit(np.cross(tangent, reference))
        binormal = unit(np.cross(tangent, normal))
        radius = max(0.7, float(radius_spline(s)))
        for angle in np.linspace(0, 2 * math.pi, rings, endpoint=False):
            verts.append(center + radius * (math.cos(angle) * normal + math.sin(angle) * binormal))
    faces: list[tuple[int, int, int]] = []
    for row in range(len(samples) - 1):
        for col in range(rings):
            a = row * rings + col
            b = row * rings + (col + 1) % rings
            c = (row + 1) * rings + (col + 1) % rings
            d = (row + 1) * rings + col
            faces.extend(((a, b, c), (a, c, d)))
    start_center = len(verts)
    verts.append(centers[0])
    end_center = len(verts)
    verts.append(centers[-1])
    last = (len(samples) - 1) * rings
    for col in range(rings):
        faces.append((start_center, (col + 1) % rings, col))
        faces.append((end_center, last + col, last + (col + 1) % rings))
    mesh = trimesh.Trimesh(vertices=np.asarray(verts), faces=np.asarray(faces), process=True)
    mesh.metadata['name'] = name
    return colored(mesh, color)


def spike(name: str, center_xy: tuple[float, float], base_z: float, radius: float, height: float, color: tuple[int, int, int, int]) -> trimesh.Trimesh:
    # Rounded, softly pointed crest made from a closed ring profile.
    profile = [(0.04, 0.0), (0.52, 0.55), (0.88, 0.92), (1.0, 1.5), (0.82, 2.0), (0.56, 2.6), (0.28, 3.25), (0.08, 3.9), (0.04, 4.0)]
    z_scale = height / 4.0
    verts: list[list[float]] = []
    sides = 24
    for r_factor, h_factor in profile:
        z = base_z + h_factor * z_scale
        for theta in np.linspace(0, 2 * math.pi, sides, endpoint=False):
            verts.append([center_xy[0] + radius * r_factor * math.cos(theta), center_xy[1] + radius * r_factor * math.sin(theta), z])
    faces: list[tuple[int, int, int]] = []
    for row in range(len(profile) - 1):
        for j in range(sides):
            a, b = row * sides + j, row * sides + (j + 1) % sides
            c, d = (row + 1) * sides + (j + 1) % sides, (row + 1) * sides + j
            faces.extend(((a, b, c), (a, c, d)))
    bottom_center, top_center = len(verts), len(verts) + 1
    verts.extend(([center_xy[0], center_xy[1], base_z], [center_xy[0], center_xy[1], base_z + height]))
    for j in range(sides):
        faces.append((bottom_center, (j + 1) % sides, j))
        top_ring = (len(profile) - 1) * sides
        faces.append((top_center, top_ring + j, top_ring + (j + 1) % sides))
    mesh = trimesh.Trimesh(vertices=np.asarray(verts), faces=np.asarray(faces), process=True)
    mesh.metadata['name'] = name
    return colored(mesh, color)


def dino_meshes() -> list[trimesh.Trimesh]:
    blue, blue_light, belly = PALETTE['dino_blue'], PALETTE['dino_blue_light'], PALETTE['dino_belly']
    meshes = [
        ellipsoid('chubby torso', (0, 0, 55), (30, 25, 39), blue, 4),
        ellipsoid('rounded head', (-1, -1, 105), (27, 23, 26), blue, 4),
        ellipsoid('soft muzzle', (-1, -18, 96), (20, 14, 13), blue_light, 3),
        ellipsoid('cream belly patch', (-3, -19.5, 53), (21, 8, 28), belly, 4),
    ]
    # Curved tail sweeps up and away from the hip while retaining a thick, rounded root.
    tail_controls = np.array([[20, 2, 39], [36, 4, 38], [53, 8, 44], [67, 12, 55], [77, 12, 69], [79, 8, 80]], dtype=float)
    meshes.append(tapered_tail('long curling tail', tail_controls, np.array([16, 14, 10, 7, 4.5, 1.4]), blue))
    # Four sturdy planted legs, paired in depth as well as width.
    for x, label in [(-17, 'left'), (17, 'right')]:
        meshes.append(ellipsoid(f'{label} chunky leg', (x, -1, 17), (13, 14, 17), blue, 3))
        meshes.append(ellipsoid(f'{label} broad foot', (x, -5, 8), (14, 17, 8), blue_light, 3))
    # Short arms are posed forward, visible in front and quarter views.
    for x, side in [(-26, 'left'), (26, 'right')]:
        meshes.append(capsule(f'{side} little arm', (x * 0.78, -11, 70), (x, -20, 56), 8.3, blue))
    # One eye is visible from each side, with tiny white glints on the front-facing pair.
    for x in [-14.5, 12.5]:
        meshes.append(ellipsoid('dark expressive eye', (x, -20.6, 111), (5.6, 3.5, 7.0), PALETTE['dino_eye'], 3))
        meshes.append(ellipsoid('eye glint', (x - 1.5, -23.35, 113), (1.55, 0.8, 1.8), PALETTE['dino_glint'], 2))
    for x in [-6.0, 4.5]:
        meshes.append(ellipsoid('tiny nostril', (x, -31.4, 96), (1.65, 1.0, 1.3), PALETTE['dino_eye'], 2))
    # Coral dorsal crest follows the head-to-back line.
    for i, (x, y, z, rad, h) in enumerate([(-16, 1, 122, 6.0, 13), (-7, 1, 128, 6.5, 15), (3, 2, 128, 6.2, 14), (13, 3, 124, 5.5, 12), (22, 6, 115, 4.5, 10)]):
        meshes.append(spike(f'crest spike {i + 1}', (x, y), z, rad, h, PALETTE['dino_crest']))
    return meshes


def biplane_meshes() -> list[trimesh.Trimesh]:
    body, wing, trim = PALETTE['plane_body'], PALETTE['plane_wing'], PALETTE['plane_trim']
    meshes = [
        ellipsoid('rounded fuselage', (0, 0, 29), (57, 14, 13), body, 4),
        ellipsoid('upper rounded wing', (-3, 0, 43), (25, 57, 4.5), wing, 4),
        ellipsoid('lower rounded wing', (-2, 0, 16), (23, 51, 4), trim, 4),
        ellipsoid('tailplane', (-48, 0, 29), (13, 25, 2.8), wing, 3),
        ellipsoid('upright tail fin', (-49, 0, 39), (12, 3.5, 14), trim, 3),
        ellipsoid('rounded cockpit canopy', (-7, -1, 41), (15, 10, 9), PALETTE['plane_glass'], 3),
        ellipsoid('nose spinner', (58, 0, 29), (7, 8, 8), PALETTE['plane_dark'], 3),
        ellipsoid('propeller blade upper', (65, 0, 29), (2.3, 4.2, 23), PALETTE['plane_dark'], 3),
        ellipsoid('propeller blade cross', (65, 0, 29), (2.3, 18, 4.2), PALETTE['plane_dark'], 3),
    ]
    for sign, side in [(-1, 'near'), (1, 'far')]:
        x, y = -6.0, sign * 31.0
        meshes.append(capsule(f'{side} wing strut', (x, y, 20), (x, y, 40), 2.3, PALETTE['plane_dark']))
        meshes.append(capsule(f'{side} landing gear', (26, sign * 8.0, 16), (28, sign * 15.0, 6), 2.4, PALETTE['plane_dark']))
        meshes.append(ellipsoid(f'{side} rubber wheel', (29, sign * 16.5, 6.3), (6.3, 3.5, 6.3), PALETTE['plane_dark'], 3))
        meshes.append(ellipsoid(f'{side} wheel hub', (29, sign * 19.2, 6.3), (2.4, 1.5, 2.4), wing, 2))
    # Three friendly painted bands across the fuselage and a tiny side window.
    meshes.append(ellipsoid('teal fuselage stripe', (11, -13.0, 29), (7, 1.2, 12), trim, 2))
    meshes.append(ellipsoid('round side window', (-24, -12.5, 34), (4.8, 2.0, 4.8), PALETTE['plane_glass'], 2))
    return meshes


def view_frame(name: str, target: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    up_hint = np.array([0.0, 1.0, 0.0]) if name == 'top' else np.array([0.0, 0.0, 1.0])
    directions = {
        'front': np.array([0.0, 1.0, 0.0]),
        'right': np.array([-1.0, 0.0, 0.0]),
        'angle': unit(np.array([-1.0, 1.0, 0.0])),
        'back': np.array([0.0, -1.0, 0.0]),
        'top': np.array([0.0, 0.0, -1.0]),
    }
    direction = directions[name]
    right = unit(np.cross(direction, up_hint))
    up = unit(np.cross(right, direction))
    return right, up, direction


def projected(meshes: list[trimesh.Trimesh], target: np.ndarray, right: np.ndarray, up: np.ndarray, direction: np.ndarray, pixels_per_mm: float, center_px: tuple[float, float]) -> list[tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]]:
    result = []
    for mesh in meshes:
        rel = mesh.vertices - target
        sx = (rel @ right) * pixels_per_mm + center_px[0]
        sy = center_px[1] - (rel @ up) * pixels_per_mm
        depth = rel @ direction
        coords = np.column_stack((sx, sy, depth))
        result.append((coords, mesh.faces, mesh.vertex_normals, np.asarray(mesh.visual.face_colors[0, :3], dtype=np.float64)))
    return result


def triangle_pixels(tri: np.ndarray, width: int, height: int):
    min_x = max(0, int(math.floor(float(np.min(tri[:, 0])))))
    max_x = min(width - 1, int(math.ceil(float(np.max(tri[:, 0])))))
    min_y = max(0, int(math.floor(float(np.min(tri[:, 1])))))
    max_y = min(height - 1, int(math.ceil(float(np.max(tri[:, 1])))))
    if min_x > max_x or min_y > max_y:
        return None
    grid_x, grid_y = np.meshgrid(np.arange(min_x, max_x + 1) + 0.5, np.arange(min_y, max_y + 1) + 0.5)
    x1, y1 = tri[0, 0], tri[0, 1]
    x2, y2 = tri[1, 0], tri[1, 1]
    x3, y3 = tri[2, 0], tri[2, 1]
    area = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3)
    if abs(area) < 1e-10:
        return None
    w1 = ((y2 - y3) * (grid_x - x3) + (x3 - x2) * (grid_y - y3)) / area
    w2 = ((y3 - y1) * (grid_x - x3) + (x1 - x3) * (grid_y - y3)) / area
    w3 = 1.0 - w1 - w2
    inside = (w1 >= -1e-6) & (w2 >= -1e-6) & (w3 >= -1e-6)
    return min_x, min_y, w1, w2, w3, inside


def render(meshes: list[trimesh.Trimesh], name: str, target: np.ndarray, px_per_mm: float, size: int, *, make_mask: bool = True) -> tuple[np.ndarray, np.ndarray]:
    right, up, direction = view_frame(name, target)
    items = projected(meshes, target, right, up, direction, px_per_mm, ((size - 1) / 2, (size - 1) / 2))
    rgb = np.full((size, size, 3), 255, dtype=np.uint8)
    depth_buffer = np.full((size, size), np.inf, dtype=np.float64)
    mask = np.zeros((size, size), dtype=bool)
    light = unit(np.array([-0.35, -0.48, 0.81]))
    for coords, faces, normals, base in items:
        for face in faces:
            tri = coords[face]
            raster = triangle_pixels(tri, size, size)
            if raster is None:
                continue
            x0, y0, w1, w2, w3, inside = raster
            if not bool(np.any(inside)):
                continue
            h, w = inside.shape
            if make_mask:
                mask_view = mask[y0:y0 + h, x0:x0 + w]
                mask_view |= inside
            z = w1 * tri[0, 2] + w2 * tri[1, 2] + w3 * tri[2, 2]
            target_depth = depth_buffer[y0:y0 + h, x0:x0 + w]
            update = inside & (z < target_depth)
            if not bool(np.any(update)):
                continue
            interpolated = (w1[..., None] * normals[face[0]] + w2[..., None] * normals[face[1]] + w3[..., None] * normals[face[2]])
            lengths = np.linalg.norm(interpolated, axis=2, keepdims=True)
            interpolated = interpolated / np.maximum(lengths, 1e-8)
            diffuse = np.maximum(0.0, np.sum(interpolated * light, axis=2))
            # Broad studio fill plus a restrained warm key light keeps silhouettes and painted parts readable.
            shade = 0.73 + 0.30 * diffuse
            shaded = np.clip(base[None, None, :] * shade[..., None], 0, 255).astype(np.uint8)
            rgb_view = rgb[y0:y0 + h, x0:x0 + w]
            rgb_view[update] = shaded[update]
            target_depth[update] = z[update]
    return rgb, mask


def bounds_of(meshes: list[trimesh.Trimesh]) -> tuple[np.ndarray, np.ndarray]:
    points = np.vstack([mesh.vertices for mesh in meshes])
    return np.min(points, axis=0), np.max(points, axis=0)


def save_model(name: str, meshes: list[trimesh.Trimesh], item_dir: Path) -> tuple[Path, dict]:
    scene = trimesh.Scene()
    for index, mesh in enumerate(meshes):
        scene.add_geometry(mesh, node_name=f'{index:03d}-{mesh.metadata.get("name", "part")}', geom_name=f'{index:03d}-{mesh.metadata.get("name", "part")}')
    glb_path = item_dir / f'{name}.glb'
    glb_path.write_bytes(scene.export(file_type='glb'))
    lo, hi = bounds_of(meshes)
    summary = {
        'minimum_mm': [float(x) for x in lo],
        'maximum_mm': [float(x) for x in hi],
        'dimensions_mm': [float(x) for x in hi - lo],
        'part_count': len(meshes),
        'parts': [{'name': str(m.metadata.get('name', f'part-{i}')), 'vertices': len(m.vertices), 'faces': len(m.faces), 'watertight': bool(m.is_watertight), 'bounds_mm': [[float(x) for x in m.bounds[0]], [float(x) for x in m.bounds[1]]]} for i, m in enumerate(meshes)],
    }
    return glb_path, summary


def manifest_for(name: str, meshes: list[trimesh.Trimesh], summary: dict, item_dir: Path) -> dict:
    target = (np.asarray(summary['minimum_mm']) + np.asarray(summary['maximum_mm'])) / 2
    max_dimension = float(max(summary['dimensions_mm']))
    ortho_height = max_dimension * 1.24
    px_per_mm = RES / ortho_height
    views: dict[str, dict] = {}
    for view_name in CAMERA_NAMES:
        right, up, direction = view_frame(view_name, target)
        rgb, mask = render(meshes, view_name, target, px_per_mm, RES, make_mask=True)
        ys, xs = np.where(mask)
        margin_px = int(math.ceil(12.0 * px_per_mm))
        x0, y0 = max(0, int(xs.min()) - margin_px), max(0, int(ys.min()) - margin_px)
        x1, y1 = min(RES - 1, int(xs.max()) + margin_px), min(RES - 1, int(ys.max()) + margin_px)
        rgb_crop = rgb[y0:y1 + 1, x0:x1 + 1]
        width, height = x1 - x0 + 1, y1 - y0 + 1
        image_path = item_dir / f'{view_name}.jpg'
        Image.fromarray(rgb_crop, 'RGB').save(image_path, format='JPEG', quality=96, subsampling=0, optimize=True)
        view = {
            'image': image_path.name,
            'sha256': sha256(image_path),
            'resolution_px': [width, height],
            'camera': {
                'projection': 'orthographic',
                'coordinate_system': 'right-handed; X right, Y away, Z up; millimetres',
                'target_mm': [float(x) for x in target],
                'image_right_world': [float(x) for x in right],
                'image_up_world': [float(x) for x in up],
                'view_direction_world': [float(x) for x in direction],
                'pixels_per_mm': float(px_per_mm),
                'orthographic_height_mm': float(ortho_height),
                'orthographic_width_mm': float(ortho_height),
                'center_pixel': [(RES - 1) / 2 - x0, (RES - 1) / 2 - y0],
                'source_canvas_px': [RES, RES],
                'crop_window_source_px_inclusive': [x0, y0, x1, y1],
                'white_background_rgb': [255, 255, 255],
                'lighting': 'CPU interpolated vertex-normal diffuse, ambient fill, no cast shadow',
            },
        }
        if view_name in {'front', 'right', 'back', 'top'}:
            mask_path = item_dir / f'{view_name}-silhouette.png'
            mask_image = Image.fromarray(np.where(mask[y0:y1 + 1, x0:x1 + 1], 255, 0).astype(np.uint8), 'L')
            mask_image.save(mask_path, format='PNG', optimize=True)
            mask_array = np.asarray(mask_image)
            ys, xs = np.where(mask_array > 0)
            view['mask'] = {
                'image': mask_path.name,
                'sha256': sha256(mask_path),
                'encoding': 'single-channel 8-bit PNG, only values 0 and 255',
                'foreground_pixels': int(np.count_nonzero(mask_array)),
                'pixel_bounds_inclusive': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
                'registration': 'same crop, target, camera basis, orthographic height, and pixel centers as paired JPEG',
                'rasterization': 'union of orthographic-projected triangles, evaluated at pixel centers',
            }
        views[view_name] = view
    glb_path = item_dir / f'{name}.glb'
    return {
        'title': name.replace('-', ' ').title(),
        'revision': 'synthetic-v1',
        'design_origin': 'Original procedural toy design created for synthetic multi-view software evaluation. No copyrighted character or source image used.',
        'coordinate_system': 'right-handed millimetres; X right in front view, Y away from front, Z up; model rests at Z=0 where applicable',
        'model': {'file': glb_path.name, 'sha256': sha256(glb_path), **summary},
        'reference_registration': {
            'source_canvas_px': [RES, RES],
            'scale_policy': 'one isotropic pixels-per-millimetre scale shared by all five views of this object',
            'ortho_height_mm': float(ortho_height),
            'target_mm': [float(x) for x in target],
            'crop_policy': 'single centered object; each view is cropped to its projected silhouette plus 12 mm padding at the shared isotropic scale; no per-view resizing or stretching',
            'white_background': True,
        },
        'views': views,
    }


def create_item(name: str, meshes: list[trimesh.Trimesh], root: Path) -> dict:
    item_dir = root / name
    item_dir.mkdir(parents=True, exist_ok=False)
    glb_path, summary = save_model(name, meshes, item_dir)
    packet = manifest_for(name, meshes, summary, item_dir)
    manifest_path = item_dir / 'reference-packet.json'
    manifest_path.write_text(json.dumps(packet, indent=2) + '\n', encoding='utf-8')
    packet['packet_file'] = manifest_path.name
    packet['packet_sha256_before_packet_file_field'] = sha256(manifest_path)
    # The packet's own hash is recorded in the suite index instead of being self-referential.
    return {'name': name, 'directory': str(item_dir), 'model': str(glb_path), 'packet': str(manifest_path), 'packet_sha256': sha256(manifest_path), 'dimensions_mm': summary['dimensions_mm'], 'views': packet['views']}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=DEFAULT_OUT, help='new, empty benchmark run directory')
    args = parser.parse_args()
    output = args.output.expanduser().resolve()
    if output.exists() and any(output.iterdir()):
        raise SystemExit(f'refusing to overwrite a non-empty benchmark folder: {output}')
    output.mkdir(parents=True, exist_ok=True)
    designs = [
        ('blue-chubby-dinosaur', dino_meshes()),
        ('sunny-toy-biplane', biplane_meshes()),
    ]
    results = [create_item(name, meshes, output) for name, meshes in designs]
    generator_copy = output / 'studio-benchmark.py'
    shutil.copy2(Path(__file__).resolve(), generator_copy)
    suite = {
        'suite': 'Kaleb3DWork synthetic multi-view photo-sculpt benchmark',
        'revision': 'synthetic-v1',
        'generator': {
            'workspace_source': str(Path(__file__).resolve()),
            'workspace_source_sha256': sha256(Path(__file__).resolve()),
            'reproducible_copy': generator_copy.name,
            'reproducible_copy_sha256': sha256(generator_copy),
        },
        'python': __import__('sys').version,
        'libraries': {'numpy': np.__version__, 'trimesh': trimesh.__version__},
        'render': {'engine': 'local CPU triangle rasterizer', 'source_canvas_px': [RES, RES], 'antialiasing': 'none in binary silhouette masks; JPEG render saved as RGB at quality 96', 'external_services': False},
        'objects': results,
    }
    index = output / 'suite.json'
    index.write_text(json.dumps(suite, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'output': str(output), 'objects': [{'name': x['name'], 'dimensions_mm': x['dimensions_mm'], 'front': x['views']['front']['image'], 'right': x['views']['right']['image']} for x in results]}, indent=2))


if __name__ == '__main__':
    main()
