"""Dev-only. Resolve installed, unmodified Flash Studio system presets using the
family modeling toolkit's inheritance reader. No personal profiles or device data.
Run with the model library's Python when intentionally updating the snapshots.
"""
import json,sys,hashlib
from pathlib import Path
root=Path.home()/'Documents/3D Models/Modeling Toolkit/Reference Guided V1/Working'
sys.path.insert(0,str(root))
import x2d
# Reuse only the inheritance/include walker. Never use the X2D settings or writer.
x2d.BBL=Path('/Applications/Flash Studio.app/Contents/Resources/profiles/Flashforge')
presets={'machine':'Flashforge AD5X 0.4 nozzle','filament':'Flashforge PLA Basic @FF AD5X','process':'0.20mm Standard @FF AD5X'}
out={}
for key, name in presets.items():
    raw=x2d.profile(key,name)
    out[key]={k:v for k,v in raw.items() if k not in x2d.META|{'compatible_printers','compatible_printers_condition','compatible_prints','compatible_prints_condition','default_filament_profile','default_print_profile'}}
    for k,v in out[key].items():
        assert all(x not in str(v) for x in ['/Users/','http:','https:','password=','api_key']), k
snapshot=Path(__file__).resolve().parent.parent/'src/ad5x-profile.json'
snapshot.write_text(json.dumps(out,sort_keys=True,indent=2)+'\n')
print(snapshot.name,hashlib.sha256(snapshot.read_bytes()).hexdigest())
