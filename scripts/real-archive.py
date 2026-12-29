"""Publish hash-checked studies without overwriting a previous model revision."""
import json, hashlib, sys
from pathlib import Path

root=Path(sys.argv[1]).resolve()
library=root.parent.parent
assert library.name=='Real Photo V3' and root.parent.name=='Working'
out=Path('output/verification')
read=lambda p:json.loads(Path(p).read_text())
digest=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
manifest=read(out/'windows.json')
ui=read('output/real/result.json')
assert ui['status']=='passed' and ui['asarSha256']==manifest['appSha256']
assert ui['cancel']['stoppedBeforeNextReview']
calls=read(out/'real-calls.json')
log={item['id']:item for item in calls}
report={'version':manifest['version'],'asar':manifest['appSha256'],'root':str(root),
        'liveRequests':len(log),'truncated':sum(item['finish']=='length' for item in calls),
        'reportSHA256':digest(out/'real-photos.html'),'execution':'Recorded SubQ replies replayed through source with real WebGL mesh sheets. Separate packaged UI replay. Native slices on macOS. Nothing printed.',
        'cases':{}}
def publish(src,dest):
    if not dest.exists():
        with dest.open('xb') as f: f.write(src.read_bytes())
    assert digest(src)==digest(dest)
for key,label in [('lamp','Reading Lamp'),('chair','Armchair'),('swivel','Swivel Chair')]:
    summary=read(root/key/'summary.json')
    assert summary['appArchive']==report['asar'] and summary['version']==manifest['version']
    assert len(summary['replies'])==summary['calls']==3
    assert all(r['sha256']==log[r['id']].get('replySHA256') and (r['sha256'] or r['id']=='swivel-x2' and log[r['id']]['finish']=='length') for r in summary['replies'])
    assert all(item['recorded']==item['replay'] for item in summary['sheets'])
    entry={'label':label,'workflow':summary}
    for stage in ['original','final']:
        folder=root/key/stage
        v=sorted(folder.glob('verification-*/verification.json'))[-1]
        evidence=read(v)
        receipt=read(folder/'result.json')
        assert evidence['run_receipt_sha256']==digest(folder/'result.json') and receipt['hashes']==evidence['artifact_sha256']
        g=evidence['geometry']
        assert g['positive_bodies']==1 and g['watertight'] and g['winding_consistent']
        assert evidence['slice']['status']=='passed'
        assert digest(v.parent/'plate_1.gcode')==evidence['slice']['gcode_sha256']
        assert len(evidence['view_scores'])==6 and evidence['held_out_summary']['views']==4
        scores={k:x['silhouette_iou'] for k,x in evidence['view_scores'].items()}
        entry[stage]={'receipt':str(v),'hashes':receipt['hashes'],'scores':scores,
              'heldOut':evidence['held_out_summary']['mean_iou'],'mean':sum(scores.values())/6,
              'contact':receipt['measure']['footprint'],'balance':(receipt['measure']['balance'] or {}).get('margin'),
              'slice':evidence['slice']['estimated_time'],'triangles':g['triangles']}
    rev=1
    while True:
        base='Kaleb3DWork - Real Photo V3 - '+label+' R'+str(rev)
        paths={'project':('model.3mf','.3mf'),'stl':('model.stl','.stl'),'sheet':('views.jpg',' - Six Views.jpg'),'design':('design.json',' - Design.json')}
        if all(not (library/(base+s)).exists() or digest(library/(base+s))==receipt['hashes'][k] for k,(_,s) in paths.items()): break
        rev+=1
    for k,(src,ext) in paths.items():
        assert digest(folder/src)==receipt['hashes'][k]
        publish(folder/src,library/(base+ext))
    entry['name']=base
    report['cases'][key]=entry
    print(key,[(round(entry[s]['mean'],4),entry[s]['heldOut'],entry[s]['balance'],entry[s]['slice']) for s in ('original','final')])
for metric in ['mean','heldOut']:
    report[metric]=[sum(item[s][metric] for item in report['cases'].values())/3 for s in ('original','final')]
report['changes']={key:{a:round(n-item['original']['scores'][a],5) for a,n in item['final']['scores'].items()} for key,item in report['cases'].items()}
print(report['mean'],report['heldOut'],report['changes'])
(out/'real-results.json').write_text(json.dumps(report,indent=2))
publish(out/'real-results.json',root/'study.json')
publish(out/'real-photos.html',root/'Real photos.html')
publish(root.parent/'Benchmarks/SetA/LICENSE-CC-BY-4.0.txt',library/'LICENSE-CC-BY-4.0.txt')
