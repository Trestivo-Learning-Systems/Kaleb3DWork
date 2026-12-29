"""Local study report. Research photos, responses and meshes stay outside the Windows kit."""
from pathlib import Path
from hashlib import sha256
from statistics import mean
from html import escape
from base64 import b64encode
import json,sys,shutil
from io import BytesIO
from PIL import Image
root=Path(sys.argv[1]).resolve()
w=root.parent
assert w.name=='Working' and w.parent.name=='Photo Scan V4'
out=Path('output/verification')
read=lambda f: json.loads(Path(f).read_text())
digest=lambda f:sha256(Path(f).read_bytes()).hexdigest()
pct=lambda score:f'{100*score:.1f}%'
def image(f,caption,limit=650):
    data=BytesIO()
    with Image.open(f) as img:
        img.thumbnail((limit,limit))
        img.convert('RGB').save(data,'JPEG',quality=91)
    return f'<figure><img loading="lazy" alt="{escape(caption)}" src="data:image/jpeg;base64,{b64encode(data.getvalue()).decode()}"><figcaption>{escape(caption)}</figcaption></figure>'
def evidence(d):
    p=next(d.glob('scan-*/assessment.json'),None) or next(d.glob('verification-*/verification.json'))
    r=read(p)
    assert r['run_receipt_sha256']==digest(d/'result.json')
    for key,name in [('sheet','views.jpg'),('stl','model.stl'),('project','model.3mf'),('design','design.json')]:
        assert digest(d/name)==r['artifact_sha256'][key]
    assert r['geometry']['watertight'] and r['geometry']['winding_consistent'] and r['geometry']['positive_bodies']==1
    assert r['slice']['status']=='passed' and r['slice']['gcode_sha256']==digest(p.parent/'plate_1.gcode')
    return p,r
def assign(data,path):
    if not path.exists():path.write_bytes(data)
    assert path.read_bytes()==data,str(path)
def copy_model(d,title):
    r=read(d/'result.json')
    base='Kaleb3DWork - Photo Scan V4 - '+title+' R1'
    for ext in ['.3mf','.stl']:
        assign((d/('model'+ext)).read_bytes(),w.parent/(base+ext))
    assign((d/'views.jpg').read_bytes(),w.parent/(base+' - Six views.jpg'))
    # Native recipe plus links to the frozen, verified local capture set and settings.
    recipe=dict(design=read(d/'design.json'),run=str(d),receiptSHA256=digest(d/'result.json'),camera=r.get('camera'),source=r.get('source'))
    assign(json.dumps(recipe,indent=2).encode(),w.parent/(base+' - Recipe.json'))
    return base
names={'cat':'Waving cat','bear':'Red bear','duck':'Rubber duck','ceramic-cat':'Resting cat','car-s10':'Race car','boat':'Tugboat','fire':'Fire engine','ceramic-dog':'Sitting dog','frog':'Frog','truck':'Orange truck'}
windows=read(out/'windows.json')
run=read('output/scan/result.json')
assert run['status']=='passed' and run['asarSha256']==windows['appSha256']
report={'version':windows['version'],'asar':windows['appSha256'],'root':str(root),'scans':{},'drafts':{},'live':[]}
calls=Path('.local/round4')
assert (calls/'state').read_text().strip()=='Session closed'
for f in sorted(calls.glob('*.json')):
    j=read(f)
    assert len(j['events'])==1 and j['reply']
    report['live'].append(dict(id=f.stem,started=j['start'],**j['events'][0]))
assert len(report['live'])==12 and all(i['reason']=='stop' and i['status']==200 for i in report['live'])
scores=[];sections=[];rows=[];pair=[]
for key,title in names.items():
    d=root/key
    p,r=evidence(d)
    receipt=read(d/'result.json')
    assert digest(w/(key+'.json'))==r['source']['metadata_sha256']==receipt['source']['packet_sha256']
    for i,sha in enumerate(receipt['prepared_photos']):assert digest(d/f'photo-{i+1}.jpg')==sha
    views=sorted([x for x in r['views'].values() if x['role']=='unseen'],key=lambda x:x['angle_degrees'])
    assert len(views)==(18 if key.startswith('ceramic') else 12)
    for x in views:assert digest(p.parent/x['overlay'])==x['overlay_sha256'] and digest(w/x['source_relative_path'])==x['source_sha256']
    summary=r['summary']['unseen']
    worst=min(views,key=lambda x:x['silhouette_iou'])
    scores.extend(x['silhouette_iou'] for x in views)
    report['scans'][key]=info=dict(name=title,evidence=str(p),evidenceSHA256=digest(p),summary=r['summary'],project=copy_model(d,title),camera=receipt['camera'])
    rows.append(f"""<tr><td><a href="#{key}">{title}</a></td><td>{pct(r['summary']['input']['mean_iou'])}</td><td><b>{pct(summary['mean_iou'])}</b></td><td>{pct(summary['minimum_iou'])}</td><td>{summary['over_90_percent']} / {len(views)}</td></tr>""")
    sec=f'<article id="{key}"><a href="#results" class="up">All results ↑</a><h2>{title}</h2><p>{len(views)} input views · {len(views)} separate test views · {pct(summary["mean_iou"])} test mean</p>'
    sec+='<div class="trio">'+image(d/'photo-1.jpg','Starting picture')+image(d/'views.jpg','Actual solid from six directions',1120)+image(p.parent/worst['overlay'],f'Weakest test · {worst["angle_degrees"]:g}° · {pct(worst["silhouette_iou"])}')+'</div>'
    if key.startswith('ceramic-'):
        advice=read(d/'review.json')
        assert advice['sheet']==receipt['hashes']['sheet'] and advice['reply']
        sec+='<p class="tip"><b>SubQ review</b> · '+escape(advice['reply'])+'</p>'
        gt=w/'Tohoku/independent-reference'/(key[8:]+'-comparison')/'comparison.json'
        surface=read(gt)
        assert surface['source_hashes']['candidate_stl_sha256']==digest(d/'model.stl')
        dist=surface['surface_distance']['bidirectional_mean_reference_span_fraction']
        report['scans'][key]['surface']={'evidence':str(gt),'evidenceSHA256':digest(gt),'meanDistanceReferenceSpan':dist}
        aligned=gt.parent/surface['preview']['file']
        assert digest(aligned)==surface['preview']['sha256']
        sec+='<details><summary>Independent 3D comparison · mean surface gap '+pct(dist)+' of reference span</summary><p>After the model was fixed, the comparison aligned the measured mesh using a single overall scale and rigid pose. It sampled 32,000 points on each surface and averaged nearest sample distances in both directions. The object’s physical dimensions remain unknown. Large errors can hide behind a small average.</p>'+image(aligned,'Shape alignment in three directions',1400)+'</details>'
    if key=='car-s10':sec+='<p>Border warning at the default setting. The same photos worked after reducing outline sensitivity to 10. Three rejected attempts are preserved.</p>'
    if key=='truck':sec+='<p>The dark tires and bumper blend with the dark background. A bright matte surface should give a clearer outline.</p>'
    sec+='<details><summary>Inspect every test angle</summary><div class="all">'
    for x in views:
        sec+='<div>'+image(w/x['source_relative_path'],f'{x["angle_degrees"]:g}° · photo',290)+image(p.parent/x['overlay'],pct(x['silhouette_iou'])+' overlap',290)+'</div>'
    sec+='</div></details>'
    if key in ('cat','frog','fire'):
        values=[];strip=''
        for variant,label in [('original','First draft'),('alternative','Review option')]:
            folder=root/'Savant'/key/variant
            file,record=evidence(folder)
            score=record['summary']['unseen']['mean_iou']
            assert [x['source_sha256'] for x in record['views'].values() if x['role']=='unseen']==[x['source_sha256'] for x in views]
            values.append(score)
            report['drafts'][key+'-'+variant]=dict(evidence=str(file),sha256=digest(file),mean=score)
            strip+=image(folder/'views.jpg',label+' · '+pct(score),850)
        pair.append(values+[summary['mean_iou']])
        sec+='<details><summary>Compare the two-photo SubQ drafts</summary><div class="split">'+strip+'</div><p>Both versions used the front and right pictures. The review option required a human choice. Scores use the same independent test angles as the spin.</p></details>'
    sections.append(sec+'</article>')
report['aggregate']=agg=dict(testViews=len(scores),mean=mean(scores),over90=sum(i>.9 for i in scores),above90Subjects=sum(v['summary']['unseen']['mean_iou']>.9 for v in report['scans'].values()),meanBySubject=mean(v['summary']['unseen']['mean_iou'] for v in report['scans'].values()),paired=[mean(x) for x in zip(*pair)])
body="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Photo spin · Kaleb3DWork</title>
<style>*{box-sizing:border-box}body{margin:auto;padding:28px 16px 80px;max-width:1140px;background:#eef4f8;color:#15334a;font:16px/1.52 system-ui}header,article,section{background:white;padding:clamp(15px,3vw,34px);border-radius:21px;margin-bottom:18px}header{background:#102f47;color:white}header b{color:#7af5d6}h1,h2,p{margin:0 0 12px}h1{font-size:clamp(30px,4vw,52px);line-height:1.2}h2{line-height:1.22}p{max-width:81ch}a,summary{font-weight:650;color:#096565}summary{cursor:pointer;padding:13px 0}details{border-top:1px solid #e0ebef;margin-top:12px}figure{margin:0;text-align:center}img{max-width:100%;max-height:580px;border-radius:12px}figcaption{font-size:14px;color:#4e687c;margin:4px 0 12px}.trio,.all,.split{display:grid;gap:12px;align-items:center}.trio{grid-template-columns:1fr 2.5fr 1.2fr}.all{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}.split{grid-template-columns:1fr 1fr}.all>div,.tip{border-radius:12px;padding:12px;background:#f1f8f9}.up{float:right;font-size:14px}table{width:100%;border-collapse:collapse;text-align:right;font-variant-numeric:tabular-nums}td,th{border-bottom:1px solid #dbe7ed;padding:8px 6px}td:first-child,th:first-child{text-align:left}th{font-size:14px}small{color:#adccde}article{scroll-margin-top:14px}@media(max-width:660px){.trio,.split{grid-template-columns:1fr}.trio img{max-height:280px}td,th{font-size:12px;padding:5px 3px}.up{float:none}}</style>
<header><small>KALEB3DWORK &nbsp; / &nbsp; PHOTO SPIN &nbsp; / &nbsp; PRIVATE STUDY</small>"""
body+=f"""<h1>{pct(agg['mean'])} mean outline overlap</h1><p><b>{agg['over90']} of {len(scores)} held-back photos</b> and <b>{agg['above90Subjects']} of 10 object averages</b> exceeded 90%. Each image counts equally. Giving each object equal weight gives {pct(agg['meanBySubject'])}.</p><p>An outline does not measure hidden surfaces, small details, color, strength or real dimensions. The shapes are experiments. All ten scans passed the mesh checks and sliced in Flash Studio for the AD5X on macOS. None was printed.</p></header>
<section id="results"><h2>Pick an object</h2><p>The scanner saw every other angle in each test ring. Each row links to the actual mesh, the weakest angle and every held-back comparison.</p><table><thead><tr><th>Subject</th><th>Input</th><th>Test mean</th><th>Lowest</th><th>Over 90%</th></tr></thead><tbody>{''.join(rows)}</tbody></table><p style="margin-top:16px"><b style="color:#147766">Teal</b> shows agreement. <b style="color:#b12b67">Pink</b> shows missing shape. <b style="color:#385aa9">Blue</b> shows extra shape.</p>
<p>On the same waving cat, fire engine and frog, the two-view drafts averaged {pct(agg['paired'][0])}. SubQ’s review options reached {pct(agg['paired'][1])}. Twelve local input views reached {pct(agg['paired'][2])}. These methods have different amounts of visual information.</p>
<details><summary>How the test worked</summary><p>Eight Columbia toys used 12 views at 30° intervals and 12 tests offset by 15°. Two Tohoku figurines used 18 input views and 18 tests offset by 10°. Source images were catalogued in advance. Test images never entered the reconstruction, camera fitting, provider request or candidate selection. Only the input masks drove the global shape adjustment.</p><p>The evaluator renders the final STL with the recorded camera and uses a separate segmentation method. Each projected silhouette and reference is centered and uniformly scaled on a 512 px square. Intersection divided by union measures the shared area. Tight crops, reflection, estimated camera angles and low resolution add uncertainty. This study uses controlled backgrounds. Ordinary single pictures have much less information.</p></details></section>"""
body+=''.join(sections)+'<section><h2>Wild animals · one photo each</h2><p>SubQ proposed editable parts and reviewed six actual renderings. Both alternatives remained optional. These photos have no corresponding hidden views. Neither example enters the score.</p>'
for name,credit in [('rabbit','Rabbit in Montana · Larry D. Moore, 2008 · CC BY 4.0'),('elephant','African Bush Elephant · Muhammad Mahdi Karim')]:
    item=read(w/'Savant'/name/'receipt.json')
    body+='<h2>'+name.title()+'</h2><div class="trio">'+image(w/'Wildlife'/(name+'-input.jpg'),credit)
    for version,label in [('original','First shape'),('alternative','Review option')]:
        d=root/'Savant'/name/version
        p,r=evidence(d)
        report['drafts'][name+'-'+version]=dict(evidence=str(p),sha256=digest(p))
        body+=image(d/'views.jpg',label+' · sliced on Mac',900)
    body+='</div><p class="tip">'+escape(item['notes'][-1]['detail'])+'</p>'
body+='''</section><section><h2>Source credits</h2><p>S. A. Nene, S. K. Nayar and H. Murase, <a href="https://www.cs.columbia.edu/CAVE/software/softlib/coil-100.php">Columbia COIL-100</a>, CUCS-006-96, 1996. <a href="https://www.aoki.ecei.tohoku.ac.jp/mvs/">Tohoku University multi-view stereo</a>, S. Sakai et al. <a href="https://commons.wikimedia.org/wiki/File:Rabbit_in_montana.jpg">Rabbit photograph</a> by Larry D. Moore, resized, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. <a href="https://commons.wikimedia.org/wiki/File:African_Bush_Elephant.jpg">Elephant photograph</a> by Muhammad Mahdi Karim, resized. Local comparison only. These research assets are excluded from the Windows transfer.</p></section></html>'''
path=w.parent/'Photo spin review R1.html'
assign(body.encode(),path)
report['report']=str(path)
report['reportSHA256']=digest(path)
report['practice']=str(root/'Practice/dino.json')
report['practiceSha256']=digest(report['practice'])
evidence(root/'Practice/dino')
(out/'scan-results.json').write_text(json.dumps(report,indent=2))
print(path,agg)
