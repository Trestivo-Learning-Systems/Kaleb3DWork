"""Keep the family practice projects with exact source and verification references."""
from pathlib import Path
import json,hashlib,zipfile
load = lambda p: json.loads(Path(p).read_text())
digest = lambda b: hashlib.sha256(b).hexdigest()
out=Path('output/verification')
proof=load(out/'photo-sculpt.json')
transfer=load(out/'transfer.json')
variant=Path('../../3D Models/Kaleb3DWork/Photo Sculpt V2').resolve()
items={}
def members(file):
    with zipfile.ZipFile(file) as z:
        return {name:digest(z.read(name)) for name in z.namelist()}
with zipfile.ZipFile(Path('release')/transfer['archive']) as z:
    for key,label in [('dino3fit','Dinosaur'), ('plane3base','Biplane with base'), ('shipbase','Submarine with base')]:
        spec=proof['photos'][key]
        original=Path(spec['evidence']).parents[1]
        assert original.parent == variant/'Working'
        desktop=Path((out/'photo'/(key+'.log')).read_text().splitlines()[0])
        replay=load(desktop/'result.json')
        assert replay['status']=='passed' and replay['exportParity'] and replay['hashes']['asar']==proof['asar']
        assert members(desktop/'desktop.3mf')==members(original/'model.3mf')
        assert digest((desktop/'desktop.stl').read_bytes())==spec['hashes']['stl']
        assert digest(z.read('Practice models/'+label+'.3mf'))==spec['hashes']['project']
        rev=8
        while True:
            stamp='Kaleb3DWork - Photo Sculpt V2 - '+label+' R'+str(rev)
            if all(not (variant/(stamp+suffix)).exists() or digest((variant/(stamp+suffix)).read_bytes())==spec['hashes'][field] for suffix,field in [(' - Design.json','design'),('.stl','stl'),('.3mf','project'),(' - Six Views.jpg','sheet')]):break
            rev+=1
        items[label]={'desktop':str(desktop/'result.json'),'verification':spec['evidence'],'shared3MF':spec['hashes']['project'],'desktop3MF':replay['hashes']['desktopProject'],'members':replay['contents'],'files':{}}
        for src,suffix,field in [('design.json',' - Design.json','design'),('model.stl','.stl','stl'),('model.3mf','.3mf','project'),('views.jpg',' - Six Views.jpg','sheet')]:
            data=(original/src).read_bytes()
            assert digest(data)==spec['hashes'][field]
            path=variant/(stamp+suffix)
            if not path.exists():
                with path.open('xb') as f: f.write(data)
            assert digest(path.read_bytes())==spec['hashes'][field]
            items[label]['files'][path.name]=spec['hashes'][field]
report={'version':proof['version'],'asar':proof['asar'],'archive':transfer['sha256'],'directory':str(variant),'checks':'Desktop export matches every decompressed 3MF member, settings file, color, STL byte and transfer project. ZIP timestamps may differ.','items':items}
data=json.dumps(report,indent=2)
(out/'parity.json').write_text(data)
rev=1
while True:
    path=variant/'Working'/('Hand-off '+proof['version']+' R'+str(rev)+'.json')
    if not path.exists() or path.read_text()==data:break
    rev+=1
if not path.exists():
    with path.open('x') as f: f.write(data)
assert path.read_text()==data
print(variant)
