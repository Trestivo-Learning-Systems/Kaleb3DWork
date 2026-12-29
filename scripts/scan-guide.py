from pathlib import Path
from hashlib import sha256
from base64 import b64encode
import json
report=json.loads(Path('output/verification/scan-results.json').read_text())
p=Path(report['practice'])
assert sha256(p.read_bytes()).hexdigest()==report['practiceSha256']
packet=json.loads(p.read_text())
files=[]
lab=Path('release/Spin practice')
lab.mkdir(exist_ok=True)
for i,item in enumerate(packet['photos']):
    assert item['file']==f'Dino {i+1:02}.png'
    b=(p.parent/item['file']).read_bytes()
    assert sha256(b).hexdigest()==item['sha256']
    target=lab/item['file']
    if not target.exists():target.write_bytes(b)
    assert target.read_bytes()==b
    files.append('data:image/png;base64,'+b64encode(b).decode())
assert len(files)==12
project=p.parent/'dino'
r=json.loads((project/'result.json').read_text())
sheet=(project/'views.jpg').read_bytes()
assert sha256(sheet).hexdigest()==r['hashes']['sheet']
files.append('data:image/jpeg;base64,'+b64encode(sheet).decode())
Path('release/Spin practice.html').write_text(Path('scripts/spin-practice.template.html').read_text().replace('__DINO_IMAGES__',json.dumps(files)))
