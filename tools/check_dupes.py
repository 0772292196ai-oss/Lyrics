"""Find duplicates across data/catalog.json, data/shards/*.json and _dev/specs/*.tsv.

Usage:  python tools/check_dupes.py [--out-dir DIR] [--strict] [-q]

Writes _dev/audit/dupes.md (+ dupes.json) with a recommended canonical id for each cluster:
  * ARTISTS   different ids that are probably the same person/choir: overlapping normalised name / nameEn / alias
              (honorifics and 'choir' stripped, Hebrew+Latin; final letters folded; same word set in any order)
              confidence: high = a primary name equals another artist's name/alias; medium = only aliases overlap;
              possible = very similar Latin names.  Canonical = id from the shared specs/artists.tsv, else the one
              with most songs, else the shortest id.  Also lists one id defined twice with conflicting names.
  * SONGS     same normalised title (Hebrew title or titleEn) + same first artist but different youtubeIds
              (re-uploads, live/studio versions, lyric videos).  Recommendation prefers a video whose channel names the
              artist, then kind=studio, then the entry already in the catalog.  Also lists the SAME youtubeId used by
              several shards/spec files (merge keeps only the first).
  * ALBUMS    same normalised title for (the same / a duplicate) artist under different album ids.
  * PLAYLISTS near-duplicate ids/titles or >=70% identical video sets ('auto-*' playlists are ignored).
Exit code 0 normally; --strict -> 1 when a high-confidence cluster exists.  Python stdlib only.
"""
import argparse, datetime, difflib, glob, json, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from audit_attribution import norm, toks, GENERIC, build_index, match_artist, Text  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

R = pathlib.Path(__file__).resolve().parent.parent
SP = R / "_dev" / "specs"


def rows(path):
    try:
        with open(path, encoding="utf8") as f:
            for n, line in enumerate(f, 1):
                line = line.rstrip("\r\n")
                if line.strip() and not line.lstrip().startswith("#"):
                    yield n, [x.strip() for x in line.split("|")]
    except FileNotFoundError:
        return


def jload(p):
    try:
        return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
    except Exception:
        return {}


class UF:
    def __init__(self):
        self.p = {}

    def f(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def u(self, a, b):
        self.p[self.f(a)] = self.f(b)


def core(s):
    t = [x for x in toks(s) if x not in GENERIC]
    return " ".join(t)


def esc(x):
    return str(x).replace("|", "\\|").replace("\n", " ")


def gather():
    arts = {}   # id -> {id,name,nameEn,aliases,type,src:set}
    songs = []  # {id,title,titleEn,artistIds,youtubeId,kind,src,channel,ytTitle}
    albums = []  # {id,title,artistIds,src}
    pls = []     # {id,title,yt:set,src}
    conflicts = []

    def add_artist(a, src):
        cur = arts.get(a["id"])
        if cur is None:
            arts[a["id"]] = {"id": a["id"], "name": a.get("name", ""), "nameEn": a.get("nameEn", ""),
                             "aliases": list(a.get("aliases", [])), "type": a.get("type", ""), "src": {src}}
        else:
            if norm(cur["name"]) != norm(a.get("name", "")) and a.get("name"):
                conflicts.append((a["id"], cur["name"], a.get("name", ""), src))
            cur["src"].add(src)
            cur["aliases"] = list(dict.fromkeys(cur["aliases"] + list(a.get("aliases", []))))

    cat = jload(R / "data" / "catalog.json")
    for a in cat.get("artists", []):
        add_artist(a, "catalog")
    id2yt = {}
    for s in cat.get("songs", []):
        id2yt[s["id"]] = s["youtubeId"]
        v = s.get("verified") or {}
        songs.append({"id": s["id"], "title": s.get("title", ""), "titleEn": s.get("titleEn", ""),
                      "artistIds": s.get("artistIds", []), "youtubeId": s["youtubeId"], "kind": s.get("kind", ""),
                      "src": "catalog", "channel": v.get("ytChannel", ""), "ytTitle": v.get("ytTitle", "")})
    for a in cat.get("albums", []):
        albums.append({"id": a["id"], "title": a.get("title", ""), "artistIds": a.get("artistIds", []), "src": "catalog"})
    for p in cat.get("playlists", []):
        if not p["id"].startswith("auto-"):
            pls.append({"id": p["id"], "title": p.get("title", ""), "yt": {id2yt[i] for i in p.get("songIds", []) if i in id2yt}, "src": "catalog"})

    for f in sorted(glob.glob(str(R / "data" / "shards" / "*.json"))):
        stem = pathlib.Path(f).stem
        d = jload(f)
        sid2yt = {}
        for a in d.get("artists", []):
            add_artist(a, "shard:" + stem)
        for s in d.get("songs", []):
            sid2yt[s["id"]] = s["youtubeId"]
            v = s.get("verified") or {}
            songs.append({"id": s["id"], "title": s.get("title", ""), "titleEn": s.get("titleEn", ""),
                          "artistIds": s.get("artistIds", []), "youtubeId": s["youtubeId"], "kind": s.get("kind", ""),
                          "src": "shard:" + stem, "channel": v.get("ytChannel", ""), "ytTitle": v.get("ytTitle", "")})
        for a in d.get("albums", []):
            albums.append({"id": a["id"], "title": a.get("title", ""), "artistIds": a.get("artistIds", []), "src": "shard:" + stem})
        for p in d.get("playlists", []):
            if not p["id"].startswith("auto-"):
                pls.append({"id": p["id"], "title": p.get("title", ""), "yt": {sid2yt[i] for i in p.get("songIds", []) if i in sid2yt}, "src": "shard:" + stem})

    for f in sorted(glob.glob(str(SP / "*artists.tsv"))):
        name = pathlib.Path(f).name
        for n, p in rows(f):
            if len(p) >= 5:
                add_artist({"id": p[0], "name": p[1], "nameEn": p[2], "aliases": [x.strip() for x in p[3].split(",") if x.strip()], "type": p[4]},
                           "spec:" + name)
    for f in sorted(glob.glob(str(SP / "*.tsv"))):
        name = pathlib.Path(f).name
        if name.endswith("artists.tsv") or name.endswith("albums.tsv") or name.endswith("playlists.tsv"):
            continue
        for n, p in rows(f):
            if len(p) >= 4 and re.fullmatch(r"[A-Za-z0-9_-]{11}", p[0]):
                songs.append({"id": f"{name}:{n}", "title": p[1], "titleEn": p[2],
                              "artistIds": [x.strip() for x in p[3].split(",") if x.strip()], "youtubeId": p[0],
                              "kind": p[6] if len(p) > 6 else "", "src": "spec:" + name, "channel": "", "ytTitle": ""})
    for f in sorted(glob.glob(str(SP / "*.albums.tsv"))):
        for n, p in rows(f):
            if len(p) >= 3:
                albums.append({"id": p[0], "title": p[1], "artistIds": [x.strip() for x in p[2].split(",") if x.strip()], "src": "spec:" + pathlib.Path(f).name})
    for f in sorted(glob.glob(str(SP / "*.playlists.tsv"))):
        for n, p in rows(f):
            if len(p) >= 4 and not p[0].startswith("auto-"):
                pls.append({"id": p[0], "title": p[1], "yt": {x.strip() for x in p[3].split(",") if x.strip()}, "src": "spec:" + pathlib.Path(f).name})
    return arts, songs, albums, pls, conflicts


def artist_clusters(arts, songcount):
    uf = UF()
    owner = {}   # variant -> {(id, primary?)}
    for a in arts.values():
        prim = {norm(a["name"]), norm(a["nameEn"]), core(a["name"]), core(a["nameEn"])}
        alias = {norm(x) for x in a["aliases"]} | {core(x) for x in a["aliases"]}
        for v in prim | alias:
            if not v or len(v) < 4:
                continue
            owner.setdefault(v, {})
            owner[v][a["id"]] = owner[v].get(a["id"], False) or (v in prim)
        # word-order independent key for multi-word names
        for v in list(prim | alias):
            t = v.split()
            if len(t) >= 2:
                k = "~" + " ".join(sorted(t))
                owner.setdefault(k, {})
                owner[k][a["id"]] = owner[k].get(a["id"], False) or (v in prim)
    reasons = {}
    for v, ids in owner.items():
        if len(ids) < 2:
            continue
        lst = sorted(ids)
        for x in lst[1:]:
            uf.u(lst[0], x)
        prim_n = sum(1 for i in ids if ids[i])
        conf = "high" if prim_n >= 1 and len(ids) >= 2 and any(ids.values()) else "medium"
        reasons.setdefault(uf.f(lst[0]), [])
        reasons.setdefault(("v", v), (conf, lst))
    # fuzzy Latin match -> possible
    ids = sorted(arts)
    fuzzy = []
    for i, x in enumerate(ids):
        nx = core(arts[x]["nameEn"])
        if len(nx) < 6:
            continue
        for y in ids[i + 1:]:
            ny = core(arts[y]["nameEn"])
            if len(ny) < 6 or uf.f(x) == uf.f(y):
                continue
            if difflib.SequenceMatcher(None, nx, ny).ratio() >= 0.9:
                fuzzy.append((x, y))
    groups = {}
    for a in arts:
        groups.setdefault(uf.f(a), set()).add(a)
    out = []
    for g, members in groups.items():
        if len(members) < 2:
            continue
        confs = []
        shared = []
        for k, val in reasons.items():
            if isinstance(k, tuple) and set(val[1]) <= members:
                confs.append(val[0])
                shared.append(k[1].lstrip("~"))
        out.append({"members": sorted(members), "confidence": "high" if "high" in confs else "medium", "shared": sorted(set(shared))})
    for x, y in fuzzy:
        out.append({"members": [x, y], "confidence": "possible", "shared": [core(arts[x]["nameEn"]) + " ~ " + core(arts[y]["nameEn"])]})

    def canon(members):
        def key(i):
            a = arts[i]
            shared = any(s.startswith("spec:artists.tsv") for s in a["src"])
            return (0 if shared else 1, -songcount.get(i, 0), len(i), i)
        return sorted(members, key=key)[0]
    for c in out:
        c["canonical"] = canon(c["members"])
    return out, uf


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out-dir", default=str(R / "_dev" / "audit"))
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args()
    arts, songs, albums, pls, conflicts = gather()

    seen_yt, uniq = set(), []
    yt_src = {}
    for s in songs:
        yt_src.setdefault(s["youtubeId"], []).append(s)
    songcount = {}
    for yt, lst in yt_src.items():
        for x in lst[0]["artistIds"]:
            songcount[x] = songcount.get(x, 0) + 1
    aclusters, uf = artist_clusters(arts, songcount)
    root = lambda i: uf.f(i) if i in uf.p else i  # noqa: E731

    # ---- songs ----
    # one record per youtubeId (first source wins); remember all sources
    byyt = {}
    for s in songs:
        byyt.setdefault(s["youtubeId"], dict(s, srcs=[]))["srcs"].append(s["src"] + ":" + s["id"])
    def segment(src):  # 'shard:x' / 'spec:x.tsv' -> 'x'; catalog is the merge result, not an origin
        k, _, rest = src.partition(":")
        return None if k == "catalog" else re.sub(r"(\.artists|\.albums|\.playlists)?\.tsv$", "", rest)
    same_video = {}
    for yt, v in byyt.items():
        segs = {segment(x.split(":")[0] + ":" + x.split(":")[1]) for x in v["srcs"]} - {None}
        if len(segs) > 1:
            same_video[yt] = v["srcs"]
        key_groups = {}
    for yt, s in byyt.items():
        if not s["artistIds"]:
            continue
        a0 = root(s["artistIds"][0])
        for t in {core(re.sub(r"[\(\[].*?[\)\]]", " ", s["title"])), core(re.sub(r"[\(\[].*?[\)\]]", " ", s["titleEn"]))}:
            if len(t) >= 3:
                key_groups.setdefault((a0, t), set()).add(yt)
    suf = UF()
    for k, ytl in key_groups.items():
        l = sorted(ytl)
        for x in l[1:]:
            suf.u(l[0], x)
    sgroups = {}
    for yt in byyt:
        sgroups.setdefault(suf.f(yt), set()).add(yt)
    arts_idx = build_index([{"id": i, "name": v["name"], "nameEn": v["nameEn"], "aliases": v["aliases"], "type": v["type"] or "solo"} for i, v in arts.items()])
    sclusters = []
    for g, ytl in sgroups.items():
        if len(ytl) < 2:
            continue
        items = []
        for yt in sorted(ytl):
            s = byyt[yt]
            official = False
            for aid in s["artistIds"]:
                if aid in arts_idx and s["channel"] and match_artist(arts_idx[aid], [("c", Text(s["channel"]))])[0] == "strong":
                    official = True
            items.append((0 if official else 1, 0 if s["kind"] == "studio" else 1, 0 if s["src"] == "catalog" else 1, yt, s, official))
        items.sort(key=lambda x: x[:4])
        best = items[0]
        sclusters.append({"canonical": best[4]["id"], "canonicalYoutubeId": best[3],
                          "items": [{"songId": i[4]["id"], "youtubeId": i[3], "kind": i[4]["kind"], "src": i[4]["src"],
                                     "channel": i[4]["channel"], "officialChannel": i[5], "title": i[4]["title"]} for i in items]})

    # ---- albums ----
    ag = {}
    for al in albums:
        t = core(al["title"])
        for ar in al["artistIds"] or [""]:
            ag.setdefault((root(ar), t), {})[al["id"]] = al
    aldupes = [{"title": list(v.values())[0]["title"], "artist": k[0], "ids": sorted(v), "src": sorted({x["src"] for x in v.values()})}
               for k, v in ag.items() if len(v) > 1 and k[1]]

    # ---- playlists ----
    seg_prefixes = ["hasidic-pop-us", "israeli-haredi", "courts-nigunim", "litvish-boidem-chazzanut", "kids-choirs",
                    "vocal-acapella", "sephardi-haredi", "holidays-shabbat-wedding", "songs1", "songs2", "songs3"]

    def tail(i):
        for p in seg_prefixes:
            if i.startswith(p + "-"):
                return i[len(p) + 1:]
        return i
    pd = {}
    for p in pls:
        pd.setdefault(p["id"], p)
    pl_ids = sorted(pd)
    pldupes = []
    for i, x in enumerate(pl_ids):
        for y in pl_ids[i + 1:]:
            px, py = pd[x], pd[y]
            why = []
            if tail(x) == tail(y):
                why.append("same id apart from the segment prefix")
            elif difflib.SequenceMatcher(None, tail(x), tail(y)).ratio() >= 0.85:
                why.append("very similar ids")
            if norm(px["title"]) and norm(px["title"]) == norm(py["title"]):
                why.append("same title")
            if px["yt"] and py["yt"]:
                j = len(px["yt"] & py["yt"]) / len(px["yt"] | py["yt"])
                if j >= 0.7:
                    why.append(f"{int(j * 100)}% identical videos")
            if why:
                big = max((x, y), key=lambda k: (len(pd[k]["yt"]), k))
                pldupes.append({"ids": [x, y], "why": why, "canonical": big})

    # ---- report ----
    now = datetime.datetime.now().isoformat(timespec="seconds")
    high = [c for c in aclusters if c["confidence"] == "high"]
    L = ["# Duplicate report", "", f"generated {now} - sources: catalog, data/shards, _dev/specs", "",
         f"- artist clusters: {len(aclusters)} (high {len(high)}), id conflicts: {len(conflicts)}",
         f"- song clusters (same title+artist, different video): {len(sclusters)}; same video in several shards/specs: {len(same_video)}",
         f"- album duplicates: {len(aldupes)}; playlist near-duplicates: {len(pldupes)}", ""]
    L += ["## Artists - probably the same person under different ids", ""]
    if aclusters:
        L += ["| confidence | ids | canonical (recommended) | shared names | sources |", "|---|---|---|---|---|"]
        for c in sorted(aclusters, key=lambda c: ({"high": 0, "medium": 1, "possible": 2}[c["confidence"]], c["members"])):
            L.append(f"| {c['confidence']} | {', '.join(c['members'])} | **{c['canonical']}** | {esc(', '.join(c['shared'][:4]))} | "
                     f"{esc('; '.join(sorted({s for m in c['members'] for s in arts[m]['src']})[:6]))} |")
        L.append("")
        L.append("Fix: keep the canonical id, move the other ids' songs to it in the spec rows, and add the other names to its aliases.")
    else:
        L.append("(none)")
    L += ["", "### Same artist id defined with different names", ""]
    L += [f"- {i}: '{a1}' vs '{a2}' ({src})" for i, a1, a2, src in conflicts] or ["(none)"]
    L += ["", "## Songs - same title + first artist under different youtubeIds", ""]
    L.append("(Different kinds - studio vs live, album version vs single - can be legitimately different recordings: review before dropping.)")
    L.append("")
    for c in sclusters:
        L.append(f"- **keep {c['canonical']}** ({c['canonicalYoutubeId']})")
        for it in c["items"]:
            L.append(f"  - {it['songId']} | {esc(it['title'])} | {it['youtubeId']} | {it['kind']} | {it['src']} | channel: {esc(it['channel'])}"
                     f"{' (official)' if it['officialChannel'] else ''}")
    if not sclusters:
        L.append("(none)")
    L += ["", "### Same youtubeId listed in several shards/spec files (merge keeps the first)", ""]
    L += [f"- {yt}: {', '.join(v)}" for yt, v in sorted(same_video.items())] or ["(none)"]
    L += ["", "## Albums - same title for the same artist under different ids", ""]
    L += [f"- '{d['title']}' ({d['artist']}): ids {', '.join(d['ids'])} -> keep {d['ids'][0]}" for d in aldupes] or ["(none)"]
    L += ["", "## Playlists - near duplicates", ""]
    L += [f"- {' / '.join(d['ids'])}: {', '.join(d['why'])} -> keep {d['canonical']}" for d in pldupes] or ["(none)"]
    L.append("")
    out = pathlib.Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "dupes.md").write_text("\n".join(L), encoding="utf-8")
    summary = {"artistClusters": len(aclusters), "artistClustersHigh": len(high), "idConflicts": len(conflicts),
               "songClusters": len(sclusters), "sameVideoMultiSource": len(same_video), "albumDupes": len(aldupes),
               "playlistDupes": len(pldupes)}
    (out / "dupes.json").write_text(json.dumps({"generatedAt": now, "summary": summary, "artists": aclusters,
                                                "artistIdConflicts": conflicts, "songs": sclusters,
                                                "sameVideo": same_video, "albums": aldupes, "playlists": pldupes},
                                               ensure_ascii=False, indent=1), encoding="utf-8")
    total = summary["artistClusters"] + summary["songClusters"] + summary["albumDupes"] + summary["playlistDupes"] + summary["idConflicts"]
    print("dupes:", ", ".join(f"{k}={v}" for k, v in summary.items()), f"-> clusters total {total}")
    if not a.quiet:
        for c in aclusters:
            print("  artist", c["confidence"], c["members"], "keep", c["canonical"])
        for c in sclusters:
            print("  song keep", c["canonical"], "also", [i["songId"] for i in c["items"][1:]])
    return 1 if (a.strict and high) else 0


if __name__ == "__main__":
    sys.exit(main())
