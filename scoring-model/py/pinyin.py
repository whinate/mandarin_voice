"""Pinyin utilities: parse syllables, convert between the interface's normalised (initial, final, tone)
and the acoustic model's tokens (pypinyin non-strict initial + tone-marked final)."""
import re, unicodedata
from pypinyin.contrib.tone_convert import to_tone, to_tone3, to_initials, to_finals, to_finals_tone, to_normal

INITIALS = ["b","p","m","f","d","t","n","l","g","k","h","j","q","x","zh","ch","sh","r","z","c","s"]
_NORM = {"iou": "iu", "uei": "ui", "uen": "un", "v": "ü", "ve": "üe", "van": "üan", "vn": "ün"}

def parse(s):
    """'zhuāng' / 'zhuang1' / 'lv4' / 'nü3' -> (initial, final_norm, tone). tone 5 = neutral."""
    s = unicodedata.normalize("NFC", s.strip().lower()).replace("u:", "ü").replace("v", "ü")
    t3 = to_tone3(s, neutral_tone_with_five=True, v_to_u=True) if not re.search(r"[1-5]$", s) else s
    tone = int(t3[-1]) if t3[-1].isdigit() else 5
    base = t3.rstrip("12345")
    ini = to_initials(base, strict=True)
    fin = to_finals(base, strict=True, v_to_u=False)
    fin = _NORM.get(fin, fin)
    if base in ("zi","ci","si","zhi","chi","shi","ri"): fin = "i"
    if base == "er" or base == "r": ini, fin = "", "er"
    return ini, fin, tone

def spell(ini, fin, tone=None):
    """normalised -> standard pinyin spelling without tone (tone number appended if given)."""
    f = fin
    if ini == "":
        if f == "i": b = "yi"
        elif f in ("in", "ing"): b = "y" + f
        elif f == "iu": b = "you"
        elif f.startswith("i"): b = "y" + f[1:]
        elif f == "u": b = "wu"
        elif f == "ui": b = "wei"
        elif f == "un": b = "wen"
        elif f == "ueng": b = "weng"
        elif f.startswith("u"): b = "w" + f[1:]
        elif f.startswith("ü"): b = "yu" + f[1:]
        else: b = f
    else:
        if ini in ("j", "q", "x") and f.startswith("ü"): f = "u" + f[1:]
        b = ini + f
    return b if tone is None else f"{b}{tone}"

def to_model_tokens(ini, fin, tone):
    """-> list of model tokens, e.g. ('zh','uang',1) -> ['zh','uāng'] ; ('', 'ian', 2) -> ['y','án']"""
    b = spell(ini, fin)
    t3 = b + (str(tone) if tone in (1, 2, 3, 4) else "")
    i = to_initials(t3, strict=False)
    f = to_finals_tone(t3, strict=False)
    if not f:  # e.g. syllabic
        f = to_tone(t3)
    return ([i] if i else []) + [f]

def base_table():
    """All standard base syllables (normalised initial, final) found in pypinyin's dictionary."""
    from pypinyin import pinyin_dict
    from collections import Counter
    c = Counter()
    for cp, py in pinyin_dict.pinyin_dict.items():
        if not (0x4E00 <= cp <= 0x9FA5): continue
        for r in py.split(",")[:1]:
            b = to_normal(r, v_to_u=True)
            if re.fullmatch(r"[a-zü]+", b) and re.search(r"[aeiouü]", b): c[b] += 1
    out = set()
    for b, n in c.items():
        if n < 3 or b in ("ê", "yo", "lo", "eng", "ei", "o"): continue
        try:
            ini, fin, _ = parse(b + "1")
        except Exception: continue
        if spell(ini, fin) == b: out.add((ini, fin))
    for b in ("o", "ei", "ne", "me", "le", "de", "zhe", "ma", "ba", "a"):
        ini, fin, _ = parse(b + "1"); out.add((ini, fin))
    return sorted(out)
