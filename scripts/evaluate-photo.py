"""Evaluate exact exported sculpture against registered synthetic views and the family toolkit.

Only the synthetic cameras are calibrated for this diagnostic. Do not score a
perspective photo with these projections. Millimeter geometry stays isotropic.
"""
import os
from pathlib import Path
from datetime import datetime, timezone
import json, sys, hashlib, subprocess, re, zipfile
import numpy as np
import trimesh
from PIL import Image
LIB = Path.home() / 'Documents/3D Models'
ROOT = LIB / 'Kaleb3DWork/Photo Sculpt V2/Working'
KIT = LIB / 'Modeling Toolkit/Reference Guided V1/Working'
sys.path.insert(0, str(KIT))
import modelkit

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def mask(mesh, camera, width, height):
    # Intersect each scanline with all projected triangle edges in the registered camera.
    # Mark the union of closed intervals at pixel centers.
    vertices = (mesh.vertices - mesh.bounds.mean(axis=0)) / mesh.extents.max()
    frame = np.array([camera['image_right_world'], -np.array(camera['image_up_world'])])
    target = vertices @ frame.T * (height / 1.24) + np.array(camera['center_pixel'])
    triangles = target[mesh.faces]
    result = np.zeros((height, width), dtype=bool)
    lo,hi = triangles[:,:,1].min(axis=1),triangles[:,:,1].max(axis=1)
    for y in range(height):
        tri = triangles[(lo <= y) & (y < hi)]
        if not len(tri):
            continue
        nxt = np.roll(tri, -1, axis=1)
        dy = nxt[:,:,1] - tri[:,:,1]
        active = (tri[:,:,1] <= y) != (nxt[:,:,1] <= y)
        scale = np.divide(y - tri[:,:,1], dy, out=np.zeros_like(dy), where=active)
        x = tri[:,:,0] + scale*(nxt[:,:,0]-tri[:,:,0])
        left = np.ceil(np.where(active, x, np.inf).min(axis=1)).astype(int)
        right = np.floor(np.where(active, x, -np.inf).max(axis=1)).astype(int)
        sel = (left <= right)
        counts = np.zeros(width + 1, np.int32)
        np.add.at(counts, left[sel], 1)
        np.add.at(counts, right[sel]+1, -1)
        result[y,:] = np.cumsum(counts[:-1]) > 0
    return result

def native(project,folder,colors):
    cli = Path(os.environ.get('KALEB_FLASH_CLI', '/Applications/Flash Studio.app/Contents/MacOS/Flash Studio'))
    with (folder/'slice.log').open('wb') as log:
        p = subprocess.run([str(cli),'--datadir',str(folder/'ff'),'--debug','2','--outputdir',str(folder),'--slice','0',str(project)],cwd=folder,stdout=log,stderr=subprocess.STDOUT,timeout=150)
    gcode=folder/'plate_1.gcode'
    assert p.returncode == 0 and gcode.is_file(), 'Native slicer failed'
    body=gcode.read_text(errors='replace')
    assert '; printer_settings_id = Flashforge AD5X 0.4 nozzle' in body
    assert '; print_settings_id = 0.20mm Standard @FF AD5X' in body
    observed=dict(re.findall(r'; <filament id="(\d+)" .*?color="(#[A-Fa-f0-9]{6})"',body))
    assert observed == {str(i+1):c.upper() for i,c in enumerate(colors)},(observed,colors)
    return {'sha256':digest(gcode),'status':'passed','filaments':observed,'estimated_time':re.findall(r'; estimated printing time .*? = (.+)',body)[:1]}

def evaluate(folder,do_slice):
    assert folder.is_relative_to(ROOT)
    receipt = json.loads((folder/'result.json').read_text())
    project=folder/'model.3mf'
    for key,file in [('design','design.json'),('stl','model.stl'),('project','model.3mf'),('sheet','views.jpg')]:
        if key in receipt['hashes']:
            assert receipt['hashes'][key]==digest(folder/file),file
    original=Path(receipt['reference'])
    assert original.resolve().is_relative_to(ROOT/'Benchmarks')
    art=receipt['subject']=='ship'
    if receipt['id']=='remixround':
        assert digest(folder/'source.png')==receipt['hashes']['front']
    elif art:
        assert digest(original/'front.jpg')==receipt['hashes']['front']
    else:
        packet=json.loads((original/'reference-packet.json').read_text())
    out=folder/('check-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
    out.mkdir()
    data={'id':receipt['id'],'receipt':digest(folder/'result.json'),'toolkit':digest(KIT/'modelkit.py'),'script':digest(Path(__file__)),'packet':digest(folder/'source.png') if receipt['id']=='remixround' else digest(original/('drawing.json' if art else 'reference-packet.json')),'views':{}}
    mesh=trimesh.load_mesh(folder/'model.stl',process=True)
    data['mesh']=modelkit.inspect_mesh(mesh,positive_bodies=1)
    if receipt['id'] in ('trace','rounded','shipround','remixround'):
        assert abs(mesh.extents.max()-json.loads((folder/'design.json').read_text())['size'])<.02
    else:
        assert np.max(abs(mesh.extents-receipt['dimensions']))<.02
        assert abs(mesh.volume-receipt['measure']['volume'])/mesh.volume<.002
    with zipfile.ZipFile(project) as z:
        assert not any(n.endswith('.gcode') for n in z.namelist())
        assert json.loads(z.read('Metadata/project_settings.config'))['filament_colour']==receipt['parts']
    for view in (() if art else ('front','right','back','top')):
        item=packet['views'][view]
        source=original/item['mask']['image']
        assert digest(source)==item['mask']['sha256']
        assert digest(original/item['image'])==item['sha256']
        assert item['camera']['projection']=='orthographic'
        original_mask=np.asarray(Image.open(source))>0
        pred=mask(mesh,item['camera'],*item['resolution_px'])
        union=np.count_nonzero(original_mask | pred)
        score=np.count_nonzero(original_mask & pred)/union
        # Diagnostic only. The color image is a fresh render of the two binary sets.
        colors=np.array([[246,249,252],[220,80,135],[75,116,226],[30,165,145]],dtype='uint8')
        panel=colors[original_mask.astype('uint8')+2*pred.astype('uint8')]
        name=out/(view+'-outline.png')
        Image.fromarray(panel).save(name)
        data['views'][view]={'silhouette_iou':round(score,5),'diagnostic':digest(name),'reference_mask':digest(source)}
    print('Outline overlaps', {k:v['silhouette_iou'] for k,v in data['views'].items()},flush=True)
    if do_slice:
        data['slice']=native(project,out,receipt['parts'])
        print(data['slice'])
    (out/'verification.json').write_text(json.dumps(data,indent=2))
    print(out/'verification.json')

if __name__=='__main__':
    evaluate(Path(sys.argv[1]).resolve(), '--slice' in sys.argv[2:])
