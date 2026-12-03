import glob
for f in sorted(glob.glob('_dev/specs/*artists.tsv')):
    if 'holidays' in f: continue
    for l in open(f,encoding='utf8'):
        if l.startswith('#') or not l.strip(): continue
        c=l.strip().split('|')
        print(c[0],'|',c[2] if len(c)>2 else '')
