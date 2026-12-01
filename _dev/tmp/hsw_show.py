import json,sys
d=json.load(open('data/shards/holidays-shabbat-wedding.json',encoding='utf8'))
ids=set()
for s in d['songs']:
    v=s.get('verified',{})
    print(s['youtubeId'],'|',s['title'],'|',','.join(s['artistIds']),'||',v.get('ytTitle'),'||',v.get('ytChannel'))
