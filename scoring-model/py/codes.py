"""Error codes and accepted accent variants."""
RETRO = {"zh": "z", "ch": "c", "sh": "s"}; DENT = {v: k for k, v in RETRO.items()}
UNASP = {"p": "b", "t": "d", "k": "g", "q": "j", "ch": "zh", "c": "z"}; ASP = {v: k for k, v in UNASP.items()}
PAL = {"j": "zh", "q": "ch", "x": "sh"}; PALR = {v: k for k, v in PAL.items()}
N2NG = {"an": "ang", "en": "eng", "in": "ing", "ian": "iang", "uan": "uang", "un": "ong"}; NG2N = {v: k for k, v in N2NG.items()}
UML = {"ü": "u", "üe": "ue", "üan": "uan", "ün": "un"}; UMLR = {"u": "ü", "uan": "üan", "un": "ün", "i": "ü"}
FLAT = {"ai": "a", "ei": "e", "ao": "a", "ou": "o", "ie": "i", "uo": "u", "üe": "ü"}

def initial_code(e, h):
    if e == h: return None
    if RETRO.get(e) == h: return "retroflex_as_dental"
    if DENT.get(e) == h: return "dental_as_retroflex"
    if UNASP.get(e) == h: return "unaspirated"
    if ASP.get(e) == h: return "overaspirated"
    if PAL.get(e) == h: return "palatal_as_retroflex"
    if PALR.get(e) == h: return "retroflex_as_palatal"
    for a, b in (("n", "l"), ("l", "n"), ("r", "l"), ("h", "f"), ("f", "h")):
        if e == a and h == b: return f"{a}_as_{b}"
    if h == "": return "initial_missing"
    return "initial_other"

def final_code(e, h):
    if e == h: return None
    if N2NG.get(e) == h: return "n_as_ng"
    if NG2N.get(e) == h: return "ng_as_n"
    if UML.get(e) == h or (e == "ü" and h == "u"): return "u_umlaut_as_u"
    if UMLR.get(e) == h and e != "i": return "u_as_u_umlaut"
    if len(e) > 1 and e[0] in "iuü" and h == e[1:]: return "medial_missing"
    if len(h) > 1 and h[0] in "iuü" and e == h[1:]: return "medial_added"
    if FLAT.get(e) == h: return "diphthong_flat"
    if e == "er": return "erhua_missing"
    return "final_other"

def tone_code(e, h):
    return None if e == h else f"tone{e}_as_tone{h}"

def accepted_variant(part, e, h, accent, ini=None):
    """Is 'heard' an accepted variant of 'expected' for this accent?"""
    if accent != "tw": return False
    if part == "initial": return RETRO.get(e) == h
    if part == "final":
        return (e, h) in (("eng", "en"), ("ing", "in"), ("in", "ing"), ("en", "eng")) or (e == "eng" and h == "ong" and ini in ("b", "p", "m", "f", ""))
    if part == "tone": return e == 5
    return False

def surface_tones(syls, hanzi=None):
    """Citation tones -> set of acceptable surface tones per syllable (after sandhi)."""
    t = [s[2] for s in syls]; n = len(t); out = [{x} for x in t]
    i = 0
    while i < n:
        if t[i] == 3:
            j = i
            while j + 1 < n and t[j + 1] == 3: j += 1
            if j - i == 1: out[i] = {2}
            elif j - i >= 2:
                for k in range(i, j): out[k] = {2, 3}
                out[j - 1] = {2}
            i = j + 1
        else: i += 1
    if hanzi and len(hanzi) == n:
        for k, ch in enumerate(hanzi):
            nxt = t[k + 1] if k + 1 < n else None
            if ch == "不" and t[k] == 4 and nxt == 4: out[k] = {2}
            if ch == "一" and t[k] == 1:
                if nxt == 4: out[k] = {2, 1}
                elif nxt in (1, 2, 3): out[k] = {4, 1}
                elif nxt == 5: out[k] = {1, 2, 4}
    return out
