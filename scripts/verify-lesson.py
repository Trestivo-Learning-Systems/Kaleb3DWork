"""Match the lesson's saved replies and Mac import to the packaged Windows replay."""
from pathlib import Path
import json, hashlib, zipfile, sys

def read(p):
    return json.loads(Path(p).read_text())

def digest(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def content(p):
    with zipfile.ZipFile(p) as z:
        assert not z.testzip()
        return {k:hashlib.sha256(z.read(k)).hexdigest() for k in z.namelist()}

out=Path('output/verification')
session=Path(sys.argv[1]).resolve()
variant=session.parents[1]
assert variant==Path('../../3D Models/Kaleb3DWork/SubQ Submarine Lesson').resolve()
base=Path('../Marketing/kaleb3dwork-tutorials/lessons/subq')
cap=read(base/'captures.json')
media=read(out/'tutorial-media.json')['subq']
assert digest(base/'captures.json')==media['captures'] and digest(base/'timeline.json')==media['timeline']
lesson=read('src/tutorials/lessons.json')[-1]
assert lesson['id']=='subq' and len(lesson['steps'])==len(cap['shots'])==31
assert [c['title'] for c in lesson['chapters']]==['Draw','Edit','Build','Inspect','Refine','Flash Studio']
assert [digest(Path('tests/scenes')/(name+'.json')) for name in ('ship','redraw','loose','joined')]==cap['fixtures']
assert [s['images'] for s in cap['steps']]==[0,1,1,1] and cap['steps'][1]['edit'] and cap['steps'][3]['repair']
original=Path(read(session/'opened.json')['file'])
assert original.parent.parent.parent==session and digest(original)==cap['sha256']
filmed=session/'override-test'/'Exploration Submarine - Support.3mf'
config='Metadata/project_settings.config'
a,b=content(original),content(filmed)
assert set(a)==set(b) and [k for k in a if a[k]!=b[k]]==[config]
with zipfile.ZipFile(original) as orig, zipfile.ZipFile(filmed) as fixed:
    old=json.loads(orig.read(config))
    current=json.loads(fixed.read(config))
    old['different_settings_to_system'][0]='brim_type;enable_prime_tower;enable_support;support_type'
    assert old==current
    assert current['enable_support']=='1' and current['support_type']=='tree(auto)'
    assert current['printer_model']=='Flashforge AD5X' and current['nozzle_diameter']==['0.4']
stills={}
for shots in cap['shots'].values():
    for shot in shots:
        file=shot['file']
        assert digest(base/'public/screens'/file)==shot['sha256']
        if shot.get('native'):
            assert digest(filmed.parent/file.removeprefix('flash-'))==shot['sha256']
            stills[file]=shot['sha256']
assert len(stills)==4
art=read('output/art/result.json')
win=read(out/'windows.json')
proof=read(out/'photo-sculpt.json')
assert win['version']==read('package.json')['version']==proof['version']
assert art['status']=='passed' and art['asar']==proof['asar']==win['appSha256']
assert art['files']['ship']==cap['first'] and art['files']['redraw']==cap['edited']
assert art['files']['views']==cap['withBase']
test=proof['photos']['shipbase']
folder=Path(test['evidence']).parents[1]
assert test['slice']['status']=='passed' and test['mesh']['positive_bodies']==1 and test['balanceMarginMm']>1
assert digest(folder/'views.jpg')==cap['withBase']
assert b==content(folder/'desktop.3mf')==content(folder/'model.3mf')
prefix='Kaleb3DWork - SubQ Submarine Lesson - AD5X 0.4 mm R'
rev=1
while (variant/(prefix+str(rev)+'.3mf')).exists() and digest(variant/(prefix+str(rev)+'.3mf'))!=test['hashes']['project']:
    rev+=1
files={}
for name,ext,key in [('design.json',' - Design.json','design'),('model.stl','.stl','stl'),('model.3mf','.3mf','project'),('views.jpg',' - Six Views.jpg','sheet')]:
    src=folder/name
    assert digest(src)==test['hashes'][key]
    target=variant/(prefix+str(rev)+ext)
    if not target.exists():
        with target.open('xb') as f: f.write(src.read_bytes())
    assert digest(target)==digest(src)
    files[target.name]=digest(src)
report=dict(version=win['version'],asar=win['appSha256'],session=str(session),media=media,chapters=lesson['chapters'],
            fixtures=cap['fixtures'],inputs=cap['steps'],orange=cap['first'],purple=cap['edited'],sheet=cap['withBase'],
            original=digest(original),profileTest=digest(filmed),files=files,folder=str(variant),project=test['hashes']['project'],
            importEvidence=stills,native=cap['flash'],members=b,verification=test['evidence'],
            comparison='The only correction to the original import was the process override list. All decompressed 3MF members match the corrected Mac import, desktop export and practice model.',
            acceptance='No print or Windows runtime test. The Mac launch used an isolated local profile and recording adapter.')
(out/'lesson-handoff.json').write_text(json.dumps(report,indent=2))
print('All four replies, both pictures, final sheet, 31 scenes, native screenshots and every exported member match.')
