"""Add automatic playlists (ids start with 'auto-') to data/catalog.json. Run AFTER tools/merge_shards.py.

Usage:  python tools/auto_playlists.py [--catalog PATH] [--dry]

Idempotent: first removes every playlist whose id starts with 'auto-', then adds again; curated playlists
(any other id) are never touched.  Creates
  auto-new               the 40 most recently added songs (addedAt, then year, newest first)
  auto-featured          all songs flagged featured (needs >= 3)
  auto-cat-<id>          one per category / occasion with >= 8 songs: top 40 (featured first, newest year, title)
  auto-artist-<id>       for the 12 artists with the most songs (only artists with >= 8 songs)
Titles/descriptions are Hebrew, built from the category / artist names in the catalog.
Exit code 0; 2 when the catalog cannot be read.  Python stdlib only.
"""
import argparse, json, os, pathlib, sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

R = pathlib.Path(__file__).resolve().parent.parent
MIN_SONGS, TOP_N, NEW_N, ARTISTS_N = 8, 40, 40, 12

# special titles / descriptions (everything else: "מיטב: <name>")
SPECIAL = {
    "vocal": ("ווקאלי — ללא כלי נגינה", "שירים בקול בלבד, ללא כלי נגינה — מתאים לימי הספירה ולשלושת השבועות."),
    "kids": ("מיטב: ילדים ומקהלות", "מקהלות ילדים ושירי ילדים אהובים מכל העולמות."),
    "nigunim": ("מיטב: ניגונים", "ניגונים ללא מילים ולבבות פתוחים, לשעת התעוררות והתבוננות."),
    "chazzanut": ("מיטב: חזנות", "חזנות ותפילה בקולם של חזנים גדולים."),
    "boidem": ("מיטב: בוידעם — קלאסיקות", "קלאסיקות נוסטלגיות שכולם מכירים מהבוידעם."),
    "kumzitz": ("מיטב: קומזיץ", "שירי קומזיץ לשירה משותפת."),
    "wedding": ("מיטב: חתונה וריקודים", "שירי חתונה, מחולות וריקודים למסיבות שמחה."),
    "shabbat": ("מיטב: שבת וזמירות", "זמירות ושירי שבת לשולחן השבת."),
    "yerushalayim": ("מיטב: ירושלים וגאולה", "שירי כיסופים לירושלים, לבית המקדש ולגאולה."),
}


def pick(c, key):
    return c.get(key) or ""


def sort_key(s):
    return (0 if s.get("featured") else 1, -(s.get("year") or 0), s.get("title", ""), s["id"])


def build(cat):
    songs = cat.get("songs", [])
    arts = {a["id"]: a for a in cat.get("artists", [])}
    cname = {c["id"]: c["name"] for c in cat.get("categories", [])}
    out = []

    new = sorted(songs, key=lambda s: (s.get("addedAt") or "", s.get("year") or 0, s["id"]), reverse=True)[:NEW_N]
    if len(new) >= 3:
        out.append({"id": "auto-new", "title": "חדש באתר", "description": f"{len(new)} השירים שנוספו לאחרונה לאתר.",
                    "songIds": [s["id"] for s in new]})
    feat = sorted([s for s in songs if s.get("featured")], key=sort_key)
    if len(feat) >= 3:
        out.append({"id": "auto-featured", "title": "שירים נבחרים", "description": "השירים הבולטים והאהובים ביותר בקטלוג.",
                    "songIds": [s["id"] for s in feat]})

    for cid, nm in cname.items():
        sel = [s for s in songs if cid in s.get("categories", []) or cid in s.get("occasions", [])]
        if len(sel) < MIN_SONGS:
            continue
        sel.sort(key=sort_key)
        title, desc = SPECIAL.get(cid, (f"מיטב: {nm}", f"מבחר שירי {nm} מתוך הקטלוג, הנבחרים והחדשים בראש."))
        out.append({"id": f"auto-cat-{cid}", "title": title, "description": desc, "songIds": [s["id"] for s in sel[:TOP_N]]})

    cnt = {}
    for s in songs:
        for a in s.get("artistIds", []):
            cnt[a] = cnt.get(a, 0) + 1
    top = sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0]))[:ARTISTS_N]
    for aid, n in top:
        if n < MIN_SONGS or aid not in arts:
            continue
        sel = sorted([s for s in songs if aid in s.get("artistIds", [])], key=sort_key)
        nm = arts[aid]["name"]
        out.append({"id": f"auto-artist-{aid}", "title": f"מיטב {nm}", "description": f"{min(n, TOP_N)} משיריו של {nm} בקטלוג, הנבחרים והחדשים בראש.",
                    "songIds": [s["id"] for s in sel[:TOP_N]]})
    for p in out:
        p["auto"] = True
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--catalog", default=str(R / "data" / "catalog.json"))
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    path = pathlib.Path(a.catalog)
    try:
        cat = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        print("cannot read catalog:", e)
        return 2
    curated = [p for p in cat.get("playlists", []) if not str(p.get("id", "")).startswith("auto-")]
    auto = build(cat)
    cat["playlists"] = curated + auto
    print(f"auto playlists: {len(auto)} (curated kept: {len(curated)}) -> " + ", ".join(p["id"].replace("auto-", "") for p in auto))
    if not a.dry:
        tmp = path.with_name(path.name + ".tmp-" + str(os.getpid()))
        tmp.write_text(json.dumps(cat, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
