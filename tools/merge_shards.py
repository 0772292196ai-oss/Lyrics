"""Merge data/base.json + data/shards/*.json into data/catalog.json (deterministic, atomic write).

Usage: python tools/merge_shards.py [--only name1,name2] [--out PATH] [--dry]

Rules
  * Shards are applied in sorted filename order (the legacy shard 'songs1' first, so its ids never change).
  * artists / albums / playlists: de-duplicated by id, first definition wins.
  * songs: de-duplicated by youtubeId (first wins). If a different song already owns the same song id, the
    newcomer gets the id '<id>-<4 chars of its youtubeId>' (numeric suffix if still taken).
  * Playlist songIds are re-mapped for renamed/duplicate songs; ids that do not exist are removed;
    playlists with fewer than 3 songs are dropped.
  * Artists used by no song are dropped, albums with no songs are dropped, album artistIds are limited
    to kept artists (an album without any kept artist is dropped).
  * --only a,b   merge only these shards (isolated test of one segment);  --out PATH  write elsewhere
    (default data/catalog.json);  --dry  print statistics only.
  * data/blocklist.json  {"ids": [youtubeIds], "notes": {id: reason}}: songs whose youtubeId is listed are skipped
    (also when they come from base.json) and therefore vanish from playlists too. Optional file.
Safe to run concurrently: output is identical for identical inputs and is written atomically.
"""
import json, glob, pathlib, datetime, sys, os, re, argparse

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

D = pathlib.Path(__file__).parent.parent / "data"


def load(p):
    with open(p, encoding="utf8") as f:
        return json.load(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()

    b = load(D / "base.json")
    for k in ("artists", "albums", "songs", "playlists"):
        b.setdefault(k, [])
    # blocklist: data/blocklist.json {"ids": [youtubeIds], "notes": {id: reason}} -> those videos never enter the catalog
    blocked = set()
    try:
        blocked = set(load(D / "blocklist.json").get("ids", []))
    except FileNotFoundError:
        pass
    except Exception as e:
        print("NOTE: blocklist.json unreadable, ignored:", e)
    blocked_hit = []
    b["songs"] = [s for s in b["songs"] if s["youtubeId"] not in blocked or blocked_hit.append(s["youtubeId"])]
    seen = {k: {x["id"] for x in b[k]} for k in ("artists", "albums", "songs", "playlists")}
    yt_owner = {s["youtubeId"]: s["id"] for s in b["songs"]}

    files = sorted(glob.glob(str(D / "shards" / "*.json")),
                   key=lambda f: (0 if pathlib.Path(f).stem == "songs1" else 1, pathlib.Path(f).stem))
    only = {x for x in a.only.split(",") if x}
    if only:
        files = [f for f in files if pathlib.Path(f).stem in only]
    notes = []
    dups = {}

    for f in files:
        stem = pathlib.Path(f).stem
        try:
            s = load(f)
        except Exception as e:
            notes.append(f"SKIPPED unreadable shard {stem}: {e}")
            continue
        remap = {}
        for k in ("artists", "albums"):
            for x in s.get(k, []):
                if x["id"] in seen[k]:
                    continue
                seen[k].add(x["id"])
                b[k].append(x)
        for x in s.get("songs", []):
            ytid, sid = x["youtubeId"], x["id"]
            if ytid in blocked:  # playlist references vanish in the finalize step (unknown ids are removed)
                blocked_hit.append(ytid)
                continue
            if ytid in yt_owner:
                remap[sid] = yt_owner[ytid]
                dups.setdefault(stem, []).append(ytid)
                continue
            if sid in seen["songs"]:
                suf = re.sub(r"[^a-z0-9]", "", ytid[:6].lower()) or "x"
                cand, n = f"{sid}-{suf}", 2
                while cand in seen["songs"]:
                    cand = f"{sid}-{suf}-{n}"
                    n += 1
                notes.append(f"song id collision {sid} -> {cand} (shard {stem})")
                remap[sid] = cand
                x = dict(x, id=cand)
                sid = cand
            seen["songs"].add(sid)
            yt_owner[ytid] = sid
            b["songs"].append(x)
        for p in s.get("playlists", []):
            if p["id"] in seen["playlists"]:
                continue
            seen["playlists"].add(p["id"])
            b["playlists"].append(dict(p, songIds=[remap.get(i, i) for i in p.get("songIds", [])]))

    # ---- finalize: drop orphans, fix references ----
    ids = {s["id"] for s in b["songs"]}
    used_art = {x for s in b["songs"] for x in s.get("artistIds", [])}
    dropped_art = [x["id"] for x in b["artists"] if x["id"] not in used_art]
    b["artists"] = [x for x in b["artists"] if x["id"] in used_art]
    kept_art = {x["id"] for x in b["artists"]}
    used_alb = {s["albumId"] for s in b["songs"] if s.get("albumId")}
    albs = []
    for x in b["albums"]:
        if x["id"] not in used_alb:
            continue
        x = dict(x, artistIds=[i for i in x.get("artistIds", []) if i in kept_art])
        if x["artistIds"]:
            albs.append(x)
    b["albums"] = albs
    alb_ids = {x["id"] for x in albs}
    for s in b["songs"]:
        if s.get("albumId") and s["albumId"] not in alb_ids:
            s["albumId"] = None
    pls = []
    for p in b["playlists"]:
        sids = [i for i in dict.fromkeys(p.get("songIds", [])) if i in ids]
        if len(sids) >= 3:
            pls.append(dict(p, songIds=sids))
        else:
            notes.append(f"playlist {p['id']} dropped (<3 existing songs)")
    b["playlists"] = pls
    b["updated"] = datetime.date.today().isoformat()
    b["version"] = 1

    stats = {k: len(b[k]) for k in ("artists", "albums", "songs", "playlists")}
    print(stats, "shards:", [pathlib.Path(f).stem for f in files])
    if dropped_art:
        print("dropped unused artists:", dropped_art)
    for stem, lst in dups.items():
        print(f"NOTE: shard {stem}: {len(lst)} song(s) ignored because their youtubeId already exists in an earlier shard, e.g. {lst[:5]}")
    if blocked_hit:
        print(f"NOTE: {len(set(blocked_hit))} blocklisted video(s) skipped (data/blocklist.json): {sorted(set(blocked_hit))[:8]}")
    for n in notes:
        print("NOTE:", n)
    if a.dry:
        return
    out = pathlib.Path(a.out) if a.out else D / "catalog.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp-" + str(os.getpid()))
    with open(tmp, "w", encoding="utf8") as f:
        json.dump(b, f, ensure_ascii=False, indent=1)
    os.replace(tmp, out)


if __name__ == "__main__":
    main()
