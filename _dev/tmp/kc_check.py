import json,glob,os,sys
d=json.load(open('data/catalog.json',encoding='utf8'))
ids={s['youtubeId']:s for s in d['songs']}
spec={}
for p in glob.glob('_dev/specs/*.tsv'):
    if p.endswith(('artists.tsv','albums.tsv','playlists.tsv')): continue
    for l in open(p,encoding='utf8'):
        if l.strip() and not l.startswith('#'):
            spec.setdefault(l.split('|')[0],[]).append(os.path.basename(p))
cand=sys.argv[1:]
for y in cand:
    if y in ids: print('CATALOG',y,ids[y]['title'],ids[y]['artistIds'])
    elif y in spec and spec[y]!=['kids-choirs.tsv']: print('SPEC',y,spec[y])
print('checked',len(cand))
