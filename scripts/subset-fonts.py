"""
Builds the self-hosted font subsets in public/fonts/ from the full OFL fonts.

    python3 -m venv .venv && .venv/bin/pip install fonttools brotli
    .venv/bin/python scripts/subset-fonts.py <folder with the source fonts>

The source folder holds the files from github.com/google/fonts (ofl/...):
Inter[opsz,wght].ttf as Inter.ttf, JetBrainsMono[wght].ttf as JetBrainsMono.ttf,
NotoSansTC[wght].ttf as NotoSansTC.ttf, and each family's OFL.txt as
OFL-Inter.txt, OFL-JetBrainsMono.txt, OFL-NotoSansTC.txt. They aren't committed
(docs/refs/local/fonts/ is the usual place). Outputs whose source font is missing
are left as they are, so a new sign only needs NotoSansTC.ttf.

Outputs:
- inter-latin.woff2: Inter for the pages and HUD (weights 400-700, Latin).
- inter-sign.woff2: "Inter Sign", Inter with the tailed l (cv05) made the default,
  so it reads closer to the Transport face on HK signs (weights 400-800, Latin).
  Used by the scene's canvas textures: gantry panels, light boxes, cluster.
- jetbrains-mono-latin.woff2: JetBrains Mono for small HUD labels (400-600, ASCII).
- noto-sans-tc-sign.woff2: "Noto Sans TC Sign", only the Chinese characters the
  scene draws (found by scanning the source files below), weights 500-900.
Re-run after adding Chinese text to any of SCANNED: neon and light boxes, the exits'
destinations on the gantry, and the car park's signs.
"""

import io
import re
import shutil
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "fonts"
SCANNED = [
    ROOT / "src" / "drive" / "city" / "words.ts",
    ROOT / "src" / "drive" / "road" / "exits.ts",
    ROOT / "src" / "drive" / "signs" / "roadside.ts",
    ROOT / "src" / "drive" / "intro" / "carpark.ts",
]
LATIN = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033, 0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212]
)
ASCII = list(range(0x20, 0x7F)) + [0xB0, 0xB7, 0x2013, 0x2014, 0x2192]
CJK = re.compile(r"[　-〿㐀-䶿一-鿿豈-﫿＀-￯]")


def instance(path: Path, axes: dict) -> TTFont:
    """Pins or narrows a variable font's axes, then reloads it fully (subsetting a lazily loaded instance fails)."""
    font = instantiateVariableFont(TTFont(path, lazy=False), axes)
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, lazy=False)


def rename(font: TTFont, family: str) -> None:
    """Gives a modified font its own family name (OFL: modified versions are renamed)."""
    name = font["name"]
    for record in list(name.names):
        if record.nameID in (1, 16):
            record.string = family
        elif record.nameID in (4,):
            record.string = f"{family} {name.getDebugName(2) or 'Regular'}"
        elif record.nameID == 6:
            record.string = family.replace(" ", "") + "-Regular"
        elif record.nameID in (3,):
            record.string = f"{family};hk-night-drive subset"


def freeze_feature(font: TTFont, tag: str) -> int:
    """Makes a single-substitution feature (a character variant) the default glyphs."""
    gsub = font["GSUB"].table
    mapping: dict[str, str] = {}
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag != tag:
            continue
        for index in record.Feature.LookupListIndex:
            lookup = gsub.LookupList.Lookup[index]
            for sub in lookup.SubTable:
                sub = getattr(sub, "ExtSubTable", sub)
                mapping.update(getattr(sub, "mapping", {}) or {})
    changed = 0
    for table in font["cmap"].tables:
        for cp, glyph in list(table.cmap.items()):
            if glyph in mapping:
                table.cmap[cp] = mapping[glyph]
                changed += 1
    return changed


def subset(font: TTFont, unicodes: list[int], out: Path) -> None:
    options = Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum", "vert", "vrt2"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    sub = Subsetter(options=options)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(out)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size / 1024:.1f} KB")


def have(path: Path) -> bool:
    if not path.exists():
        print(f"{path.name} not found: leaving its outputs as they are")
    return path.exists()


def main(src: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    if have(src / "Inter.ttf"):
        inter = instance(src / "Inter.ttf", {"opsz": 14, "wght": (400, 700)})
        subset(inter, LATIN, OUT / "inter-latin.woff2")

        sign = instance(src / "Inter.ttf", {"opsz": 14, "wght": (400, 800)})
        print(f"cv05 (tailed l) frozen into {freeze_feature(sign, 'cv05')} cmap entries")
        rename(sign, "Inter Sign")
        subset(sign, LATIN, OUT / "inter-sign.woff2")

    if have(src / "JetBrainsMono.ttf"):
        mono = instance(src / "JetBrainsMono.ttf", {"wght": (400, 600)})
        subset(mono, ASCII, OUT / "jetbrains-mono-latin.woff2")

    if have(src / "NotoSansTC.ttf"):
        chars = sorted({c for f in SCANNED for c in CJK.findall(f.read_text(encoding="utf-8"))})
        print(f"{len(chars)} Chinese characters: {''.join(chars)}")
        tc = instance(src / "NotoSansTC.ttf", {"wght": (500, 900)})
        rename(tc, "Noto Sans TC Sign")
        subset(tc, [ord(c) for c in chars], OUT / "noto-sans-tc-sign.woff2")

    for licence in ("OFL-Inter.txt", "OFL-JetBrainsMono.txt", "OFL-NotoSansTC.txt"):
        if (src / licence).exists():
            shutil.copy(src / licence, OUT / licence)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
