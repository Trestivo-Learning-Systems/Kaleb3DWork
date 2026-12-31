"""Regenerate the tiny engraving alphabet from the app's own OFL Nunito Sans.
Run from the project root with uv run --with fonttools==4.69.1 --with brotli==1.2.1 scripts/lettering.py
Copyright 2016 The Nunito Sans Project Authors. See build/THIRD-PARTY-NOTICES.txt.
"""
import json
import string
from pathlib import Path
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

src = Path("node_modules/@fontsource-variable/nunito-sans/files/nunito-sans-latin-wght-normal.woff2")
font = instantiateVariableFont(TTFont(src), {"wght": 850})
glyphs = font.getGlyphSet()


class ToolPath(BasePen):
    def __init__(self):
        super().__init__(glyphs)
        self.paths = []

    def _moveTo(self, xy):
        self.paths.append([])
        self._lineTo(xy)

    def _lineTo(self, xy):
        item = [round(z * 2) for z in xy]
        if not self.paths[-1] or item != self.paths[-1][-1]:
            self.paths[-1].append(item)

    def _qCurveToOne(self, control, to):
        start = self._getCurrentPoint()
        for i in range(1, 9):
            t = i / 8
            self._lineTo([(1-t)**2 * a + 2*(1-t)*t*b + t*t*c for a,b,c in zip(start,control,to)])

    def _closePath(self):
        path = self.paths[-1]
        if path[0] == path[-1]:
            path.pop()
        # TrueType outlines wind clockwise. Manifold's positive fill wants CCW.
        path.reverse()


out = {}
for char in string.ascii_letters + string.digits + " .+-!?":
    name = font.getBestCmap()[ord(char)]
    glyph = glyphs[name]
    pen = ToolPath()
    glyph.draw(pen)
    out[char] = {"advance": round(glyph.width * 2), "paths": pen.paths}
Path("src/geometry/engraving.json").write_text(json.dumps(out, separators=(',', ':')) + "\n")
