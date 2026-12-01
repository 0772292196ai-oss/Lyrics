"""Build data/shards/<name>.json from spec files under _dev/specs/, verifying every YouTube ID.

Usage:  python tools/build_shard.py <name>

Spec files (UTF-8, '|' separated, lines starting with '#' and blank lines are ignored):
  _dev/specs/artists.tsv           SHARED pre-existing artists (do not edit; add new artists to <name>.artists.tsv)
  _dev/specs/<name>.artists.tsv    NEW artists of this segment, columns:
        id|name(he)|nameEn|aliases(comma)|type(solo|choir|group|composer)|tags(comma, category ids)
  _dev/specs/<name>.tsv            songs, columns:
        ytid|title|titleEn|artistIds(comma)|categories(comma)|occasions(comma)|kind|year|albumId|featured
        (columns 9 albumId and 10 featured(=1) are optional)
  _dev/specs/<name>.albums.tsv     albums, columns:  id|title|artistIds(comma)|year
  _dev/specs/<name>.playlists.tsv  playlists, columns:  id|title|description|ytid1,ytid2,ytid3,...

Artists referenced by a song may be defined in ANY of: <name>.artists.tsv, artists.tsv, or another segment's
*.artists.tsv (so segments can reuse each other's artists). The shard only contains artists / albums that
are actually referenced by emitted songs.

Verification: every ytid is checked (YouTube oEmbed, falling back to noembed.com). 200 = ok, 404/401 = dropped,
transient errors (network/429/5xx) are retried and, if they persist, the song is skipped WITHOUT being cached
(re-run later). Results are cached in _dev/verify-cache-<name>.json (all verify-cache*.json files are read).

Exit code 1 if any spec error was found (valid rows are still written). Output is written atomically.
"""
import sys, json, time, datetime, pathlib, re, os, glob

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from verify_youtube import check

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

R = pathlib.Path(__file__).parent.parent
SP = R / "_dev" / "specs"
KINDS = {"studio", "live", "vocal", "instrumental", "kids", "nigun", "chazzanut", "dance"}
TYPES = {"solo", "choir", "group", "composer"}
YT_RE = re.compile(r"[A-Za-z0-9_-]{11}")
SLUG_RE = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
THROTTLE = 1.5  # seconds between network checks (be polite; several agents run in parallel)


def rows(path):
    path = pathlib.Path(path)
    if not path.exists():
        return
    with open(path, encoding="utf8") as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip("\r\n")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            yield n, [x.strip() for x in line.split("|")]


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def csv(s):
    return [x.strip() for x in s.split(",") if x.strip()]


def atomic_write(path, obj):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp-" + str(os.getpid()))
    with open(tmp, "w", encoding="utf8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def transient(st):
    return st == 0 or st == 429 or st >= 500


def main(name):
    today = datetime.date.today().isoformat()
    errors, warns, dropped, skipped = [], [], [], []
    base = json.load(open(R / "data/base.json", encoding="utf8"))
    cats = {c["id"] for c in base["categories"]}

    # ---- verification caches: read every verify-cache*.json, write only our own ----
    own_f = R / "_dev" / f"verify-cache-{name}.json"
    cache, own = {}, {}
    for f in sorted(glob.glob(str(R / "_dev" / "verify-cache*.json"))):
        try:
            d = json.load(open(f, encoding="utf8"))
        except Exception:
            continue
        cache.update(d)
        if pathlib.Path(f) == own_f:
            own = dict(d)

    # ---- artists (own file first, then shared, then other segments) ----
    A = {}

    def load_artists(path, report):
        for n, p in rows(path):
            tag = f"{pathlib.Path(path).name}:{n}"
            if len(p) < 6:
                report and errors.append(f"{tag}: artist needs 6 columns")
                continue
            i, nm, ne, al, ty, tg = p[:6]
            if not SLUG_RE.fullmatch(i) or not nm or ty not in TYPES:
                report and errors.append(f"{tag}: bad artist id/name/type ({i}|{nm}|{ty})")
                continue
            bad = [t for t in csv(tg) if t not in cats]
            if bad:
                report and errors.append(f"{tag}: unknown category tag(s) {bad}")
                continue
            if i in A:
                continue
            A[i] = {"id": i, "name": nm, "nameEn": ne, "aliases": csv(al), "type": ty, "tags": csv(tg)}

    load_artists(SP / f"{name}.artists.tsv", True)
    load_artists(SP / "artists.tsv", True)
    for f in sorted(glob.glob(str(SP / "*.artists.tsv"))):
        load_artists(f, False)

    # ---- albums ----
    AL = {}
    for n, p in rows(SP / f"{name}.albums.tsv"):
        tag = f"{name}.albums.tsv:{n}"
        if len(p) < 4:
            errors.append(f"{tag}: album needs 4 columns")
            continue
        i, t, ar, y = p[:4]
        ids_ = csv(ar)
        if not SLUG_RE.fullmatch(i) or not t or not ids_:
            errors.append(f"{tag}: bad album id/title/artists")
            continue
        miss = [x for x in ids_ if x not in A]
        if miss:
            errors.append(f"{tag}: unknown artist(s) {miss}")
            continue
        if y and not re.fullmatch(r"(19[4-9]\d|20[0-3]\d)", y):
            errors.append(f"{tag}: bad year {y}")
            continue
        AL[i] = {"id": i, "title": t, "artistIds": ids_, "year": int(y) if y else None}

    # ---- songs ----
    songs, used_ids, seen_yt = [], set(), set()
    for n, p in rows(SP / f"{name}.tsv"):
        tag = f"{name}.tsv:{n}"
        if len(p) < 8:
            errors.append(f"{tag}: need >=8 columns, got {len(p)}")
            continue
        yt, t, te, a, c, o, k, y = p[:8]
        alb = p[8] if len(p) > 8 else ""
        feat = (p[9] if len(p) > 9 else "").lower() in ("1", "true", "yes")
        aid, cl, ol = csv(a), csv(c), csv(o)
        if not YT_RE.fullmatch(yt):
            errors.append(f"{tag}: bad youtube id '{yt}'")
            continue
        if yt in seen_yt:
            warns.append(f"{tag}: duplicate youtube id {yt} in this file (ignored)")
            continue
        if not t:
            errors.append(f"{tag}: empty title")
            continue
        if not aid or any(x not in A for x in aid):
            errors.append(f"{tag}: unknown/missing artist(s) {[x for x in aid if x not in A] or '(none)'} for {yt}")
            continue
        badc = [x for x in cl + ol if x not in cats]
        if badc:
            errors.append(f"{tag}: unknown category/occasion {badc}")
            continue
        if k not in KINDS:
            errors.append(f"{tag}: bad kind '{k}' (allowed: {sorted(KINDS)})")
            continue
        if y and not re.fullmatch(r"(19[4-9]\d|20[0-3]\d)", y):
            errors.append(f"{tag}: bad year '{y}'")
            continue
        if alb and alb not in AL:
            warns.append(f"{tag}: album '{alb}' not defined in {name}.albums.tsv -> albumId=None")
            alb = ""
        seen_yt.add(yt)

        if yt in cache:
            st, ytt, ch = cache[yt]
        else:
            st, ytt, ch = 0, "", ""
            for attempt in range(4):
                st, ytt, ch = check(yt)
                if not transient(st):
                    break
                time.sleep(3 * (attempt + 1))
            time.sleep(THROTTLE)
            if transient(st):
                skipped.append((yt, t, st))
                continue
            own[yt] = [st, ytt, ch]
            cache[yt] = own[yt]
            atomic_write(own_f, own)
        if st != 200:
            dropped.append((yt, t, st))
            continue

        sid = slug(aid[0] + "-" + (te if slug(te) else yt)) or yt.lower()
        b0, m = sid, 2
        while sid in used_ids:
            sid = f"{b0}-{m}"
            m += 1
        used_ids.add(sid)
        songs.append({
            "id": sid, "title": t, "titleEn": te, "artistIds": aid, "albumId": alb or None,
            "categories": cl, "occasions": ol, "kind": k, "year": int(y) if y else None,
            "youtubeId": yt, "durationSec": None, "credits": {}, "featured": feat, "addedAt": today,
            "verified": {"ytTitle": ytt, "ytChannel": ch, "checkedAt": today},
        })

    # ---- keep only referenced albums / artists ----
    alb_used = {s["albumId"] for s in songs if s["albumId"]}
    albums = [AL[i] for i in AL if i in alb_used]
    art_used = {x for s in songs for x in s["artistIds"]} | {x for al in albums for x in al["artistIds"]}
    artists = [A[i] for i in A if i in art_used]

    # ---- playlists ----
    yt2id = {s["youtubeId"]: s["id"] for s in songs}
    playlists = []
    for n, p in rows(SP / f"{name}.playlists.tsv"):
        tag = f"{name}.playlists.tsv:{n}"
        if len(p) < 4:
            errors.append(f"{tag}: playlist needs 4 columns")
            continue
        i, t, d, ys = p[:4]
        if not SLUG_RE.fullmatch(i) or not t:
            errors.append(f"{tag}: bad playlist id/title")
            continue
        ids_ = [yt2id[y] for y in csv(ys) if y in yt2id]
        lost = [y for y in csv(ys) if y not in yt2id]
        if lost:
            warns.append(f"{tag}: {len(lost)} ytid(s) not among this shard's verified songs: {lost[:5]}")
        if len(ids_) < 3:
            warns.append(f"{tag}: playlist '{i}' has <3 resolved songs -> skipped")
            continue
        playlists.append({"id": i, "title": t, "description": d, "songIds": list(dict.fromkeys(ids_))})

    atomic_write(R / "data" / "shards" / f"{name}.json",
                 {"artists": artists, "albums": albums, "songs": songs, "playlists": playlists})
    print(f"shard {name}: songs={len(songs)} artists={len(artists)} albums={len(albums)} playlists={len(playlists)}")
    for label, lst in (("DROPPED (404/401, not embeddable or wrong id)", dropped),
                       ("SKIPPED (transient network error, re-run later)", skipped)):
        if lst:
            print(label + ":")
            for x in lst:
                print("  -", x)
    for w in warns:
        print("WARN:", w)
    for e in errors:
        print("ERROR:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1].startswith("-"):
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
