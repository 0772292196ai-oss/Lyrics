"""Audit song attribution: does the verified YouTube title/channel actually name the credited artist(s)?

Usage:  python tools/audit_attribution.py [--catalog PATH] [--out-dir DIR] [--all] [--strict] [-q]

Reads data/catalog.json (each song carries verified.ytTitle / verified.ytChannel from the oEmbed check) and writes
  _dev/audit/attribution.md   human report (summary + one table per flagged level)
  _dev/audit/attribution.json machine report (counts + flagged rows; --all also lists ok rows)

Exit code: 0 normally; with --strict exit 1 when at least one row is 'suspicious'.  2 = unreadable catalog.

How a row is classified (the text searched is  ytTitle + ytChannel, both normalised)
  Normalisation (same spirit as js/hebrew.js norm()): NFKD, strip niqqud/ta'amim U+0591-U+05C7 and Latin accents,
  delete geresh/gershayim/quotes/apostrophes, turn hyphens/dashes/underscores/punctuation into spaces,
  fold final letters (ך->כ ם->מ ן->נ ף->פ ץ->צ), lowercase, collapse spaces.  Matching is TOKEN based (so
  "fried" does not match "friedman").  Hebrew tokens may carry a one/two-letter prefix (ל/ב/ה/ו/מ/ש/כ ...):
  "לאברהם פריד" matches "אברהם פריד".  A multi-word variant also matches in any word order
  ("Friedman Benny") and when written as one word ("Ben Zion" ~ "Benzion").
  Artist "variants" = name, nameEn and every alias (Hebrew and Latin, so Hebrew<->Latin cross-checking comes from
  the aliases), plus the same names without honorifics/generic words (החזן, הרב, מקהלת, choir, rabbi, cantor ...).
    STRONG variant : 2+ tokens (after stripping generic words), or the artist's own one-word name, or an explicit
                     one-word alias (>=4 letters), or the one-word core of a choir/group name ("Yedidim Choir" -> yedidim).
    WEAK  variant  : one distinctive token (>=4 letters) of a longer name that belongs to no other artist
                     (typically only the surname or only the first name appears).
  Levels
    ok                   a STRONG variant of at least one credited artist is in the YouTube title or channel
                         ("<Artist> - Topic" channels are covered automatically)
    weak                 only a WEAK match (partial name) - probably right, worth a glance
    unrecognized-channel no credited artist found, but the song title is found in the YouTube title and the video
                         does not name a different known artist: usually a label / fan / studio channel
    suspicious           no credited artist found AND (the video names a DIFFERENT artist from the catalog, or
                         neither the artist nor the song title appears)  -> check the credit by hand
  Extra: 'ok' rows whose YouTube title also names other catalog artists that are not credited are listed
  under "possible missing co-artists" (informational; featured guests are common).
Python stdlib only.
"""
import argparse, datetime, json, pathlib, re, sys, unicodedata

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

R = pathlib.Path(__file__).resolve().parent.parent

FIN = str.maketrans("ךםןףץ", "כמנפצ")
MARKS_RE = re.compile(r"[\u0591-\u05C7\u0300-\u036f]")
QUOTE_RE = re.compile("[\u05F3\u05F4\"'`\u00b4\u2019\u2018\u201c\u201d\u05f3\u05f4]")
PUNCT_RE = re.compile(r"[\-\u2010-\u2015_.,!?:;()\[\]{}/\\|&+*#@<>~=^%$\u2022\u00b7\u2026\u05BE]")
HEB_RE = re.compile(r"[\u05D0-\u05EA]")
PREFIX1 = set("ובלהמשכ")

# honorific / generic words dropped to create extra name variants (normalised forms)
GENERIC = {norm_w for norm_w in (
    "מקהלת", "מקהלה", "החזן", "חזן", "הרב", "רבי", "ר", "הרהג", "הרה", "הגאון", "הגרב", "התורן", "ילדי", "בני",
    "choir", "the", "rabbi", "rav", "reb", "cantor", "chazzan", "chazan", "hazzan", "hazan", "chazzen", "r",
    "and", "feat", "ft", "with", "של", "ו",
)}
GENERIC = {w.translate(FIN) for w in GENERIC}


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or ""))
    s = MARKS_RE.sub("", s)
    s = QUOTE_RE.sub("", s)
    s = PUNCT_RE.sub(" ", s)
    s = s.translate(FIN).lower()
    return re.sub(r"\s+", " ", s).strip()


def toks(s):
    n = norm(s)
    return n.split(" ") if n else []


def forms_of(tokens):
    """All forms a text token may take (Hebrew one/two-letter prefix removed)."""
    out = set()
    for t in tokens:
        out.add(t)
        if HEB_RE.search(t):
            if len(t) >= 4 and t[0] in PREFIX1:
                out.add(t[1:])
            if len(t) >= 5 and t[0] in PREFIX1 and t[1] in PREFIX1:
                out.add(t[2:])
    return out


class Text:
    """Pre-processed haystack."""

    def __init__(self, s):
        self.raw = s or ""
        self.toks = toks(s)
        self.forms = forms_of(self.toks)
        self.squash = "".join(self.toks)

    def has(self, vt):
        """vt: tuple of variant tokens. True when the variant is present (token-aware)."""
        if not vt or not self.toks:
            return False
        if len(vt) == 1:
            return vt[0] in self.forms
        if all(t in self.forms for t in vt):
            return True
        sq = "".join(vt)
        return len(sq) >= 8 and sq in self.squash


def variants_for(a):
    """-> (strong:set[tuple], weak:set[str]) for one artist record."""
    typ = a.get("type", "solo")
    names = [a.get("name", ""), a.get("nameEn", "")]
    aliases = list(a.get("aliases", []) or [])
    strong, weak = set(), set()
    own_one_word = False
    for nm in names + aliases:
        t = tuple(toks(nm))
        if not t:
            continue
        is_alias = nm in aliases and nm not in names
        core = tuple(x for x in t if x not in GENERIC) or t
        for cand in {t, core}:
            if len(cand) >= 2:
                strong.add(cand)
            elif len(cand) == 1:
                w = cand[0]
                if nm in names and cand is t and len(t) == 1:
                    own_one_word = True
                    if len(w) >= 3:
                        strong.add(cand)
                elif is_alias and len(w) >= 4:
                    strong.add(cand)
                elif typ in ("choir", "group") and cand is core and len(w) >= 4:
                    strong.add(cand)
        if len(t) >= 2:
            for w in core:
                if len(w) >= 4 and w not in GENERIC:
                    weak.add(w)
    return strong, weak


def build_index(artists):
    idx = {}
    tokowners = {}
    for a in artists:
        s, w = variants_for(a)
        idx[a["id"]] = {"strong": s, "weak": w, "a": a}
        for v in s:
            for t in v:
                tokowners.setdefault(t, set()).add(a["id"])
        for t in w:
            tokowners.setdefault(t, set()).add(a["id"])
    for aid, e in idx.items():
        # weak tokens must be unique to this artist and not equal to a strong one-word variant of another artist
        e["weak"] = {t for t in e["weak"] if tokowners.get(t, set()) <= {aid}}
        # other-artist detection must be conservative: drop one-word strong variants shared with another artist
        e["strong"] = {v for v in e["strong"] if len(v) > 1 or tokowners.get(v[0], set()) <= {aid}}
    return idx


def match_artist(e, texts):
    """-> ('strong'|'weak'|None, where, variant)"""
    for where, tx in texts:
        for v in sorted(e["strong"], key=lambda x: (-len(x), x)):
            if tx.has(v):
                return "strong", where, " ".join(v)
    for where, tx in texts:
        for w in sorted(e["weak"]):
            if w in tx.forms:
                return "weak", where, w
    return None, "", ""


def title_matches(song, ytt):
    """Does the song's own title (Hebrew or Latin) appear in the YouTube title?"""
    for cand in (song.get("title", ""), song.get("titleEn", "")):
        t = [x for x in toks(cand) if len(x) >= 2 and x not in GENERIC]
        if not t:
            continue
        have = sum(1 for x in t if x in ytt.forms)
        if have >= max(1, (len(t) * 6 + 9) // 10 if len(t) > 2 else len(t)):
            return True
    return False


def audit(cat):
    arts = {a["id"]: a for a in cat.get("artists", [])}
    idx = build_index(cat.get("artists", []))
    rows, counts = [], {"ok": 0, "weak": 0, "unrecognized-channel": 0, "suspicious": 0}
    extra = []
    for s in cat.get("songs", []):
        v = s.get("verified") or {}
        ytt, ytc = Text(v.get("ytTitle", "")), Text(v.get("ytChannel", ""))
        texts = [("title", ytt), ("channel", ytc)]
        names = [arts[i]["name"] if i in arts else f"?{i}" for i in s.get("artistIds", [])]
        best, where, via = None, "", ""
        for aid in s.get("artistIds", []):
            if aid not in idx:
                continue
            lvl, w, var = match_artist(idx[aid], texts)
            if lvl == "strong" and best != "strong":
                best, where, via = lvl, w, var
            elif lvl == "weak" and best is None:
                best, where, via = lvl, w, var
        others = []
        for aid, e in idx.items():
            if aid in s.get("artistIds", []):
                continue
            lvl, w, var = match_artist({"strong": e["strong"], "weak": set()}, texts)
            if lvl == "strong":
                others.append(f"{e['a']['name']} ({aid})")
        reason = ""
        if not v.get("ytTitle"):
            level, reason = "suspicious", "song has no verified.ytTitle (cannot audit)"
        elif best == "strong":
            level = "ok"
            reason = f"matched '{via}' in {where}"
            if others and where == "channel" and not any(
                    match_artist(idx[i], [("title", ytt)])[0] == "strong" for i in s.get("artistIds", []) if i in idx):
                extra.append((s, names, others))
        elif best == "weak":
            level, reason = "weak", f"only partial name '{via}' found in {where}"
        else:
            tm = title_matches(s, ytt)
            if others:
                level = "suspicious"
                reason = "credited artist not named; the video names: " + ", ".join(others[:4])
            elif tm:
                level = "unrecognized-channel"
                reason = "credited artist not named, but the song title matches the video title; channel looks like a label/fan channel"
            else:
                level = "suspicious"
                reason = "neither the credited artist nor the song title appear in the YouTube title/channel"
        counts[level] += 1
        row = {"songId": s["id"], "title": s.get("title", ""), "titleEn": s.get("titleEn", ""),
               "artists": names, "artistIds": s.get("artistIds", []), "youtubeId": s.get("youtubeId", ""),
               "ytTitle": v.get("ytTitle", ""), "ytChannel": v.get("ytChannel", ""), "level": level,
               "reason": reason}
        if others and level != "suspicious":
            row["alsoNames"] = others
        rows.append(row)
    return rows, counts, extra


def esc(x):
    return str(x).replace("|", "\\|").replace("\n", " ")


def write_reports(rows, counts, extra, out_dir, catalog_path, with_all):
    out_dir.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now().isoformat(timespec="seconds")
    total = len(rows)
    flagged = [r for r in rows if r["level"] != "ok"]
    j = {"generatedAt": now, "catalog": str(catalog_path), "total": total, "counts": counts,
         "rows": rows if with_all else flagged,
         "possibleMissingCoArtists": [{"songId": s["id"], "artists": n, "alsoNames": o} for s, n, o in extra]}
    (out_dir / "attribution.json").write_text(json.dumps(j, ensure_ascii=False, indent=1), encoding="utf-8")
    L = ["# Attribution audit", "",
         f"generated {now} - {total} songs - rules: see docstring of tools/audit_attribution.py", "",
         "| level | songs |", "|---|---|"]
    for k in ("ok", "weak", "unrecognized-channel", "suspicious"):
        L.append(f"| {k} | {counts[k]} |")
    L.append("")
    for lvl, head in (("suspicious", "Suspicious - verify the credit by hand (fix artistIds or drop / blocklist the video)"),
                      ("unrecognized-channel", "Unrecognized channel - title matches, channel is a label/fan/studio"),
                      ("weak", "Weak - only part of the artist name is present")):
        sel = [r for r in rows if r["level"] == lvl]
        L += [f"## {head} ({len(sel)})", ""]
        if not sel:
            L += ["(none)", ""]
            continue
        L += ["| song id | title | credited | YouTube title | channel | youtubeId | reason |", "|---|---|---|---|---|---|---|"]
        for r in sel:
            L.append(f"| {esc(r['songId'])} | {esc(r['title'])} | {esc(', '.join(r['artists']))} | {esc(r['ytTitle'])} | "
                     f"{esc(r['ytChannel'])} | {r['youtubeId']} | {esc(r['reason'])} |")
        L.append("")
    L += [f"## Possible missing co-artists ({len(extra)}) - credited artist matched only via channel while the title names others", ""]
    for s, n, o in extra:
        L.append(f"- {s['id']}: credited {', '.join(n)}; title also names {', '.join(o[:4])}")
    L.append("")
    (out_dir / "attribution.md").write_text("\n".join(L), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--catalog", default=str(R / "data" / "catalog.json"))
    ap.add_argument("--out-dir", default=str(R / "_dev" / "audit"))
    ap.add_argument("--all", action="store_true", help="include ok rows in the JSON report")
    ap.add_argument("--strict", action="store_true", help="exit 1 if any suspicious row")
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args()
    try:
        cat = json.loads(pathlib.Path(a.catalog).read_text(encoding="utf-8"))
    except Exception as e:
        print("cannot read catalog:", e)
        return 2
    rows, counts, extra = audit(cat)
    write_reports(rows, counts, extra, pathlib.Path(a.out_dir), a.catalog, a.all)
    print("attribution:", ", ".join(f"{k}={v}" for k, v in counts.items()), f"(of {len(rows)} songs)")
    if not a.quiet:
        for r in rows:
            if r["level"] == "suspicious":
                print(" SUSPICIOUS", r["songId"], "|", r["ytTitle"][:70], "|", r["ytChannel"], "|", r["reason"][:90])
    return 1 if (a.strict and counts["suspicious"]) else 0


if __name__ == "__main__":
    sys.exit(main())
