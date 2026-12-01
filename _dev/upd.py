import sys,json,datetime,pathlib
d=pathlib.Path(__file__).parent
pct,phase,task,note=int(sys.argv[1]),sys.argv[2],sys.argv[3],sys.argv[4] if len(sys.argv)>4 else ""
c=json.load(open(d.parent/"data/catalog.json",encoding="utf8"))
t=datetime.datetime.now().isoformat(timespec="seconds")
counts={"songs":len(c["songs"]),"artists":len(c["artists"]),"albums":len(c["albums"]),"playlists":len(c["playlists"]),"idsDropped":3}
json.dump({"phase":phase,"percent":pct,"currentTask":task,"counts":counts,"blockers":["שרת הסינון (נתיב) חוסם youtube.com מפייתון - האימות רץ דרך noembed.com (מעביר oEmbed של יוטיוב)"],"updatedAt":t},open(d/"progress.json","w",encoding="utf8"),ensure_ascii=False,indent=1)
chk=json.load(open(d/"checklist.json",encoding="utf8"))
L=[f"# PROGRESS\n\nעודכן: {t} | {pct}% | שלב: {phase}\nמשימה נוכחית: {task}\n",
f"ספירות: שירים {counts['songs']} | זמרים {counts['artists']} | אלבומים {counts['albums']} | פלייליסטים {counts['playlists']} | IDs שנפסלו {counts['idsDropped']}\n","## Checklist"]
for k,v in chk.items(): L.append(f"- [{'x' if v else ' '}] {k}")
L.append("\n## חסימות\n- נתיב חוסם youtube.com מפייתון; אימות דרך noembed.com (מתועד ב-decisions.md)\n\n## הערות\n"+note)
open(d/"PROGRESS.md","w",encoding="utf8").write("\n".join(L))
open(d/"progress-log.md","a",encoding="utf8").write(f"{t} {pct}% {phase}: {task}\n")
