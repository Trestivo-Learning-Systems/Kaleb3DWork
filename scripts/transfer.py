"""Build and independently check the allowlisted Windows family transfer."""
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED
from hashlib import file_digest
import json

release = Path("release")
read = lambda p: json.loads(Path(p).read_text())
def digest(p):
    with p.open("rb") as f:
        return file_digest(f, "sha256").hexdigest()

proof = read("output/verification/photo-sculpt.json")
manifest = read("output/verification/windows.json")
assert proof["version"] == manifest["version"] == read("package.json")["version"]
assert manifest["appSha256"] == proof["asar"] == digest(release/"win-unpacked/resources/app.asar")
receipt = Path(proof["library"])
fixture = read(receipt)["result"]["tag"]
setup = release / manifest["artifact"]
example = receipt.parents[1] / "tag.3mf"
assert read("output/playwright/results.json")["status"] == read("output/qabuddy/results.json")["status"] == "passed"
assert digest(setup) == manifest["sha256"]
assert digest(example) == fixture["project"]
assert fixture["native_slice"] == "pass"
assert manifest["artifact"] in (release/"Start Here.txt").read_text()
assert (release/(setup.name+".sha256")).read_text().split()[0] == manifest["sha256"]
files = {
    "Start Here.txt": release / "Start Here.txt",
    "Picture lab.html": Path("output/verification/gallery.html"),
    setup.name: setup,
    setup.name + ".sha256": release / (setup.name + ".sha256"),
    "First project/KALEB Name Tag.3mf": example,
    "First project/Six views.jpg": Path("output/playwright/Name-tag-views.jpg"),
    "Studio preview.png": Path("output/playwright/workspace-1366.png"),
    "Picture engine terms/Notice.txt": Path("build/Notice.txt"),
    "Picture engine terms/LICENSE.md": Path(".local/native/weights/LICENSE.md"),
}
videos=read('output/verification/tutorial-media.json')
speech=read('output/verification/tutorial-speech.json')
playback=read('output/tutorials/results.json')
assert playback['status']=='passed' and playback['asar']==manifest['appSha256']
assert not playback['errors'] and not playback['networkAttempts'] and playback['dino']=='95%'
lessons=read('src/tutorials/lessons.json')
assert len(lessons)==len(playback['lessons'])==len(videos)==5
for i,lesson in enumerate(lessons,1):
    key=lesson['id']
    proof_video=videos[key]
    app_video=playback['lessons'][i-1]
    assert app_video['audio']>0 and app_video['frames']>5 and app_video['title']==lesson['title']
    assert speech[key]['normalizedMatch'] and speech[key]['webm']==proof_video['webm']
    assert all(proof_video['checks'].values()) and len(lesson['steps'])==(31 if key=='subq' else 8)
    if key=='subq':
        assert len(lesson['chapters'])==6 and all(c['at'] in {s['at'] for s in lesson['steps']} for c in lesson['chapters'])
    assert manifest['files']['dist/ui/assets/'+lesson['file']]==proof_video['webm']==app_video['sha256']
    name='Tutorial videos/'+str(i).zfill(2)+' '+lesson['title']+'.mp4'
    assert name==proof_video['transfer'] and digest(release/name)==proof_video['mp4']
    assert '/' not in lesson['title'] and '\\' not in lesson['title']
    files[name]=release/name
spin=read("output/verification/scan-results.json")
assert spin['version']==manifest['version'] and spin['asar']==manifest['appSha256']
assert digest(Path(spin['practice']))==spin['practiceSha256']
assert digest(Path(spin['report']))==spin['reportSHA256']
assert read('output/scan/result.json')['status']=='passed'
files['Spin practice.html']=release/'Spin practice.html'
assert len(read(spin['practice'])['photos'])==12
for i,ref in enumerate(read(spin['practice'])['photos']):
    name='Spin practice/Dino '+str(i+1).zfill(2)+'.png'
    assert digest(release/name)==ref['sha256']==manifest['files']['dist/ui/assets/dino-'+str(i+1).zfill(2)+'.png']
    files[name]=release/name
for case, name in [("dino3fit","Dinosaur"), ("plane3base","Biplane with base"), ("shipbase","Submarine with base")]:
    checked=proof["photos"][case]
    folder=Path(checked["evidence"]).parents[1]
    assert checked["balanceMarginMm"]>1 and checked["stage"]=="release"
    assert checked["slice"]["status"]=="passed" and checked["mesh"]["positive_bodies"]==1
    for file,ext,key in [("model.3mf",".3mf","project"),("views.jpg"," - Six views.jpg","sheet")]:
        assert digest(folder/file)==checked["hashes"][key]
        files["Practice models/"+name+ext] = folder / file
study=read("output/verification/real-results.json")
assert study["version"] == manifest["version"] and study["asar"]==manifest["appSha256"]
library=Path(study["root"]).parent.parent
gallery=Path("output/verification/real-photos.html")
assert digest(gallery)==study["reportSHA256"]
assert read("output/real/result.json")["status"]=="passed"
files["Real photos.html"]=gallery
files["Real photo studies/License.txt"]=library/"LICENSE-CC-BY-4.0.txt"
files["Real photo studies/Read me.txt"]=library/"About the real photo studies.txt"
for key,item in study["cases"].items():
    assert item['final']['slice'] and item["final"]["balance"]>1
    for suffix,field in [(".3mf","project"),(" - Six Views.jpg","sheet")]:
        path=library/(item["name"]+suffix)
        assert digest(path)==item["final"]["hashes"][field]
        files["Real photo studies/"+item['label']+suffix]=path
archive = release / ("Kaleb3DWork-Windows-" + manifest["version"] + ".zip")
temporary = archive.with_suffix(".part")
with ZipFile(temporary, "w", compression=ZIP_STORED) as z:
    for target, source in files.items():
        z.write(source, target)
with ZipFile(temporary) as z:
    assert set(z.namelist()) == set(files)
    assert len(z.infolist()) == len(files)
    assert z.testzip() is None
    for target, source in files.items():
        with z.open(target) as stream:
            assert file_digest(stream, "sha256").hexdigest() == digest(source)
checksum = digest(temporary)
temporary.replace(archive)
archive.with_suffix(".zip.sha256").write_text(checksum + "  " + archive.name + "\n")
report = {"archive":archive.name,"sha256":checksum,"bytes":archive.stat().st_size,"contents":list(files),"checks":"CRC, source hashes, allowlist, positive balance, slices and app digest"}
Path("output/verification/transfer.json").write_text(json.dumps(report,indent=2))
print(archive, archive.stat().st_size, checksum)
