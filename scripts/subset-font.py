"""Cut LXGW WenKai (SIL OFL) down to the characters the game uses -> src/assets/kai.woff2.

Run again after changing any on-screen text (src/i18n.ts, stage names, ...):
    pip install fonttools brotli
    python scripts/subset-font.py path/to/LXGWWenKai-Regular.ttf
Get the full font from https://github.com/lxgw/LxgwWenKai/releases
"""
import sys
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
chars = set("".join(chr(c) for c in range(0x20, 0x7F)) + "★☆♥♡✗›×♪–…·“”‘’，。！？：；（）、")
for f in ROOT.glob("src/**/*.ts"):
    chars |= set(f.read_text(encoding="utf-8"))
chars = {c for c in chars if c.isprintable()}

opts = subset.Options()
opts.flavor = "woff2"
opts.layout_features = ["*"]
opts.name_IDs = ["*"]  # keep the copyright/licence records the OFL requires
opts.notdef_outline = True
font = subset.load_font(sys.argv[1], opts)
sub = subset.Subsetter(opts)
sub.populate(text="".join(chars))
sub.subset(font)
out = ROOT / "src" / "assets" / "kai.woff2"
subset.save_font(font, str(out), opts)
print(f"{len(chars)} characters -> {out} ({out.stat().st_size / 1024:.0f} KB)")
