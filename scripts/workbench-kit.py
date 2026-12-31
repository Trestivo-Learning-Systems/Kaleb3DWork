"""Package the local Design lab kit. Run with the reviewed model trial directory.
Requires current detail-check, slicer, playback, installer and desktop test receipts.
No network or signing operations. The model directory is never recursively copied.
"""
import base64
from hashlib import file_digest
from html import escape
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZIP_STORED


def read(path):
    return json.loads(Path(path).read_text())


def sha(path):
    with Path(path).open("rb") as handle:
        return file_digest(handle, "sha256").hexdigest()


def guide(images, destination, version):
    """A standalone offline copy of the guide with the real UI from this package."""
    parts = ["""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Design lab · Kaleb’s 3D Workbench</title><style>
*{box-sizing:border-box}body{margin:auto;max-width:1040px;padding:3vw;background:#f0f6f8;
font:18px/1.55 "Segoe UI",sans-serif;color:#20354a}header{background:#075b56;color:white;
font-weight:700;padding:1.2em;border-radius:18px}h1,h2{line-height:1.16;letter-spacing:-.035em}
h1{font-size:clamp(32px,5vw,52px);margin:20px 0}h2{color:#07675f;margin:0 0 .8em}
article{border-radius:22px;background:white;padding:clamp(18px,4vw,40px);margin:20px auto}
strong{color:#055e5c}li{margin:10px 0}img{display:block;width:100%;border-radius:12px}
figure{margin:22px auto 6px;break-inside:avoid}figcaption{font-size:15px;margin-top:.6em}
@media print{body{font-size:12pt;background:white}article{padding:8px}h2{break-after:avoid}}
</style><header>Kaleb’s 3D Workbench &nbsp; / &nbsp; {version} &nbsp; / &nbsp; Windows 11</header>""".replace("{version}", escape(version))]
    photos = {
        "Put your name": ("badge-top", "Check the letters and leave space for the string hole."),
        "Try three": ("name-block", "Try one raised mark, one name and one engraving."),
        "Change a model": ("wall-preview", "Blue shows a raised detail before you apply it."),
        "Make a sculpture": ("curve-array", "One curve repeated six times around the center."),
        "Ask Design": ("biscuit-studio", "Biscuit is built from editable shapes. Try changing the ears."),
        "Look inside": ("cross-section", "Click two edges in a slice to check the distance between them."),
    }
    def fmt(text):
        text = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", text)
        return re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", escape(text))
    sections = Path("docs/DesignLab.md").read_text().strip().split("\n## ")
    assert len(sections) == len(photos) + 1
    for i, section in enumerate(sections):
        title, body = section.strip().split("\n", 1)
        title = title.lstrip("# ")
        level = 2 if i else 1
        parts.append(f"<article><h{level}>{escape(title)}</h{level}>")
        for block in body.strip().split("\n\n"):
            if block.startswith(("- ", "1. ")):
                tag = "ul" if block.startswith("- ") else "ol"
                items = [fmt(re.sub(r"^(-|\d+\.) ", "", line)) for line in block.splitlines()]
                parts.append(f"<{tag}><li>" + "</li><li>".join(items) + f"</li></{tag}>")
            else:
                parts.append("<p>" + fmt(block) + "</p>")
        if i:
            key = next(k for k in photos if title.startswith(k))
            name, label = photos[key]
            data = base64.b64encode((images / (name+".png")).read_bytes()).decode()
            parts.append(f'<figure><img alt="{escape(label)}" src="data:image/png;base64,{data}">'
                         f'<figcaption>{escape(label)}</figcaption></figure>')
        parts.append("</article>")
    destination.write_text("\n".join(parts) + "</html>\n", encoding="utf-8")


def package(trial, images):
    release = Path("release")
    verify = Path("output/verification")
    setup = read(verify/"windows.json")
    version = read("package.json")["version"]
    assert setup["version"] == version and setup["artifact"] == f"Kaleb3DWork-Setup-{version}-x64.exe"
    app = sha(release/"win-unpacked/resources/app.asar")
    proof, slices = read(images/"detail.json"), read(trial/"Slices/slice.json")
    assert proof["package"] == slices["app"] == setup["appSha256"] == app
    assert proof["status"] == "passed" and not proof["errors"]
    desktop, qa = read("output/playwright/results.json"), read("output/qabuddy/results.json")
    assert desktop["status"] == qa["status"] == "passed" and desktop["source"]["asar"] == app
    assert qa["cases"] and all(case["passed"] for case in qa["cases"])
    filename = setup["artifact"]
    installer = release/filename
    checksum = release/(filename + ".sha256")
    assert sha(installer) == setup["sha256"] == checksum.read_text().split()[0]
    html = release / ("Design lab " + version + ".html")
    guide(images, html, version)
    start = verify / "workbench-start.txt"
    start.write_text(f"""KALEB’S 3D WORKBENCH {version}    |    WINDOWS 11 x64
Local picture engine powered by Stability AI

1. Choose Extract All. Ask an adult to verify the SHA-256 before setup.
   The installer is unsigned. Keep Windows protections enabled.
   {filename}
   {setup['sha256']}
2. Run the setup file. For a shared PC choose All users and have an
   administrator approve. Open Workbench in the account that will use it.
3. Open {html.name} for your first project. Try a badge before a long print.
   Start from Design lab to edit individual shapes. The example exports in
   this kit are meshes you can open as copies. The 3MFs use AD5X 0.4 mm.
4. Choose Videos in the app for all eight offline lessons. You can also
   open the MP4 copies in Tutorial videos. No login or AI key is needed.
   A grown-up can add a provider key in Settings for optional online help.
5. Install Flash Studio separately. Check supports, first layer, timing and
   IFS spool assignments with an adult before sending a job. The examples
   were sliced in software. They still need physical testing.
""", encoding="utf-8-sig", newline="\r\n")
    files = {"Start Here.txt": start, html.name: html, filename: installer, checksum.name: checksum}
    for name in ["LICENSE.md", "Notice.txt"]:
        files["Picture engine terms/"+name] = release/"win-unpacked/resources/picture-engine"/name
    for model in ["Badge", "Paw", "Biscuit", "NameBlock"]:
        row = slices["models"][model]
        assert row["footArea"] > 0 and row["margin"] > 0 and row["AD5X"]["gcode"] and row["X2D"]["gcode"]
        for ext in ["3mf", "stl"]:
            src = trial/(model+"."+ext)
            assert sha(src) == proof["exports"][src.name] == row[ext]
            files["Design lab examples/"+src.name] = src
    playback = read("output/tutorials/results.json")
    media = read(verify/"tutorial-media.json")
    assert playback["asar"] == app and playback["status"] == "passed"
    assert not playback["errors"] and not playback["networkAttempts"]
    lessons = read("src/tutorials/lessons.json")
    assert len(lessons) == len(playback["lessons"]) == len(media) == 8
    for i, lesson in enumerate(lessons):
        video, played = media[lesson["id"]], playback["lessons"][i]
        assert all(video["checks"].values()) and played["audio"] > 0 and played["frames"] > 5
        assert video["webm"] == played["sha256"] == setup["files"]["dist/ui/assets/" + lesson["file"]]
        name = f"Tutorial videos/{i+1:02} {lesson['title']}.mp4"
        assert Path(name).parent == Path("Tutorial videos") and "\\" not in name
        assert name == video["transfer"] and sha(release/name) == video["mp4"]
        files[name] = release/name
    dest = release / f"Kaleb3DWork-DesignLab-Windows-{version}.zip"
    temp = dest.with_suffix(".zip.part")
    with ZipFile(temp, "x", ZIP_STORED) as z:
        for name, src in files.items():
            z.write(src, name)
    with ZipFile(temp) as z:
        assert z.namelist() == list(files) and z.testzip() is None
        for name, src in files.items():
            with z.open(name) as stream:
                assert file_digest(stream, "sha256").hexdigest() == sha(src)
    digest = sha(temp)
    temp.replace(dest)
    dest.with_suffix(".zip.sha256").write_text(digest+"  "+dest.name+"\n")
    report = dict(version=version, asar=app, setup=setup["sha256"], archive=dest.name,
                  sha256=digest, bytes=dest.stat().st_size, files=list(files))
    (verify/"workbench-kit.json").write_text(json.dumps(report, indent=2))
    print(dest, report["bytes"], digest)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with validation enabled")
    package(Path(sys.argv[1]), Path(sys.argv[2]))
