"""Verify YouTube IDs via oEmbed. Usage: verify_youtube.py ID [ID...] | --all"""
import ssl, sys, json, time, urllib.request, urllib.error, urllib.parse, pathlib
CTX=ssl.create_default_context()
CTX.verify_flags&=~ssl.VERIFY_X509_STRICT  # keep verification, drop strict-AKI rule (Python 3.13+ issue)
def check_noembed(i):
    """Fallback proxy for networks that filter youtube.com (noembed.com relays YouTube oEmbed)."""
    u="https://noembed.com/embed?url="+urllib.parse.quote("https://www.youtube.com/watch?v="+i,safe="")
    try:
        with urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"catalog-verifier/1.0"}),timeout=15,context=CTX) as r:
            d=json.load(r)
        if d.get("error") or not d.get("title"): return 404,"",""
        return 200,d.get("title",""),d.get("author_name","")
    except Exception as e: return 0,str(e),""
def check(i):
    r=check_direct(i)
    if r[0] in (403,0) and not r[1].startswith("{"): r=check_noembed(i)
    return r
def check_direct(i):
    u="https://www.youtube.com/oembed?format=json&url="+urllib.parse.quote("https://www.youtube.com/watch?v="+i,safe="")
    try:
        with urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"catalog-verifier/1.0"}),timeout=15,context=CTX) as r:
            d=json.load(r); return 200,d.get("title",""),d.get("author_name","")
    except urllib.error.HTTPError as e: return e.code,"",""
    except Exception as e: return 0,str(e),""
if __name__=="__main__":
    a=sys.argv[1:]
    if a==["--all"]:
        c=json.load(open(pathlib.Path(__file__).parent.parent/"data/catalog.json",encoding="utf8"))
        a=[s["youtubeId"] for s in c["songs"]]
    bad=0
    for i in a:
        st,t,ch=check(i); print(i,st,t,"|",ch)
        if st!=200: bad+=1
        time.sleep(0.6)
    print("failures:",bad); sys.exit(1 if bad else 0)
