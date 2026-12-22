"""City-wide layers: road graph, rails, piers and boats, places, shops, far hills. Usage: python globals.py <raw> <cache> <out>"""
import sys, json, gzip, pickle, math, warnings, re
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
from pyproj import Transformer
from shapely.geometry import shape, LineString, Polygon, Point
from shapely import prepared
RAW, CACHE, OUT = sys.argv[1:4]; OX, OY = 892120, 6246144; X0, Y0, NX, NY, T = 887000, 6240000, 10, 11, 1024
tr = Transformer.from_crs(4326, 2154, always_xy=True)
def J(n): return json.load(open(f'{RAW}/{n}.json'))
def els(n):
    try: return J('osm_' + n)['elements']
    except Exception as e: print('missing osm', n, e); return []
G = pickle.load(open(CACHE + '/prep.pkl', 'rb')); land = prepared.prep(G['land']); water = prepared.prep(G['water'])
sec, meta = {}, {}
inb = lambda x, y, m=0: X0 - m <= x < X0 + NX*T + m and Y0 - m <= y < Y0 + NY*T + m
# roads
names, nid, pts, rec = [''], {'': 0}, [], []
for r in G['roads']:
    c = r['xyz'].copy(); l = LineString(c[:, :2]).simplify(.12); 
    if r['pos'] == 0: c2 = np.array(l.coords); c = np.c_[c2, np.zeros(len(c2))]
    if len(c) < 2: continue
    n = nid.setdefault(r['name'], len(names))
    if n == len(names): names.append(r['name'])
    fl = r['foot']*1 | r['steps']*2 | r['dirt']*4 | (r['way'] == 1)*8 | (r['way'] == -1)*16 | (r['nat'] == 'Rond-point')*32 | (r['nat'] in ('Type autoroutier', 'Bretelle'))*64
    rec.append((len(pts), len(c), n, fl, round(r['half']*20), round(r['w']*10), r['imp'], r['lanes'], r['pos'] + 4)); pts += [(x - OX, (z if r['pos'] else 0), OY - y) for x, y, z in c]
sec['rp'] = np.array(pts, 'f4'); a = np.array(rec, 'i4'); sec['rs'] = a[:, 0].astype('u4'); sec['rm'] = a[:, 1:4].astype('u2'); sec['rw'] = a[:, 4:].clip(0, 255).astype('u1'); meta['names'] = names
# rails
P, R_ = [], []
for f in J('troncon_de_voie_ferree'):
    p = f['properties']; k = {'Tramway': 1, 'Voie ferrée principale': 0, 'Voie de service': 0}.get(p['nature'])
    pos = int(p.get('position_par_rapport_au_sol') or 0)
    if k is None or pos < 0: continue
    g = shape(f['geometry'])
    for l in getattr(g, 'geoms', [g]): R_.append([len(P), len(l.coords), k, pos]); P += [(c[0] - OX, c[2] if pos else 0, OY - c[1]) for c in l.coords]
sec['tp'] = np.array(P, 'f4').reshape(-1, 3); sec['tr'] = np.array(R_, 'i4').reshape(-1, 4)
# piers and boats
class Photo:
    def __init__(s): s.c = {}
    def lum(s, x, y):
        i, j = int((x - X0)//T), int((y - Y0)//T)
        if not (0 <= i < NX and 0 <= j < NY): return 0
        if (i, j) not in s.c: s.c[i, j] = np.asarray(Image.open(f'{RAW}/ortho_{i}_{j}.jpg').convert('L'))
        a = s.c[i, j]; c = int((x - X0 - i*T)*2); r = int((Y0 + (j+1)*T - y)*2); r, c = min(max(r, 1), 2046), min(max(c, 1), 2046); return float(a[r-1:r+2, c-1:c+2].mean())
ph = Photo(); piers, boats = [], []
for e in els('marine'):
    t = e.get('tags', {})
    if t.get('man_made') != 'pier' or 'geometry' not in e: continue
    c = np.array([tr.transform(p['lon'], p['lat']) for p in e['geometry']]); w = 2.4
    if len(c) > 3 and np.allclose(c[0], c[-1]):
        q = Polygon(c).minimum_rotated_rectangle; k = np.array(q.exterior.coords); a, b = k[1]-k[0], k[2]-k[1]
        if np.hypot(*a) < np.hypot(*b): c = np.array([(k[0]+k[1])/2, (k[2]+k[3])/2]); w = np.hypot(*a)
        else: c = np.array([(k[1]+k[2])/2, (k[3]+k[0])/2]); w = np.hypot(*b)
        w = min(w, 12)
    for a, b in zip(c[:-1], c[1:]):
        L = np.hypot(*(b-a))
        if L < 3 or not inb(*a) or not inb(*b): continue
        piers.append((a[0]-OX, OY-a[1], b[0]-OX, OY-b[1], w)); u = (b-a)/L
        for s in (1, -1):
            n = np.array([-u[1], u[0]])*s; d = 1.2; big = 0
            while d < L - 1:
                q = a + u*d; ln = 0
                for m in np.arange(2, 19, .75):
                    p = q + n*(w/2 + m)
                    if ph.lum(*p) > 92: ln = m
                    elif m - ln > 2.3: break
                if ln < 3.2 or not water.contains(Point(q + n*(w/2 + 2.5))): d += 1; continue
                ln = min(ln + .6, 18); bw = .9 + ln*.23; m = q + u*bw/2 + n*(w/2 + .7 + ln/2)
                boats.append((m[0]-OX, OY-m[1], math.atan2(-n[1], n[0]), ln)); d += bw + .45
# drop overlapping boats
from scipy.spatial import cKDTree
if boats:
    B = np.array(boats); o = np.argsort(-B[:, 3]); B = B[o]; t = cKDTree(B[:, :2]); keep = np.ones(len(B), bool)
    for i in range(len(B)):
        if keep[i]:
            for k in t.query_ball_point(B[i, :2], .9 + B[i, 3]*.2):
                if k > i: keep[k] = False
    B = B[keep]
else: B = np.zeros((0, 4))
sec['bo'] = B.astype('f4'); sec['pi'] = np.array(piers, 'f4').reshape(-1, 5)
# palms
pal = [tr.transform(e['lon'], e['lat']) for e in els('trees') if e['type'] == 'node' and (e['tags'].get('leaf_type') == 'palm' or re.search('Washington|Phoenix|Trachy|Chamaerops|Syagrus', str(e['tags'])))]
sec['pa'] = np.array([(x-OX, OY-y) for x, y in pal if inb(x, y)], 'f4').reshape(-1, 2)
# places, shops
pl, sh = [], []
for e in els('pois'):
    t = e.get('tags', {}); n = t.get('name')
    if not n: continue
    if 'lat' in e: x, y = tr.transform(e['lon'], e['lat'])
    elif 'geometry' in e: x, y = np.mean([tr.transform(p['lon'], p['lat']) for p in e['geometry']], 0)
    else: continue
    if not inb(x, y): continue
    if t.get('place') in ('quarter', 'neighbourhood'): pl.append([n, round(x-OX), round(OY-y), 1 if t['place'] == 'quarter' else 0])
    elif t.get('place') is None and (t.get('shop') or t.get('amenity')) and len(n) < 26: sh.append([n, round(x-OX, 1), round(OY-y, 1), t.get('shop') or t.get('amenity')])
meta['places'] = pl; meta['shops'] = sh
# the Velodrome's roof, scanned: 96 directions, 13 steps from the outer edge (2.0) to the opening
def mns(x, z, k={}):
    X, Y = x + OX, OY - z; i, j = int((X - X0)//T), int((Y - Y0)//T)
    if (i, j) not in k: k[i, j] = np.fromfile(f'{RAW}/mns_{i}_{j}.bil', '<f4').reshape(2048, 2048)
    return float(k[i, j][int((Y0 + (j+1)*T - Y)*2), int((X - X0 - i*T)*2)])
vx, vz, V_ = 2479., 2012.3, []
for a in range(96):
    t = a/96*2*math.pi; c, s_ = math.cos(t), math.sin(t); pr = np.array([mns(vx + c*r, vz + s_*r) for r in np.arange(20, 140, .5)]); up = np.nonzero(pr > 30)[0]; r0, r1 = 20 + up[0]*.5, 20 + up[-1]*.5
    V_.append([r0, r1] + [max(mns(vx + c*r, vz + s_*r), 24) for r in np.linspace(r1 - 1.5, r0 + 1.5, 13)])
V_ = np.array(V_); V_[:, 2:] = np.median([np.roll(V_[:, 2:], k, 0) for k in (-1, 0, 1)], 0); V_[:, :2] = np.median([np.roll(V_[:, :2], k, 0) for k in (-2, -1, 0, 1, 2)], 0); sec['ve'] = V_.astype('f4')
# bridges as polygons are drawn from the roads; tall things
tall = []
for f in J('construction_ponctuelle'):
    p = f['properties']; g = f['geometry']['coordinates']
    if p['nature'] in ('Phare', 'Cheminée', 'Antenne', 'Croix'): tall.append([p['nature'], round(g[0]-OX, 1), round(OY-g[1], 1), p.get('hauteur') or 0])
meta['tall'] = tall
# far hills
h = np.fromfile(RAW + '/far.bil', '<f4').reshape(1024, 1024); h = np.where((h < -20) | ~np.isfinite(h), 0, h)
sec['fh'] = (h[::2, ::2]*4 if False else h.reshape(512, 2, 512, 2).mean((1, 3))*4).round().clip(-100, 32000).astype('i2')
im = Image.new('RGB', (4096, 4096))
for a in range(4):
    for b in range(4): im.paste(Image.open(f'{RAW}/farortho_{a}_{b}.jpg').convert('RGB'), (a*1024, (3-b)*1024))
im.resize((3072, 3072), Image.LANCZOS).save(OUT + '/far.webp', quality=78, method=5)
rows = json.load(open(CACHE + '/rows.json')); meta['tiles'] = rows
mo = Image.new('RGB', (4100, 4510))
for gi in range(20):
    for gj in range(22): mo.paste(Image.open(f'{CACHE}/m_{gi}_{gj}.png'), (gi*205, (21-gj)*205))
mo.resize((4096, 4506), Image.LANCZOS).save(OUT + '/city.webp', quality=80, method=5)
# distance to the shore over the whole city, 4 m a pixel, 0.5 m a step, 128 = shore, darker = sea
from PIL import ImageDraw
from scipy import ndimage as ndi
W_, H_ = NX*T//2, NY*T//2; wi = Image.new('L', (W_, H_), 0); dr = ImageDraw.Draw(wi); tp = lambda c: [((x - X0)/2, (Y0 + NY*T - y)/2) for x, y in c]
for q in getattr(G['water'], 'geoms', [G['water']]):
    dr.polygon(tp(q.exterior.coords), fill=1)
for q in getattr(G['land'], 'geoms', [G['land']]): dr.polygon(tp(q.exterior.coords), fill=0)
for q in getattr(G['water'], 'geoms', [G['water']]):
    if q.area < 5e6: dr.polygon(tp(q.exterior.coords), fill=1)
for q in getattr(G['land'], 'geoms', [G['land']]):
    if q.area < 2e6: dr.polygon(tp(q.exterior.coords), fill=0)
wa = np.asarray(wi) > 0; sd = ndi.distance_transform_edt(~wa) - ndi.distance_transform_edt(wa); sd = sd.reshape(H_//2, 2, W_//2, 2).mean((1, 3))*2
Image.fromarray(np.clip(128 + sd*2, 0, 255).round().astype('u1')).save(OUT + '/sea.png', optimize=True)
def pack(path, secs, meta):
    head = dict(meta); off = 0; blobs = []; idx = {}
    for n, a in secs.items():
        b = np.ascontiguousarray(a).tobytes(); pad = -len(b) % 4; idx[n] = [a.dtype.str[1:], off, int(a.size)]; blobs.append(b + b'\0'*pad); off += len(b) + pad
    head['s'] = idx; h = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode(); h += b' ' * (-len(h) % 4)
    open(path, 'wb').write(gzip.compress(np.uint32(len(h)).tobytes() + h + b''.join(blobs), 9))
pack(OUT + '/city.bin', sec, meta)
print({k: v.shape for k, v in sec.items()}, len(names), 'names', len(pl), 'places', len(sh), 'shops', len(tall), 'tall', len(boats), '->', len(B), 'boats')
