"""Slice the local exports in a separate Flash Studio profile. Never send a job."""
import hashlib,json,sys,subprocess,re,zipfile
import os, tempfile
from pathlib import Path
results=Path(sys.argv[1])
run=json.loads(results.read_text())
assert run['status']=='passed'
work=Path(run['work']).resolve()
assert work.is_relative_to(Path.home()/'Documents'/'3D Models'/'Kaleb3DWork'/'Marketplace Remix'/'Working')
record={'asar':run['asar'],'slices':{}}
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
for name in ['Edited','Imported','Nested']:
    project=work/(name+'.3mf')
    if not project.is_file():
        assert name!='Edited'
        continue
    with zipfile.ZipFile(project) as archive:
        assert not any(x.lower().endswith(('.gcode','.exe','.cmd')) for x in archive.namelist())
        conf=json.loads(archive.read('Metadata/project_settings.config'))
        assert conf['printer_model']=='Flashforge AD5X'
    if name=='Edited':assert digest(project)==run['export']
    out=Path(tempfile.mkdtemp(prefix='slice-'+name+'-',dir=work))
    with (out/'slice.log').open('wb') as log:
        rc=subprocess.run([os.environ.get('KALEB_FLASH_CLI', '/Applications/Flash Studio.app/Contents/MacOS/Flash Studio'),'--datadir',str(work/'ff'),'--debug','2','--outputdir',str(out),'--slice','0',str(project)],cwd=out,stdout=log,stderr=subprocess.STDOUT,timeout=300)
    assert rc.returncode==0,(name,rc.returncode)
    gcode=out/'plate_1.gcode'
    code=gcode.read_text(errors='replace')
    assert '; printer_settings_id = Flashforge AD5X 0.4 nozzle' in code
    assert '; print_settings_id = 0.20mm Standard @FF AD5X' in code
    filaments=dict(re.findall(r'; <filament id="(\d+)" .*?color="(#[A-Fa-f0-9]{6})"',code))
    assert filaments=={str(i+1):c for i,c in enumerate(conf['filament_colour'])},filaments
    record['slices'][name]={'project':digest(project),'gcode':digest(gcode),'filaments':filaments,'estimated':re.findall(r'; estimated printing time .*? = (.+)',code)[:1]}
    print(name,'passed',flush=True)
record['status']='passed'
results.with_name('slices.json').write_text(json.dumps(record,indent=2))
