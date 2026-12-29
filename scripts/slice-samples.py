"""Offline Flash Studio desktop verification and editable extra model kit."""
from pathlib import Path
import hashlib, json, os, re, subprocess, sys, tempfile, zipfile
from concurrent.futures import ThreadPoolExecutor
from xml.etree import ElementTree
import trimesh
import numpy as np

root=Path(sys.argv[1]).resolve(strict=True)
assert root.parent==Path(os.environ.get('KALEB_MODEL_LIBRARY', Path.home()/'Documents/3D Models')).resolve()/'Kaleb3DWork/AD5X Samples/Working'
cli=os.environ.get('KALEB_FLASH_CLI','/Applications/Flash Studio.app/Contents/MacOS/Flash Studio')
data=json.loads((root/'projects.json').read_text())
catalog=json.loads(Path('src/samples/catalog.json').read_text())
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def slice_one(row):
    name=row['file']
    project=root/(name+'.3mf')
    stl=root/(name+'.stl')
    assert digest(project)==row['project'] and digest(stl)==row['stl']
    assert digest(Path('public/assets')/('sample-'+row['id']+'.gz'))==row['source']
    mesh=trimesh.load_mesh(stl)
    assert mesh.is_volume and mesh.is_winding_consistent and mesh.is_watertight
    assert np.max(abs(mesh.extents-row['dimensions']))<.001
    with zipfile.ZipFile(project) as z:
        assert not z.testzip() and not any(n.endswith(('.gcode','.exe','.cmd')) for n in z.namelist())
        conf=json.loads(z.read('Metadata/project_settings.config'))
        assert conf['filament_type']==[row['material']]
        assert conf['wall_loops']=='4' and conf['sparse_infill_density']=='40%'
        m=ElementTree.fromstring(z.read('3D/3dmodel.model'))
        assert len(m.findall('.//{*}triangle'))==len(mesh.faces)
        assert m.find('{*}build/{*}item').get('transform').endswith('110 110 0')
    with tempfile.TemporaryDirectory(dir=root,prefix='slice-') as tmp:
        out=Path(tmp)
        log=root/(name+'.log')
        with log.open('wb') as f:
            rc=subprocess.run([cli,'--datadir',str(out/'ff'),'--debug','2','--outputdir',tmp,'--slice','0',str(project)],cwd=tmp,stderr=subprocess.STDOUT,stdout=f,timeout=240)
        assert rc.returncode==0,rc.returncode
        gcode=out/'plate_1.gcode'
        code=gcode.read_text(errors='replace')
        for key,value in [('printer_settings_id','Flashforge AD5X 0.4 nozzle'),('print_settings_id','0.20mm Standard @FF AD5X'),('wall_loops','4'),('sparse_infill_density','40%'),('sparse_infill_pattern','gyroid'),('filament_type',row['material'])]:
            assert '; '+key+' = '+value in code, (key,value)
        assert re.search(r'^G1 .*E[0-9]',code,re.M)
        print('PASS',name,flush=True)
        return dict(**row,gcode=digest(gcode),triangles=len(mesh.faces),seconds=re.findall(r'; estimated printing time .*? = (.+)',code)[:1])
def attempt(row):
    try: return slice_one(row)
    except Exception as e:
        print('FAIL',row['file'],str(e)[:160],flush=True)
        return dict(file=row['file'],error=repr(e))
with ThreadPoolExecutor(max_workers=2) as pool:
    verified=list(pool.map(attempt,data['projects']))
(root/'results.json').write_text(json.dumps(verified,indent=2))
assert not any('error' in r for r in verified)
assert not data['failures'] and {r['id'] for r in verified if not r['tune']}=={s['id'] for s in catalog}
release=Path('release')
version=json.loads(Path('package.json').read_text())['version']
kit=release/('Workbench-AD5X-Models-'+version+'.zip')
with zipfile.ZipFile(kit,'w',compression=zipfile.ZIP_STORED) as z:
    guide=['Kaleb’s 3D Workbench · AD5X · '+version,'','Open any 3MF as a project in Flash Studio. Check the material, plate, supports and first layer.','For the editable sliders, open Tops & arena in the app. These files are one piece per plate.','Use a grown-up’s help to check fit and balance. The files passed digital slicing. Physical tests are still needed.','',Path('docs/Samples.md').read_text(),'', 'PIECE GUIDE']
    for sample in catalog:
        family=sample['family']
        assert not any(s in family for s in '/\\:')
        prefix=family+'/'+sample['id']
        z.write(root/(sample['id']+'.3mf'),prefix+'.3mf')
        guide.extend(['',sample['id']+' · '+sample['material'],sample['note']])
    for item in verified:
        if item['tune']:
            filename=item['file']+'.3mf'
            z.write(root/filename,'Try a change/'+filename)
    z.writestr('Start here.txt','\r\n'.join(guide))
with zipfile.ZipFile(kit) as z:
    assert z.testzip() is None and len(z.namelist())==len(verified)+1
    for file in z.namelist():
        if file.endswith('.3mf'):assert hashlib.sha256(z.read(file)).hexdigest()==digest(root/Path(file).name)
report={'version':version,'directory':str(root),'archive':kit.name,'sha256':digest(kit),'bytes':kit.stat().st_size,'models':len(catalog),'slices':len(verified),'catalog':digest(Path('src/samples/catalog.json')),'record':digest(root/'results.json')}
Path('output/verification/sample-kit.json').write_text(json.dumps(report,indent=2))
print(report)
