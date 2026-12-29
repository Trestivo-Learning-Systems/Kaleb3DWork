"""Assemble the exact artifacts for the evaluated Windows handoff. Run on the QA Mac."""
from pathlib import Path
from hashlib import sha256
import json
from base64 import b64encode
from html import escape

out = Path('output/verification')
load = lambda f: json.loads(Path(f).read_text())
digest = lambda p: sha256(Path(p).read_bytes()).hexdigest()
last = lambda p: Path(Path(p).read_text().strip().splitlines()[-1])
manifest = load(out/'windows.json')
app = manifest['appSha256']
results = {}
folders = {}
history = ['dino4', 'dino5', 'dino6', 'plane2', 'plane2fit']
final = ['dino3','plane3','voyage2','dino3fit','plane3base','shipbase','trace','rounded','shipround','remixround']
for key in final+history:
    log = out/'photo'/(key+'-verification.log') if key in final else Path('.local/v2/e-'+key)
    check = last(log)
    folder = check.parents[1]
    folders[key] = folder
    verification = load(check)
    r = load(folder/'result.json')
    measured = verification['mesh']
    assert r['id'] == key and r['status']=='passed' and digest(folder/'result.json')==verification['receipt']
    assert measured['watertight'] and measured['winding_consistent'] and measured['positive_bodies']==1
    assert verification['slice']['status']=='passed'
    if key in final:
        assert r['hashes']['asar']==app,key
    for name,file in [('design','design.json'),('stl','model.stl'),('sheet','views.jpg'),('project','model.3mf')]:
        assert digest(folder/file) == r['hashes'][name]
    results[key]=dict(
        stage='release' if key in final else 'development',
        evidence=str(check),receipt=verification['receipt'],hashes=r['hashes'],input=r['view'],
        forms=len(load(folder/'design.json').get('sculpt',{}).get('forms',[])),
        balanceMarginMm=r.get('measure',{}).get('balance',{}).get('margin'),
        mesh=measured,slice=verification['slice'],rounded=r.get('rounded'),
        iou={k:v['silhouette_iou'] for k,v in verification['views'].items()})
live=[]
for group, ids in [('v2','dino1 dino2 plane1 dino3 plane2 dino4 dino5 plane3 dino6'),('paint','ship redraw recolor voyage nativeprompt voyage2')]:
    for name in ids.split():
        r=load(Path('.local')/group/(name+'.json'))
        for event in r['events']:
            live.append(dict(case=name,started=r['start'],finish=event.get('reason'),http=event['status'],tokens=event.get('tokens'),received=r.get('reply') is not None))
assert len(live)==15 and sum(c['received'] for c in live)==12
assert '4 detached positive solids' in Path('.local/v2/voyage.log').read_text()
assert all(Path('.local',group,'state').read_text().strip()=='Session closed' for group in ('v2','paint'))
library=last(out/'library.log')
projects=load(library)['result']
assert len(projects)==9 and all(v['native_slice']=='pass' for v in projects.values())
art=load('output/art/result.json')
cpu=load('output/native/result.json')
general=load('output/playwright/results.json')
qa=load('output/qabuddy/results.json')
assert art['status']==cpu['status']==general['status']==qa['status']=='passed'
assert art['asar']==app==cpu['asar']==general['source']['asar']
assert digest(qa['target']['entry'])==app
assert art['forgotOnExit'] and cpu['network']==0 and cpu['persisted'] and cpu['cleared'] and cpu['cancel']
assert art['files']['views']==results['shipbase']['hashes']['sheet']
assert art['files']['redraw']==results['shipbase']['hashes']['front']
assert digest('output/native/gentle.png')==results['remixround']['hashes']['front']
for case in ['ship','redraw','recolor']:
    assert digest('output/art/'+case+'.jpg')==art['files'][case]
receipt = dict(version=manifest['version'],asar=app,windowsExecution=False,printed=False,
                tests={'qaBuddy':len(qa['cases']),'playwright':len(general['tests']),'art':art['status'],'cpu':cpu['status']},
                model='subq-savant-1.5',live=live,prototype='Compact prompt trials and revisions, followed by offline replays of captured results. Credentials absent.',
                rejected={'voyage':'4 separate solids. No geometry deleted. Revised by request.'},
                measurements='Screen-space silhouette intersection over union of exported STL against registered synthetic masks. Back is the reverse front axis. Top is independent. No registered truth for the submarine. Model balance assumes solid uniform material.',
                library=str(library),photos=results)
(out/'photo-sculpt.json').write_text(json.dumps(receipt,indent=2))
print('Version',manifest['version'],'checks',receipt['tests'])
for k in final:
    a=results[k]
    print(k,a['mesh']['triangles'],[round(n*100,1) for n in a['iou'].values()],a['slice']['estimated_time'])
print('Name tag',projects['tag']['estimated_time'])

def tag(file, label):
    f=Path(file)
    assert f.suffix in ('.png','.jpg')
    mime='png' if f.suffix=='.png' else 'jpeg'
    return '<figure><img alt="'+escape(label)+'" src="data:image/'+mime+';base64,'+b64encode(f.read_bytes()).decode()+'"><figcaption>'+escape(label)+'</figcaption></figure>'

def pic(key, label):
    return tag(folders[key]/'views.jpg',label)

def percent(key, side):
    return f"{100*results[key]['iou'][side]:.1f}%"

def table():
    labels=[('dino5','Dinosaur · one angled photo'),('dino6','After a six-view revision'),('rounded','Rounded front outline'),('trace','Front and side outlines'),('dino3','SubQ · front and side'),('dino3fit','After matching the photos'),('dino4','Alternate fuller body'),('plane2','Biplane · first draft'),('plane3','Biplane · revised')]
    return ''.join('<tr><th>'+label+'</th>'+''.join('<td>'+percent(key, side)+'</td>' for side in ['front','right','back','top'])+'</tr>' for key,label in labels)

html="""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
<title>Kaleb’s picture lab</title>
<style>
*{box-sizing:border-box}body{background:#eef6f6;color:#17374b;font:17px/1.55 'Segoe UI',system-ui,sans-serif;margin:0}
main{max-width:1000px;margin:auto;padding:32px 18px 55px}header,section,details{background:white;border:1px solid #dce7e9;border-radius:23px;padding:22px 32px;margin-bottom:22px}
header{background:#103a49;color:white;padding:32px}small{font-weight:700;text-transform:uppercase;letter-spacing:2px;color:#62e6d3}
h1,h2{line-height:1.13;margin:.3em 0}h1{font-size:clamp(30px,5vw,50px)}h2{font-size:28px}
p{max-width:78ch;margin:12px 0 20px}nav,.row{display:flex;flex-wrap:wrap;gap:12px}nav a{color:#0c3e45;background:#baf9ea;border-radius:12px;text-decoration:none;padding:7px 16px;font-weight:700}
.row figure{flex:1 1 185px}figure{padding:7px;border-radius:16px;margin:8px 0 15px;background:#f3f8fb;border:1px solid #dde9ef}img{width:100%;display:block;border-radius:12px}figcaption{font-weight:600;font-size:15px;margin:8px 10px;color:#34546a}
summary{cursor:pointer;font-size:19px;font-weight:700;color:#076861}details details{padding:12px 14px;margin-top:18px}section b{color:#086a63}.tip{background:#ffefce;color:#63451c;border-radius:10px;padding:12px 17px}
table{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;font-size:15px}td,th{padding:9px;text-align:right;border-bottom:1px solid #d8e4e8}th:first-child{text-align:left}tr:nth-child(even){background:#f2f8f9}.wide{overflow:auto}
@media(max-width:620px){main{padding:10px}section,header,details{padding:17px}h2{font-size:24px}.row figure{flex-basis:130px}}
@media print{section{break-inside:avoid}nav{display:none}}
</style></head><body><main><header><small>Kaleb3DWork · AD5X</small><h1>Kaleb’s picture lab</h1>
<p>What happens between a drawing and a real object? Try the three challenges below. You can open each practice draft from <b>Photo</b> without a key.</p>
<nav><a href="#sub">Change a picture</a><a href="#dino">Match the shape</a><a href="#plane">Help it stand</a></nav></header>
<section id="sub"><h2>1. Change one thing</h2><p>Start with an orange research submarine. Ask for purple paint and a yellow lightning bolt. Which features stayed the same? Count the windows.</p><div class="row">"""
html+=tag('output/art/ship.jpg','1 · SubQ drawing')+tag('output/art/redraw.jpg','2 · Edited drawing')+tag('output/native/gentle.png','3 · A local photo-style remix')
html+="""</div><p>SubQ planned the layers. The app drew them. A separate image engine on the computer made the last picture. Even a gentle remix can move a detail.</p>
<p>Choose <b>Photo → Try submarine → Build in 3D</b>. The first draft had a loose fin and two loose parts of the bolt. The app caught them. The revised one below also has a stand.</p>"""
html+=pic('shipbase','Joined, then balanced · front, right, back, left, top and angled')
html+="""<details><summary>What can you make with one picture offline?</summary><p>Choose Draft from photo, then Round this outline offline. You pick the depth. Both faces bulge out. Try Fill holes when a shiny spot looks like a hole. Leave it off for a real opening.</p>"""
html+=pic('remixround','The local remix as one rounded outline. Notice the missing painted details.')
html+="""</details></section><section id="dino"><h2>2. Where does the tail go?</h2><p>Try the dinosaur. Study the first picture. Guess how far its nose sticks out. Does the second picture change your mind?</p><div class="row">"""
html+=tag('src/sculpt/examples/dino3-front.jpg','Front')+tag('src/sculpt/examples/dino3-right.jpg','Right side')+tag('output/art/recolor.jpg','A separate color experiment')
html+="""</div><p>In <b>Try dinosaur</b>, choose <b>Build in 3D → Compare photo → Match my photos</b>. Switch between the original and the suggestion. Keep the version you like best. Check the feet and eyes too.</p>"""
html+=pic('dino3fit','Two pictures and an editable SubQ model after local fitting')
html+="""<details><summary>Compare two ways to build without AI</summary><p>Trace one outline and choose the thickness, or provide a right-side view to guide it. Compare the shape from above. A closer outline can still hide a wrong shape.</p>"""
html+=pic('rounded','One picture · chosen depth and filled highlights')+pic('trace','Two pictures · only the material inside both outlines')
html+="""</details></section><section id="plane"><h2>3. Can it stand on its own?</h2><p>Choose <b>Try biplane → Build in 3D → Check my model</b>. The first draft faces the wrong way. A revision fixes that, but it could still tip. Try a display base, then check again.</p>"""
html+=pic('plane3base','Revised biplane with an editable stand')
html+="""<p class="tip">A balance estimate assumes solid plastic. Your actual print has layers, walls and infill. Check the supports and filament preview with a grown-up. Try the name tag first. The colorful examples can take most of a day.</p></section>
<details><summary>For grown-ups · How the shapes were tested</summary><p>These are reference objects rendered with known camera positions. A higher percentage means more overlap between the reference outline and the exported 3D model. The back repeats the front axis. The top gives a separate test of hidden shape.</p>
<div class="wide"><table><thead><tr><th>Test</th><th>Front</th><th>Right</th><th>Back</th><th>Top</th></tr></thead><tbody>"""
html+=table()
html+="""</tbody></table></div><p>Notice how the fuller dinosaur gained a little at the front while losing detail from the top. The submarine came from an illustration, so there is no known hidden shape to score. The three color projects in the ZIP include the selected improvements. Stands change the outline and are excluded from the comparison.</p>
<p>Flash Studio on macOS sliced the supplied projects for an AD5X with a 0.4 mm nozzle. These checks cover digital files and estimated balance. Windows execution, print quality, strength and real spool mapping still need checking on the family setup.</p></details><footer>Kaleb’s 3D Workbench """+escape(manifest['version'])+""" · Local photo engine powered by Stability AI · This guide is offline.</footer></main></body></html>"""
assert '/Users/' not in html and 'https://' not in html
(out/'gallery.html').write_text(html,encoding='utf-8')
