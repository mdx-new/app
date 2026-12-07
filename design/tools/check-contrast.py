#!/usr/bin/env python3
"""Check WCAG contrast for every pair listed in tokens.json, in both themes.

Rules: text pairs must reach 4.5:1, control outlines and marks 3:1. Exit code 1 if any pair fails.
Colors with alpha are composited over the page background before measuring.
"""
import json, re, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((ROOT / "tokens" / "tokens.json").read_text())
prim = data["primitive"]


def resolve(v):
    m = re.fullmatch(r"\{(\w+)\.(\w+)\}", v)
    return prim[m.group(1)][m.group(2)] if m else v


def parse(v):
    v = resolve(v).strip()
    if v.startswith("#"):
        h = v[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        return [int(h[i:i + 2], 16) for i in (0, 2, 4)] + [1.0]
    m = re.match(r"rgba?\(([^)]+)\)", v)
    p = [float(x) for x in m.group(1).split(",")]
    return p[:3] + [p[3] if len(p) > 3 else 1.0]


def over(fg, bg):
    a = fg[3]
    return [fg[i] * a + bg[i] * (1 - a) for i in range(3)] + [1.0]


def lum(c):
    def f(x):
        x /= 255
        return x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])


def ratio(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


failed = 0
for theme, tokens in data["semantic"].items():
    page = parse(tokens["bg"])
    print(f"\n{theme.upper()}")
    for fg_name, bg_name in data["contrast_pairs"]:
        bg = over(parse(tokens[bg_name]), page)
        fg = over(parse(tokens[fg_name]), bg)
        r = ratio(fg, bg)
        ok = r >= 4.5
        failed += 0 if ok else 1
        print(f"  {'ok  ' if ok else 'FAIL'} {r:5.2f}  {fg_name} on {bg_name}")
print("\nCONTROL OUTLINES AND MARKS (3:1)")
for theme, tokens in data["semantic"].items():
    page = parse(tokens["bg"])
    for fg_name, bg_name in data.get("ui_pairs", []):
        bg = over(parse(tokens[bg_name]), page)
        r = ratio(over(parse(tokens[fg_name]), bg), bg)
        failed += 0 if r >= 3 else 1
        print(f"  {'ok  ' if r >= 3 else 'FAIL'} {r:5.2f}  {theme}: {fg_name} on {bg_name}")
print(f"\n{failed} pair(s) below the needed contrast")
sys.exit(1 if failed else 0)
