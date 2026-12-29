"""Dev-only. Resolve installed, unmodified Flash Studio system presets using the
family modeling toolkit's inheritance reader. No personal profiles or device data.
Run with the model library's Python when intentionally updating the snapshots.
"""
import hashlib
import json
import os
import sys
from pathlib import Path

root = Path.home() / 'Documents/3D Models/Modeling Toolkit/Reference Guided V1/Working'
sys.path.insert(0, str(root))
import x2d

# Reuse only the inheritance/include walker. Never use the X2D settings or writer.
cli = Path(os.environ.get('KALEB_FLASH_CLI', '/Applications/Flash Studio.app/Contents/MacOS/Flash Studio'))
x2d.BBL = cli.parent.parent / 'Resources/profiles/Flashforge'
excluded = x2d.META | {
    'compatible_printers', 'compatible_printers_condition', 'compatible_prints',
    'compatible_prints_condition', 'default_filament_profile', 'default_print_profile',
}


def settings(raw):
    profile = {k: v for k, v in raw.items() if k not in excluded}
    for k, v in profile.items():
        assert all(x not in str(v) for x in ['/Users/', 'http:', 'https:', 'password=', 'api_key']), k
    return profile


presets = {
    'machine': 'Flashforge AD5X 0.4 nozzle',
    'filament': 'Flashforge PLA Basic @FF AD5X',
    'process': '0.20mm Standard @FF AD5X',
}
out = {key: settings(x2d.profile(key, name)) for key, name in presets.items()}
out['topMaterials'] = {}
for material, name in {
    'PLA': presets['filament'],
    'PETG': 'Flashforge PETG Pro @FF AD5X',
    'TPU': 'Flashforge TPU 95A @FF AD5X',
}.items():
    raw = x2d.profile('filament', name)
    assert raw['compatible_printers'] == [presets['machine']]
    assert raw['filament_type'] == [material]
    out['topMaterials'][material] = {
        'id': raw['filament_id'],
        'settings': None if material == 'PLA' else settings(raw),
    }

snapshot = Path(__file__).resolve().parent.parent / 'src/ad5x-profile.json'
snapshot.write_text(json.dumps(out, sort_keys=True, indent=2) + '\n')
print(snapshot.name, hashlib.sha256(snapshot.read_bytes()).hexdigest())
