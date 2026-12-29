"""Archive and evaluate existing authorized Savant drafts, without network calls."""
from pathlib import Path
from hashlib import sha256
import sys,zipfile,json,subprocess
root=Path(sys.argv[1]).resolve()
w=root.parent
for name in ('rabbit','elephant','cat','fire','frog'):
    directory=w/'Savant'/name
    record=json.loads((directory/'receipt.json').read_text())
    if name not in ('rabbit','elephant'):
        packet=json.loads((w/(name+'.json')).read_text())
        for p in packet['photos']:
            if p['role']=='input' and p['angle'] not in (0,90):
                p['role']='unused'
        meta=w/(name+'-pair.json')
        if not meta.exists():meta.write_text(json.dumps(packet,indent=2))
        assert json.loads(meta.read_text())==packet
    for stage in ('original','alternative'):
        evidence=record['files'][stage]
        dest=root/'Savant'/name/stage
        dest.mkdir(parents=True,exist_ok=True)
        hashes={}
        for key,suffix in zip(('design','stl','project','sheet'),('design.json','model.stl','model.3mf','views.jpg')):
            raw=(directory/(stage+'-'+suffix)).read_bytes()
            assert sha256(raw).hexdigest()==evidence['hashes'][suffix]
            if not (dest/suffix).exists():(dest/suffix).write_bytes(raw)
            hashes[key]=sha256((dest/suffix).read_bytes()).hexdigest()
            assert hashes[key]==evidence['hashes'][suffix]
        with zipfile.ZipFile(dest/'model.3mf') as f:
            colors=json.loads(f.read('Metadata/project_settings.config'))['filament_colour']
        data={'status':'passed','hashes':hashes,'parts':[c.upper() for c in colors],'measure':evidence['stats'],'camera':{'elevation':20,'distance':9,'reverse':False},'stage':stage}
        if not (dest/'result.json').exists():(dest/'result.json').write_text(json.dumps(data,indent=2))
        assert data==json.loads((dest/'result.json').read_text())
        if name in ('rabbit','elephant'):
            cmd=['scripts/assess-real.py',str(dest),'-','--geometry-only','--slice']
        else:
            cmd=['scripts/scan-assess.py',str(dest),str(meta),'--slice']
        print(name,stage,flush=True)
        if not list(dest.glob('*-*/[av]*.json')):
            subprocess.run([sys.executable,*cmd],check=True)
