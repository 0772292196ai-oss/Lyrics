import json,re,sys,pathlib
p=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path(__file__).parent.parent/"data/catalog.json"
c=json.load(open(p,encoding="utf8")); E=[]
def ids(k):
    l=[x.get("id") for x in c.get(k,[])]
    if len(l)!=len(set(l)): E.append(f"duplicate ids in {k}")
    for i in l:
        if not i or not re.fullmatch(r"[a-z0-9-]+",i): E.append(f"bad id {k}:{i}")
    return set(l)
cat,art,alb,son=ids("categories"),ids("artists"),ids("albums"),ids("songs"); ids("playlists")
yt=set(); used=set()
for s in c["songs"]:
    if not s.get("title"):E.append("empty title "+s["id"])
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}",s.get("youtubeId","")):E.append("bad yt "+s["id"])
    if s["youtubeId"] in yt:E.append("dup yt "+s["youtubeId"])
    yt.add(s["youtubeId"])
    for a in s["artistIds"]:
        used.add(a)
        if a not in art:E.append(f"{s['id']}: artist {a}")
    if s.get("albumId") and s["albumId"] not in alb:E.append(f"{s['id']}: album")
    for k in s.get("categories",[])+s.get("occasions",[]):
        if k not in cat:E.append(f"{s['id']}: cat {k}")
for p_ in c["playlists"]:
    if not p_.get("title"):E.append("playlist title")
    for i in p_["songIds"]:
        if i not in son:E.append(f"playlist {p_['id']}: {i}")
for a in c["artists"]:
    if not a.get("name"):E.append("artist name")
    if a["id"] not in used:E.append("orphan artist "+a["id"])
for a in c["albums"]:
    for i in a["artistIds"]:
        if i not in art:E.append("album artist "+i)
print("songs",len(son),"artists",len(art),"albums",len(alb),"errors",len(E))
for e in E:print(" -",e)
sys.exit(1 if E else 0)
