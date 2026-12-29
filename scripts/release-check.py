"""Check the release links, checksums, file list and offline study package."""
from pathlib import Path
from tutorial_guide import check_guide
from urllib.parse import unquote
import hashlib,json,re,zipfile,io
read=lambda f:json.loads(Path(f).read_text())
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
check_guide(release=True)
v=read('package.json')['version']
out=Path('output/verification')
win=read(out/'windows.json')
transfer=read(out/'transfer.json')
study=read(out/'real-results.json')
assert v==win['version']==study['version']
assert win['rendererPreflight']=={'windowsLibrary':True,'rejectedDamagedNotice':True}
assert win['appSha256']==study['asar']==read('output/real/result.json')['asarSha256']==read(out/'parity.json')['asar']
assert read(out/'parity.json')['archive']==transfer['sha256']
assert read('output/real/result.json')['cancel']['stoppedBeforeNextReview']
assert read('output/qabuddy/results.json')['status']=='passed'
buddy=read('output/buddy/results.json')
assert buddy['status']=='passed' and buddy['asar']==win['appSha256'] and not buddy['errors']
assert buddy['checkedShadows'] and 1<=len(buddy['swatches'])<=4 and buddy['threadSelection']['displayedThreads']==4
assert digest(Path('output/buddy/photo.jpg'))==buddy['image']
assert digest(Path('output/buddy/six-views.jpg'))==buddy['sixViews']
assert digest(out/'real-photos.html')==study['reportSHA256']
for f in ['README.md','docs/Printers.md','docs/Samples.md','docs/Tutorials.md','docs/Updates.md','docs/RealPhotos.md','docs/PhotoSpin.md','docs/AdversarialQA.md','docs/Verification.md','docs/Plan.md']:
    p=Path(f)
    for link in re.findall(r'\]\(([^)]+)\)',p.read_text()):
        if link.startswith(('https://','http://','#')):continue
        target=p.parent/unquote(link.split('#')[0])
        assert target.exists(),str(target)
    print(f,'links passed')
notes=Path('docs/Verification.md').read_text()
for name,sha in [(win['artifact'],win['sha256']),(transfer['archive'],transfer['sha256'])]:
    p=Path('release')/name
    assert f'{p.stat().st_size:,}' in notes
    assert sha==digest(p)==Path(str(p)+'.sha256').read_text().split()[0] and sha in notes
    print(name,p.stat().st_size,'bytes',sha)
scans=read(out/'scan-results.json')
assert scans['version']==v and scans['asar']==win['appSha256']
assert digest(Path(scans['report']))==scans['reportSHA256']
assert digest(Path(scans['practice']))==scans['practiceSha256']
stress=read('output/scan-stress/result.json')
checks=read('output/recovery/result.json')
assert stress['status']==checks['status']=='passed'
assert stress['asarSha256']==checks['asar']==scans['asar']
assert stress['quickRestartInitiallyStarted'] and not stress['errors'] and not stress['networkAttempts']
paid=read(out/'scan-review.json')
assert paid['status']=='passed' and paid['asar']==scans['asar']
assert [x['response'] for x in paid['cases']]==['stop','length']
assert all(len(t['hashes'])==3 and t['sheet']==[1562,944] for t in paid['cases'])
assert len(stress['checks'])>=6 and len(checks['checks'])==7
assert all(c['passed'] and not c['errors'] for c in checks['checks'])
assert read('output/spin-practice/result.json')['inputMatch']=='95%'
repeat=read(out/'scan-parity.json')
assert repeat['version']==v and len(repeat['results'])==11
for name,item in repeat['results'].items():
    assert item['stl']==digest(Path(item['receipt']).parent/'model.stl')==digest(Path(item['original']).parent/'model.stl')
    assert item['sheet']==digest(Path(item['receipt']).parent/'views.jpg')==digest(Path(item['original']).parent/'views.jpg')
    for entry in ['receipt','original']:
        with zipfile.ZipFile(Path(item[entry]).parent/'model.3mf') as archive:
            assert {p:hashlib.sha256(archive.read(p)).hexdigest() for p in archive.namelist()}==item['members']
print('Isolated recovery, stress, practice and repeated mesh checks passed.')
assert len(scans['live'])==12 and all(c['reason']=='stop' for c in scans['live'])
for area in ('scan','spin-practice'):
    replay=read('output/'+area+'/result.json')
    assert replay['status']=='passed' and not replay['networkAttempts'] and replay['asarSha256']==scans['asar']
views=[]
for key,studyItem in scans['scans'].items():
    p=Path(studyItem['evidence'])
    assert digest(p)==studyItem['evidenceSHA256']
    run=read(p)
    assert run['slice']['status']=='passed'
    for ext,kind in [('.3mf','project'),('.stl','stl')]:
        assert digest(Path(scans['report']).parent/(studyItem['project']+ext))==run['artifact_sha256'][kind]
    if 'surface' in studyItem:
        gt=Path(studyItem['surface']['evidence'])
        assert digest(gt)==studyItem['surface']['evidenceSHA256']
        assert read(gt)['source_hashes']['candidate_stl_sha256']==run['artifact_sha256']['stl']
    views.extend(x['silhouette_iou'] for x in run['views'].values() if x['role']=='unseen')
assert len(views)==scans['aggregate']['testViews']==132
assert abs(sum(views)/len(views)-scans['aggregate']['mean'])<1e-9
assert sum(x>.9 for x in views)==scans['aggregate']['over90']
for draft in scans['drafts'].values():
    assert digest(Path(draft['evidence']))==draft['sha256']
    assert read(draft['evidence'])['slice']['status']=='passed'
print('Scan exports, test photos, surface alignment records, live results and replay hashes passed.')
with zipfile.ZipFile(Path('release')/transfer['archive']) as z:
    for ref in read(scans['practice'])['photos']:
        assert hashlib.sha256(z.read('Spin practice/'+ref['file'])).hexdigest()==ref['sha256']
    assert hashlib.sha256(z.read('Spin practice.html')).hexdigest()==digest(Path('release/Spin practice.html'))
    assert z.testzip() is None
    player=read('output/tutorials/results.json')
    media=read(out/'tutorial-media.json')
    speech=read(out/'tutorial-speech.json')
    assert player['status']=='passed' and player['asar']==win['appSha256']
    assert len(media)==len(speech)==len(player['lessons'])==5
    for i,lesson in enumerate(read('src/tutorials/lessons.json')):
        entry=media[lesson['id']]
        assert entry['webm']==win['files']['dist/ui/assets/'+lesson['file']]==player['lessons'][i]['sha256']
        assert speech[lesson['id']]['webm']==entry['webm'] and speech[lesson['id']]['normalizedMatch']
        assert hashlib.sha256(z.read(entry['transfer'])).hexdigest()==entry['mp4']
    keyboard=read('output/tutorials/chapters.json')
    assert keyboard['status']=='passed' and keyboard['asar']==win['appSha256'] and len(keyboard['steps'])==31
    assert not keyboard['errors'] and keyboard['network']==0 and keyboard['resume']>233
    lesson=read(out/'lesson-handoff.json')
    assert lesson['version']==v and lesson['asar']==win['appSha256'] and lesson['media']==media['subq']
    assert lesson['project']==hashlib.sha256(z.read('Practice models/Submarine with base.3mf')).hexdigest()
    assert lesson['sheet']==hashlib.sha256(z.read('Practice models/Submarine with base - Six views.jpg')).hexdigest()
    for name,sha in lesson['files'].items():
        assert digest(Path(lesson['folder'])/name)==sha
    print('Verified five offline lessons, transcripts, decoder results and matching transfer copies.')
    assert z.namelist()==transfer['contents']
    for name in z.namelist():
        assert not name.endswith(('.json','.log','.gcode','.env','.swift','.cjs','.py'))
        if name.endswith(('.txt','.html','.md')):
            text=z.read(name)
            assert not any(word in text for word in [b'/Users/',b'Bearer ',b'.local/round3',b'isolated-real-photo-test-key']),name
        if name.endswith('.3mf'):
            with zipfile.ZipFile(io.BytesIO(z.read(name))) as files:
                assert not any(x.lower().endswith(('.gcode','.bgcode')) for x in files.namelist())
                assert 'Metadata/project_settings.config' in files.namelist()
    assert hashlib.sha256(z.read('Real photos.html')).hexdigest()==study['reportSHA256']
    for item in study['cases'].values():
        assert hashlib.sha256(z.read('Real photo studies/'+item['label']+'.3mf')).hexdigest()==item['final']['hashes']['project']
    print(len(z.namelist()),'expected files, no machine code for printing, no developer profiles or raw provider replies in transfer')
core=read(out/'core.json')
preserve=read(out/'retained.json')
upgrade=read(out/'profile-upgrade.json')
assert win['version']==core['version']==v
assert core['sha256']==digest(Path('release/core')/core['artifact'])
assert preserve['status']==upgrade['status']=='passed'
assert preserve['core']==upgrade['after']==core['appSha256']
assert preserve['full']==win['appSha256'] and preserve['existingProfile']
assert preserve['sharedAndPrivate'] and preserve['coreVideo'] and preserve['settings']
assert upgrade['project'] and upgrade['spool'] and upgrade['separateProfile']
for name, minimum in [('samples',5), ('printers',6), ('remix',9)]:
    result=read('output/'+name+('/remix.json' if name=='remix' else '/results.json'))
    assert result['status']=='passed' and result['asar']==win['appSha256']
    assert len(result['checks'])>=minimum and not result['errors']
slices=read('output/remix/slices.json')
assert slices['status']=='passed' and slices['asar']==win['appSha256'] and len(slices['slices'])==3
drawing=read('output/drawing/results.json')
assert drawing['status']=='passed' and drawing['asar']==win['appSha256'] and not drawing['errors']
assert len(drawing['checks'])>=6 and drawing['fixtureHash']
assert drawing['files']['battle-top']==drawing['files']['restored']
assert drawing['files']['free']==drawing['files']['after-late']
for name,sha in drawing['files'].items():
    assert digest(Path('output/drawing')/(name+'.jpg'))==sha
kit=read(out/'sample-kit.json')
catalog=read('src/samples/catalog.json')
assert kit['catalog']==digest(Path('src/samples/catalog.json'))
assert kit['version']==v and kit['sha256']==digest(Path('release')/kit['archive'])
assert kit['models']==len(catalog)==read('output/samples/results.json')['count']
assert kit['slices']==len(catalog)+2*sum(s['id'] in ('arena-mech','arena-kj','arena-fun','arena-plain','arena-play') or 'tuneRadius' in s for s in catalog)
record=Path(kit['directory'])/'results.json'
assert kit['record']==digest(record)
models=read(record)
assert len(models)==kit['slices'] and all(x.get('gcode') for x in models)
assets={x['id']:x['source'] for x in models if not x['tune']}
assert len(assets)==len(catalog)
with zipfile.ZipFile('release/Workbench-Samples-'+v+'.zip') as z:
    assert len(z.namelist())==len(catalog)*2 and not z.testzip()
    for item in catalog:
        for ext,sha in [('.gz',assets[item['id']]),('.png',item['previewHash'])]:
            name='sample-'+item['id']+ext
            assert hashlib.sha256(z.read(name)).hexdigest()==sha
            full='dist/ui/assets/'+name
            assert core['asarFiles'][full]==win['files'][full]==sha
print('Profile migration, retention, portable 3MF, samples and',kit['slices'],'Flash Studio slices verified.')
print('All release checks passed.')
