"""Verify the current scan engine still produces the previously assessed geometry."""
from pathlib import Path
from hashlib import sha256
import json,zipfile,sys
def members(file):
    with zipfile.ZipFile(file) as z:
        assert z.testzip() is None
        return {name:sha256(z.read(name)).hexdigest() for name in z.namelist()}
def read(p):return json.loads(p.read_text())
def digest(p):return sha256(p.read_bytes()).hexdigest()
study=read(Path('output/verification/scan-results.json'))
first=Path(study['root'])
replay=Path(sys.argv[1]).resolve()
assert first!=replay
results={}
for item in [*study['scans'],'dino']:
    old=(first/'Practice' if item=='dino' else first)/item
    new=replay/item
    a,b=(read(folder/'result.json') for folder in (old,new))
    assert a['status']==b['status']=='passed'
    for field in ('camera','dimensions','source','fit_scores_by_input_angle','prepared_photos','parts'):
        assert a[field]==b[field],(item,field)
    for key,name in [('stl','model.stl'),('sheet','views.jpg'),('design','design.json')]:
        assert digest(old/name)==a['hashes'][key]==b['hashes'][key]==digest(new/name),(item,key)
    for folder,r in [(old,a),(new,b)]:
        assert digest(folder/'model.3mf')==r['hashes']['project']
    assert members(old/'model.3mf')==members(new/'model.3mf'),item
    results[item]={'receipt':str(new/'result.json'),'original':str(old/'result.json'),'stl':a['hashes']['stl'],'sheet':a['hashes']['sheet'],'members':members(new/'model.3mf')}
    print(item,'same STL, sheet, source, camera, scores and 3MF contents')
data=dict(version=read(Path('package.json'))['version'],inputs='Compared two archived builds from the Mac study. The new support metadata is tested separately. Desktop checks separately exercise the packaged duck and practice dinosaur.',results=results)
Path('output/verification/scan-parity.json').write_text(json.dumps(data,indent=2))
