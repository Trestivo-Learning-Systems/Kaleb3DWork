"""Local-only development check. Reads new library fixtures, never contacts a printer."""
import os
from pathlib import Path
import argparse,sys,subprocess,hashlib,json,re,zipfile
import numpy as np
import trimesh
from datetime import datetime,timezone
lib=Path.home()/'Documents/3D Models'
kit=lib/'Modeling Toolkit/Reference Guided V1/Working'
sys.path.insert(0,str(kit))
import modelkit
cli=os.environ.get('KALEB_FLASH_CLI', '/Applications/Flash Studio.app/Contents/MacOS/Flash Studio')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--slice',action='store_true')
    args=parser.parse_args()
    folder=args.folder.resolve(strict=True)
    if not folder.is_relative_to(lib/'Kaleb3DWork/AD5X Studio V1/Working'):raise ValueError('Use a new library fixture directory.')
    receipt=folder/('verification-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
    receipt.mkdir()
    result={}
    for name,f in json.loads((folder/'fixtures.json').read_text()).items():
        assert re.fullmatch('[a-z0-9-]+',name)
        item=result[name]={}
        try:
            if name=='tile':
                registration=f['registration']
                assert digest(folder/'tile.jpg')==registration['reference']
                assert digest(folder/'tile.rgba')==registration['rgba']
                item['registration']=registration
            item['stl']=digest(folder/(name+'.stl'))
            project=folder/(name+'.3mf')
            item['project']=digest(project)
            assert item['project']==f['project'] and item['stl']==f['stl']
            mesh=trimesh.load_mesh(folder/(name+'.stl'),process=True)
            item['mesh']=modelkit.inspect_mesh(mesh,positive_bodies=1)
            assert np.max(abs(mesh.extents-np.array(f['dimensions'])))<.02
            assert abs(mesh.volume-f['measure']['volume'])<mesh.volume*.002
            if name in ('vase','tray'):
                # An open vessel must have air from above all the way to the floor.
                section=mesh.section(plane_origin=[0,0,mesh.extents[2]*.94],plane_normal=[0,0,1])
                assert section is not None and len(section.discrete)>=2, 'Expected an opening below the lip'
            item['geometry']='pass'
            with zipfile.ZipFile(project) as z:
                conf=json.loads(z.read('Metadata/project_settings.config'))
                assert not any(n.endswith('.gcode') for n in z.namelist())
                assert conf['filament_colour']==[p.upper() for p in f['parts']]
            if args.slice:
                out=receipt/name
                out.mkdir()
                with (out/'slice.log').open('wb') as log:
                    proc=subprocess.run([cli,'--datadir',str(receipt/'ff'),'--debug','2','--outputdir',str(out),'--slice','0',str(project)],cwd=out,stdout=log,stderr=subprocess.STDOUT,timeout=120)
                item['exit']=proc.returncode
                path=out/'plate_1.gcode'
                assert path.exists(), 'Flash Studio produced no slice'
                code=path.read_text(errors='replace')
                item['gcode']=digest(path)
                item['filaments']=dict(re.findall(r'; <filament id="(\d+)" .*?color="(#[A-Fa-f0-9]{6})"',code))
                item['estimated_time']=re.findall(r'; estimated printing time .*? = (.+)',code)[:1]
                assert '; printer_settings_id = Flashforge AD5X 0.4 nozzle' in code
                assert '; print_settings_id = 0.20mm Standard @FF AD5X' in code
                assert item['filaments']=={str(i+1):c.upper() for i,c in enumerate(f['parts'])}, 'Filament ID/color mismatch'
                assert proc.returncode==0,'Slicer exited with an error'
                item['native_slice']='pass'
        except Exception as exc:item['error']=type(exc).__name__+' '+str(exc)[:200]
        print(name,item.get('error','pass'),item.get('filaments',''),flush=True)
    evidence={'toolkit':digest(kit/'modelkit.py'),'verifier':digest(Path(__file__)),'fixtures':digest(folder/'fixtures.json'),'result':result}
    (receipt/'evidence.json').write_text(json.dumps(evidence,indent=2))
    print(receipt/'evidence.json')
    if any('error'in f for f in result.values()):sys.exit(1)
if __name__=='__main__':main()
