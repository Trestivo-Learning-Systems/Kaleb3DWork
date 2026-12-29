"""Convert the hash-pinned public SD-Turbo checkpoint to mixed F16/Q4_0 for the family PC."""
import hashlib, json, subprocess, sys, urllib.request, shutil
from pathlib import Path
import numpy as np
BASE=Path(__file__).resolve().parents[1]
ROOT=BASE/'.local/native/weights'
ROOT.mkdir(exist_ok=True,parents=True)
REV='b261bac6fd2cf515557d5d0707481eafa0485ec2'
SOURCE='https://huggingface.co/stabilityai/sd-turbo/resolve/'+REV+'/'
SHA='3f067a1b943cf162f2b8f8588f6cf5824bd5b4c7d1d88d87164b9ca123616549'
def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()
def fetch(file):
    path=ROOT/file
    if not path.exists():
        temp=path.with_suffix('.download')
        with urllib.request.urlopen(SOURCE+file+'?download=true',timeout=150) as upstream,temp.open('xb') as out:
            shutil.copyfileobj(upstream,out,4*1024*1024)
        temp.rename(path)
    return path
def half(source,output):
    # Preserve order and ranks. All 1229 source tensors are little-endian float32.
    with open(source,'rb') as f,open(output,'xb') as dest:
        length=int.from_bytes(f.read(8),'little')
        assert length<2000000
        header=json.loads(f.read(length))
        cursor=0
        for item in sorted(header.values(),key=lambda a:a['data_offsets'][0]):
            a,b=item['data_offsets']
            assert item['dtype']=='F32' and a==cursor and (b-a)==int(np.prod(item['shape']))*4
            cursor=b
            item['dtype']='F16'
            item['data_offsets']=[a//2,b//2]
        assert cursor+length+8==source.stat().st_size
        encoded=json.dumps(header,separators=(',',':')).encode()
        encoded+=b' '*(-len(encoded)%8)
        dest.write(len(encoded).to_bytes(8,'little'));dest.write(encoded)
        while chunk:=f.read(8*1024*1024):
            with np.errstate(over='raise',invalid='raise'):
                data=np.frombuffer(chunk,dtype='<f4').astype('<f2')
            assert np.isfinite(data).all()
            dest.write(data.tobytes())
if __name__=='__main__':
    source=fetch('sd_turbo.safetensors')
    assert digest(source)==SHA,'SD-Turbo checkpoint hash mismatch'
    license_file=fetch('LICENSE.md')
    assert 'STABILITY AI COMMUNITY LICENSE AGREEMENT' in license_file.read_text()
    binary=Path(sys.argv[1]).resolve()
    half_model=ROOT/'turbo-f16.safetensors'
    model=ROOT/'photo.gguf'
    assert not model.exists()
    try:
        half(source,half_model)
        subprocess.run([str(binary),'-M','convert','-m',str(half_model),'--type','q4_0','-o',str(model)],check=True)
        assert model.stat().st_size>500000000
        data={'source':SOURCE+source.name,'sourceSHA256':SHA,'conversion':'Float32 to Float16, then sd-cli Q4_0','converter':digest(binary),'model':model.name,'bytes':model.stat().st_size,'sha256':digest(model),'license':digest(license_file)}
        (ROOT/'model.json').write_text(json.dumps(data,indent=2))
        print(data,flush=True)
    finally:
        half_model.unlink(missing_ok=True)
    shutil.copyfile(BASE/'build/Notice.txt',ROOT/'Notice.txt')
