"""Check each song's artists against the verified YouTube title/channel. Prints suspicious songs (exit 1 if any)."""
import json,re,sys,pathlib,unicodedata
R=pathlib.Path(__file__).parent.parent
FIN=str.maketrans("ךםןףץ","כמנפצ")
def norm(s):
    s=unicodedata.normalize("NFKD",s or "")
    s=re.sub(r"[\u0591-\u05C7\u0300-\u036f]","",s)
    s=re.sub(r"[\u05F3\u05F4\"'`’‘“”״׳\-–—_.,!?:;()\[\]/\|&]","",s)
    return s.translate(FIN).lower()
c=json.load(open(R/"data/catalog.json",encoding="utf8"))
art={a["id"]:a for a in c["artists"]}
bad=[]
for s in c["songs"]:
    v=s.get("verified",{}); text=norm(v.get("ytTitle",""))+" "+norm(v.get("ytChannel",""))
    ok=False
    for aid in s["artistIds"]:
        a=art[aid]
        cands=[a["name"],a.get("nameEn",""),*a.get("aliases",[])]
        for x in cands:
            n=norm(x)
            if len(n)>=3 and n in text: ok=True
        for w in norm(a.get("nameEn","")).split():
            if len(w)>=4 and w in text: ok=True
    if not ok: bad.append(s)
for s in bad: print("SUSPICIOUS",s["id"],"|",s["youtubeId"],"|",s["artistIds"],"|",s["verified"]["ytTitle"],"|",s["verified"]["ytChannel"])
print("suspicious:",len(bad),"of",len(c["songs"]))
sys.exit(1 if bad else 0)
