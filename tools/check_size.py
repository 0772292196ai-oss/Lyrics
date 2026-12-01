"""Fail if any deployed file (outside _dev/, .git) exceeds 5 MB. GitHub web upload limit is 25 MB per file."""
import os,sys
root=os.path.join(os.path.dirname(__file__),"..");bad=0;n=0
for d,ds,fs in os.walk(root):
    ds[:]=[x for x in ds if x not in("_dev",".git","__pycache__")]
    for f in fs:
        p=os.path.join(d,f);s=os.path.getsize(p);n+=1
        if s>5*1024*1024: print("TOO BIG",p,s);bad+=1
print("files:",n,"oversized:",bad);sys.exit(1 if bad else 0)
