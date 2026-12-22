"""Looks for free vehicle models: public search metadata, kept only where the public Objaverse mirror has the file. Prints name, faces, licence, author."""
import gzip, json, sys, time, urllib.request, urllib.parse, os
D = sys.argv[1]; P = json.load(gzip.open(D + '/object-paths.json.gz')); C = D + '/found.json'; F = json.load(open(C)) if os.path.exists(C) else {}
def get(u): return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=30))
for q in sys.argv[2:]:
    for lic in ('by', 'cc0'):
        u = 'https://api.sketchfab.com/v3/search?' + urllib.parse.urlencode(dict(type='models', q=q, downloadable='true', license=lic, count=24, sort_by='-likeCount'))
        for page in range(4):
            r = get(u)
            for m in r['results']:
                if m['uid'] not in P or any(t['name'].lower() == 'noai' for t in m['tags']): continue
                F[m['uid']] = dict(name=m['name'], faces=m['faceCount'], lic=lic, by=m['user']['displayName'], likes=m['likeCount'], desc=(m.get('description') or '')[:400], tags=[t['name'] for t in m['tags']], thumb=sorted(m['thumbnails']['images'], key=lambda i: abs(i['width'] - 400))[0]['url'], path=P[m['uid']], q=q)
            u = r.get('next'); time.sleep(.4)
            if not u: break
json.dump(F, open(C, 'w')); print(len(F))
