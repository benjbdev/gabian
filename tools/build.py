"""Turn the raw open data into compact city tiles. Usage: python build.py <raw_dir> <cache_dir> <out_dir> [stage...]
World frame: x east, z south, y up, metres; origin at Lambert-93 (892120, 6246144)."""
import sys, os, json, gzip, pickle, re, math, time, warnings
warnings.filterwarnings('ignore')
import numpy as np
from multiprocessing import Pool
from scipy import ndimage as ndi
from shapely.geometry import shape, box, Polygon, LineString, MultiPolygon, Point
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree
from shapely import affinity, prepared
import shapely, mapbox_earcut as earcut
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
RAW, CACHE, OUT = sys.argv[1:4]
for d in (CACHE, OUT, OUT + '/t', OUT + '/o'): os.makedirs(d, exist_ok=True)
X0, Y0, NX, NY, T = 887000, 6240000, 10, 11, 1024
OX, OY = 892120, 6246144
S = 512
SEA = 0.5
# Hand-modelled in the client: (x, y, radius). Buildings centred inside are left out.
LANDMARKS = {'velodrome': (894599, 6244132, 60), 'mucem': (891677, 6247043, 30), 'ombriere': (892747.6, 6246840.3, 4), 'aix': (892773.8, 6247642, 4), 'longchamp': (894371.1, 6247962.4, 4),
             **{f'garde{n}': (OX + x, OY - z, 3) for n, (x, z) in enumerate([(411.2, 485.5), (422.7, 495.1), (435.9, 506.0), (444.1, 512.4)])},
             **{f'major{n}': (OX + x, OY - z, 3) for n, (x, z) in enumerate([(-132.0, -1297.0), (-144.3, -1230.8), (-156.1, -1276.0), (-139.7, -1252.4)])}}

def J(n): return json.load(open(f'{RAW}/{n}.json'))
def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']
def flat(g): return shapely.force_2d(g)
SMALL = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'à', 'a', 'au', 'aux', 'en', 'sur', 'sous'}
def nice(n):
    if not n: return ''
    ws = re.split(r'(\s+|-)', n.lower().strip()); o = []
    for i, w in enumerate(ws):
        if re.match(r"^[dl]['’]", w): o.append(w[:2] + w[2:].capitalize() if i else w[:1].upper() + w[1:2] + w[2:].capitalize())
        elif i and w in SMALL: o.append(w)
        else: o.append(w[:1].upper() + w[1:])
    return ''.join(o)

# ------------------------------------------------------------------ stage: prep
def prep():
    d = [flat(shape(f['geometry'])) for f in J('limite_terre_mer')]
    m = linemerge(unary_union(d)); gs = list(getattr(m, 'geoms', [m]))
    main = max((g for g in gs if not g.is_ring), key=lambda g: g.length); c = list(main.coords)
    if c[0][1] > c[-1][1]: c = c[::-1]
    land = Polygon(c + [(899000, 6253000), (899000, 6238000)]).buffer(0)
    land = unary_union([land] + [Polygon(g.coords).buffer(0) for g in gs if g.is_ring])
    port = [flat(shape(f['geometry'])).buffer(0) for f in J('surface_hydrographique')
            if 'portuaire' in str(f['properties'].get('nature')) or any(shape(f['geometry']).contains(Point(p)) for p in [(892220, 6241230), (892470, 6243760)])]
    B = box(X0 - 200, Y0 - 200, X0 + NX*T + 200, Y0 + NY*T + 200)
    land = land.intersection(B).difference(unary_union(port)).buffer(0)
    water = B.difference(land)
    blds, gone = [], []
    for f in J('batiment'):
        p = f['properties']; g = flat(shape(f['geometry'])).buffer(0)
        for q in polys(g):
            c = q.centroid
            if not (X0 <= c.x < X0 + NX*T and Y0 <= c.y < Y0 + NY*T) or q.area < 12: continue
            if any((c.x-a)**2 + (c.y-b)**2 < r*r for a, b, r in LANDMARKS.values()): gone.append(q); continue
            blds.append((q, p.get('hauteur') or 0, p.get('nature') or '', p.get('usage_1') or '', bool(p.get('construction_legere')), p.get('nombre_d_etages') or 0,
                         p.get('materiaux_des_murs') or '', p.get('materiaux_de_la_toiture') or '', (p.get('date_d_apparition') or '')[:4]))
    roads = []
    for f in J('troncon_de_route'):
        p = f['properties']; g = shape(f['geometry'])
        for l in getattr(g, 'geoms', [g]):
            pos = int(p.get('position_par_rapport_au_sol') or 0)
            if p['nature'].startswith('Bac') or p.get('fictif') and pos < 0: continue
            w = float(p.get('largeur_de_chaussee') or 0); imp = int(p.get('importance') or 5)
            foot = p['nature'] in ('Sentier', 'Escalier') or p.get('acces_vehicule_leger') == 'Physiquement impossible'
            if w <= 0: w = 3.0 if not foot else 1.6
            name = nice(p.get('nom_voie_ban_gauche') or p.get('nom_voie_ban_droite') or p.get('nom_collaboratif_gauche') or p.get('nom_collaboratif_droite') or '')
            co = np.array(l.coords)
            if co.shape[1] < 3: co = np.c_[co, np.zeros(len(co))]
            roads.append(dict(xyz=co, w=w, imp=imp, foot=foot, pos=pos, lanes=int(p.get('nombre_de_voies') or 1), way={'Sens direct': 1, 'Sens inverse': -1}.get(p.get('sens_de_circulation'), 0),
                              nat=p['nature'], name=name, steps=p['nature'] == 'Escalier', dirt=p['nature'] in ('Route empierrée', 'Chemin', 'Sentier')))
    pickle.dump(dict(land=land, water=water, blds=blds, roads=roads, gone=gone), open(CACHE + '/prep.pkl', 'wb'), 4)
    print('prep', len(blds), 'buildings', len(roads), 'roads', round(land.area/1e6, 1), 'km2 land')

# ------------------------------------------------------------------ rasters
def mosaic(kind, i, j, m, res):
    """Tile (i,j) of 1024 m plus margin m metres, north up."""
    n = {'mns': 2048, 'mnt': 1024, 'ortho': 2048}[kind]; k = int(m / T * n)
    ch = (3,) if kind == 'ortho' else ()
    out = np.zeros((n + 2*k, n + 2*k) + ch, 'u1' if ch else 'f4')
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            a, b = min(max(i+di, 0), NX-1), min(max(j+dj, 0), NY-1)
            p = f'{RAW}/{kind}_{a}_{b}' + ('.jpg' if ch else '.bil')
            A = np.asarray(Image.open(p).convert('RGB')) if ch else np.fromfile(p, '<f4').reshape(n, n)
            x, y = k + di*n, k - dj*n
            X1, Y1, X2, Y2 = max(x, 0), max(y, 0), min(x+n, n+2*k), min(y+n, n+2*k)
            if X1 < X2 and Y1 < Y2: out[Y1:Y2, X1:X2] = A[Y1-y:Y2-y, X1-x:X2-x]
    if not ch: out[(out < -20) | ~np.isfinite(out)] = SEA
    return out
class R:
    """Raster window sampler."""
    def __init__(s, a, x0, y1, res): s.a, s.x0, s.y1, s.r = a, x0, y1, res
    def at(s, x, y):
        c = np.clip(((np.asarray(x) - s.x0) / s.r).astype(int), 0, s.a.shape[1]-1); r = np.clip(((s.y1 - np.asarray(y)) / s.r).astype(int), 0, s.a.shape[0]-1)
        return s.a[r, c]
    def lin(s, x, y):
        return ndi.map_coordinates(s.a, [(s.y1 - np.asarray(y)) / s.r - .5, (np.asarray(x) - s.x0) / s.r - .5], order=1, mode='nearest')
def paint(shape_, x0, y1, res, items, dtype='I'):
    im = Image.new(dtype, shape_[::-1], 0); d = ImageDraw.Draw(im)
    for p, v in items:
        d.polygon([((x-x0)/res - .5, (y1-y)/res - .5) for x, y in p.exterior.coords], fill=v)
    # courtyards
    for p, v in items:
        for h in p.interiors: d.polygon([((x-x0)/res - .5, (y1-y)/res - .5) for x, y in h.coords], fill=0)
    return np.asarray(im)

# ------------------------------------------------------------------ stage: roofs
def plane(P):
    A = np.c_[P[:, 0], P[:, 1], np.ones(len(P))]; w = np.ones(len(P), bool)
    for _ in range(3):
        if w.sum() < 6: break
        s, *_r = np.linalg.lstsq(A[w], P[w, 2], rcond=None); r = np.abs(A @ s - P[:, 2]); w = r < max(.35, 1.8*np.median(r))
    if len(P) < 8 or w.sum() < 6: return np.array([0, 0, np.median(P[:, 2])])
    g = math.hypot(s[0], s[1])
    if g > 1.3 or g < .035: return np.array([0, 0, np.median(P[w, 2])])
    return s
def solve_sse(M):
    n, x, y, xx, xy, yy, z, xz, yz, zz = M.T
    cxx, cxy, cyy = xx - x*x/n, xy - x*y/n, yy - y*y/n; cxz, cyz, czz = xz - x*z/n, yz - y*z/n, zz - z*z/n
    d = cxx*cyy - cxy*cxy; ok = d > 1e-3*np.maximum(cxx*cyy, 1e-6)
    a = np.where(ok, (cxz*cyy - cyz*cxy)/np.where(ok, d, 1), 0); b = np.where(ok, (cyz*cxx - cxz*cxy)/np.where(ok, d, 1), 0)
    return np.maximum(czz - a*cxz - b*cyz, 0)
def halves(poly, o, u, t):
    n = np.array([-u[1], u[0]]); c = o + u*t; L = 2000
    q = Polygon([c + n*L, c - n*L, c - n*L - u*L, c + n*L - u*L])
    return poly.intersection(q), poly.difference(q)
def bsp(poly, P, axes, depth, out):
    n = len(P)
    if depth > 0 and n >= 60:
        x, y, z = P.T; M = np.c_[np.ones(n), x, y, x*x, x*y, y*y, z, x*z, y*z, z*z]; whole = solve_sse(M.sum(0)[None])[0]; best = None
        if whole / n > .05:
            for u in axes:
                t = P[:, :2] @ u; o = np.argsort(t); ts = t[o]; C = np.cumsum(M[o], 0)
                cand = np.linspace(ts[0] + 1.8, ts[-1] - 1.8, 24) if ts[-1] - ts[0] > 4.2 else []
                k = np.unique(np.searchsorted(ts, cand)); k = k[(k > 15) & (k < n - 15)]
                if not len(k): continue
                e = solve_sse(C[k-1]) + solve_sse(C[-1] - C[k-1]); b = e.argmin()
                if best is None or e[b] < best[0]: best = (e[b], u, (ts[k[b]-1] + ts[k[b]]) / 2)
            if best and best[0] < whole*.72 and (whole - best[0]) / n > .035:
                e, u, t = best; a, b = halves(poly, np.zeros(2), u, t); s = P[:, :2] @ u < t
                if a.area > 7 and b.area > 7:
                    bsp(a, P[s], axes, depth-1, out); bsp(b, P[~s], axes, depth-1, out); return
    pl = plane(P) if n >= 4 else None
    lo, hi = (np.percentile(P[:, 2], 3) - .25, np.percentile(P[:, 2], 97) + .3) if n >= 4 else (0, 0)
    for q in polys(poly):
        if q.area > 1.5: out.append([q, pl, lo, hi])
def roofs(ij):
    i, j = ij; G = pickle.load(open(CACHE + '/prep.pkl', 'rb')); m = 64
    x0, y1 = X0 + i*T - m, Y0 + (j+1)*T + m
    s = R(mosaic('mns', i, j, m, .5), x0, y1, .5); g = R(mosaic('mnt', i, j, m, 1), x0, y1, 1); res = []
    for bi, b in enumerate(G['blds']):
        q = b[0]; c = q.centroid
        if not (X0 + i*T <= c.x < X0 + (i+1)*T and Y0 + j*T <= c.y < Y0 + (j+1)*T): continue
        q = q.simplify(.18); q = max(polys(q.buffer(0)), key=lambda p: p.area, default=None)
        if q is None or q.area < 12: continue
        inner = q.buffer(-.7); inner = q if inner.area < 10 else inner
        a, b0, c1, d1 = inner.bounds; st = .5 if q.area < 900 else (1. if q.area < 6000 else 2.)
        xx, yy = np.meshgrid(np.arange(a + .25, c1, st), np.arange(b0 + .25, d1, st)); xx, yy = xx.ravel(), yy.ravel()
        k = shapely.contains_xy(inner, xx, yy); xx, yy = xx[k], yy[k]
        ec = np.array(q.exterior.coords); gr = g.at(ec[:, 0], ec[:, 1]); base = float(np.percentile(gr, 25)); gmin = float(gr.min())
        if len(xx) < 4: continue
        z = s.at(xx, yy).astype('f8'); h = np.median(z) - base; H = b[1]
        o = np.array([c.x, c.y]); leaves = []
        if h < 1.9:
            if H < 2.5: continue
            leaves = [[q, np.array([0, 0, base + H]), base + H, base + H]]
        else:
            P = np.c_[xx - o[0], yy - o[1], z]
            keep = z > base + max(1.6, .25*h)
            if keep.mean() > .5: P = P[keep]
            if H and h > H + 4 and b[4]: P[:, 2] = base + H
            if b[4] or q.area < 28: leaves = [[q, np.array([0, 0, np.median(P[:, 2])]), 0, 0]]; leaves[0][2] = leaves[0][3] = np.median(P[:, 2])
            else:
                r = np.array(q.minimum_rotated_rectangle.exterior.coords); e = r[1] - r[0]; u = e / (np.linalg.norm(e) or 1)
                lq = affinity.translate(q, -o[0], -o[1]); out = []
                bsp(lq, P, [u, np.array([-u[1], u[0]])], 2 if q.area < 60 else 3 if q.area < 200 else 4 if q.area < 700 else 6 if q.area < 4000 else 7, out)
                for l in out:
                    pl = l[1] if l[1] is not None else np.array([0, 0, np.median(z)])
                    leaves.append([affinity.translate(l[0], o[0], o[1]), np.array([pl[0], pl[1], pl[2] - pl[0]*o[0] - pl[1]*o[1]]), l[2] if l[1] is not None else pl[2], l[3] if l[1] is not None else pl[2]])
        res.append((bi, base, gmin, leaves))
    pickle.dump(res, open(f'{CACHE}/roof_{i}_{j}.pkl', 'wb'), 4); return len(res), sum(len(r[3]) for r in res)
def hz(l, x, y): return np.clip(l[1][0]*np.asarray(x) + l[1][1]*np.asarray(y) + l[1][2], l[2], l[3])

# ------------------------------------------------------------------ stage: tiles
def segdist(grid_x, grid_y, segs, reach, D, half=None):
    """min over segments of (distance - half width), on a regular grid (rows go south)."""
    xs, ys = grid_x, grid_y; r = xs[1] - xs[0]
    for q, (ax, ay, bx, by) in enumerate(segs):
        h = half[q] if half is not None else 0; m = reach + h
        c0, c1 = int((min(ax, bx) - m - xs[0])/r), int((max(ax, bx) + m - xs[0])/r) + 2; r0, r1 = int((ys[0] - max(ay, by) - m)/r), int((ys[0] - min(ay, by) + m)/r) + 2
        c0, r0 = max(c0, 0), max(r0, 0)
        if c1 <= c0 or r1 <= r0 or c0 >= len(xs) or r0 >= len(ys): continue
        X = xs[c0:c1][None]; Y = ys[r0:r1][:, None]; dx, dy = bx-ax, by-ay; L = dx*dx + dy*dy or 1e-9
        t = np.clip(((X-ax)*dx + (Y-ay)*dy)/L, 0, 1); d = np.hypot(X - ax - t*dx, Y - ay - t*dy) - h
        np.minimum(D[r0:r1, c0:c1], d, out=D[r0:r1, c0:c1])
    return D
def lean(ortho, mnh, bmask):
    """How far roofs lean in the photo, metres per metre of height (east, north)."""
    f = ortho.astype('f4'); red = f[..., 0] - f[..., 2]; red = np.clip(red, -20, 60)[::2, ::2]; h = np.clip(mnh, 0, 60)[::2, ::2]*bmask[::2, ::2]
    if (h > 4).sum() < 4000: return (0., 0.), 0
    k = np.linspace(-.24, .24, 25); best = (-9, 0, 0); ys, xs = np.nonzero(h > 5); sel = np.random.RandomState(1).choice(len(ys), min(len(ys), 60000), False); ys, xs = ys[sel], xs[sel]; hh = h[ys, xs]
    gy, gx = np.nonzero(h < 1); sel = np.random.RandomState(2).choice(len(gy), min(len(gy), 60000), False)
    H, W = red.shape; sc = []
    for ky in k:
        for kx in k:
            c = np.clip((xs + hh*kx).round().astype(int), 0, W-1); r = np.clip((ys - hh*ky).round().astype(int), 0, H-1); sc.append((red[r, c].mean(), kx, ky))
    v = max(sc); return (float(v[1]), float(v[2])), v[0]
def delta(a):
    a = a.astype('i2'); o = a.copy(); o[:, 1:] -= a[:, :-1]; return (o & 255).astype('u1')
def pack(path, secs, meta):
    head = dict(meta); off = 0; blobs = []; idx = {}
    for n, a in secs.items():
        b = np.ascontiguousarray(a).tobytes(); pad = -len(b) % 4; idx[n] = [a.dtype.str[1:], off, int(a.size)]; blobs.append(b + b'\0'*pad); off += len(b) + pad
    head['s'] = idx; h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    open(path, 'wb').write(gzip.compress(np.uint32(len(h)).tobytes() + h + b''.join(blobs), 9))
def tiles(ij):
    i, j = ij; m = 64; G = pickle.load(open(CACHE + '/prep.pkl', 'rb')); rnd = np.random.RandomState(i*100 + j)
    bx0, by0 = X0 + i*T, Y0 + j*T; x0, y1 = bx0 - m, by0 + T + m; W = T + 2*m; win = box(x0, by0 - m, x0 + W, y1)
    ortho = mosaic('ortho', i, j, m, .5); mns = mosaic('mns', i, j, m, .5); mnt = mosaic('mnt', i, j, m, 1); g = R(mnt, x0, y1, 1)
    gup = np.repeat(np.repeat(mnt, 2, 0), 2, 1); mnh = mns - gup
    # neighbourhood of roof leaves
    L, own = [], []
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            p = f'{CACHE}/roof_{i+di}_{j+dj}.pkl'
            if not os.path.exists(p): continue
            for bi, base, gmin, leaves in pickle.load(open(p, 'rb')):
                b = leaves[0][0].bounds if leaves else None
                if not b or b[0] > x0 + W or b[2] < x0 or b[1] > y1 or b[3] < by0 - m: continue
                for l in leaves: L.append((l, bi, base, gmin, di == 0 and dj == 0))
    lab = paint(mns.shape, x0, y1, .5, [(l[0][0], n + 1) for n, l in enumerate(L)]); bm = lab > 0
    LR = R(lab, x0, y1, .5)
    bdist = ndi.distance_transform_edt(~bm).astype('f4') * .5; BD = R(bdist, x0, y1, .5)
    (kx, ky), score = lean(ortho, mnh, bm)
    # water
    wat = G['water'].intersection(win); wm = paint(mns.shape, x0, y1, .5, [(p, 1) for p in polys(wat)]) > 0
    if wat.is_empty: cst = []
    else:
        ln = wat.boundary.difference(win.boundary.buffer(.01)); cst = []
        for l in getattr(ln, 'geoms', [ln]):
            if l.is_empty: continue
            c = np.array(l.simplify(.15).coords); cst += [(*a, *b) for a, b in zip(c[:-1], c[1:]) if np.hypot(*(b - a)) > .05]
    # roads
    segs, hw, seginfo = [], [], []; grid = np.arange(0, T + 1)
    for r in G['roads']:
        c = r['xyz']
        if c[:, 0].min() > x0 + W or c[:, 0].max() < x0 or c[:, 1].min() > y1 or c[:, 1].max() < by0 - m: continue
        if r['pos'] != 0 or r['foot'] or r['dirt']: continue
        for a, b in zip(c[:-1], c[1:]): segs.append((a[0], a[1], b[0], b[1])); hw.append(r['half'])
    gx = bx0 + grid.astype('f8'); gy = by0 + T - grid.astype('f8')
    XX, YY = np.meshgrid(gx, gy)
    rd = segdist(gx, gy, segs, 9, np.full((T+1, T+1), 9., 'f4'), hw)
    bd = BD.lin(XX, YY); inside = LR.at(XX, YY) > 0; rd = np.maximum(rd, 1.25 - bd)
    wd = segdist(gx, gy, cst, 17, np.full((T+1, T+1), 16., 'f4')); wet = np.array(R(wm, x0, y1, .5).at(XX, YY)); near = wd < 1.6
    if near.any(): wet[near] = shapely.contains_xy(wat, XX[near], YY[near])            # the raster is half a metre off at the very edge
    wd = np.where(wet, -wd, wd)
    # greenness, with the ground under crowns guessed from its surroundings
    f = ortho.astype('f4'); exg = 2*f[..., 1] - f[..., 0] - f[..., 2]; exg = ndi.uniform_filter(exg, 3); cover = (mnh > 1.8) & ~bm
    gr = np.clip((exg - 2) / 22, 0, 1); hole = cover | bm
    ii = ndi.distance_transform_edt(hole, return_distances=False, return_indices=True); gr = np.where(hole, gr[ii[0], ii[1]], gr); gr = ndi.uniform_filter(gr, 5)
    gg = R(gr, x0, y1, .5).lin(XX, YY)
    enc = np.stack([np.clip(128 + rd*14, 0, 255), np.clip(bd*16, 0, 254) + (inside == 0), np.clip(128 + wd*8, 0, 255), gg*255], -1).round().astype('u1')
    # terrain
    ms = ndi.uniform_filter(mnt, 3); wm1 = R(wm, x0, y1, .5).at(*np.meshgrid(x0 + np.arange(W) + .5, y1 - np.arange(W) - .5))
    if wm1.any() and not wm1.all():
        ii = ndi.distance_transform_edt(wm1, return_distances=False, return_indices=True); ms = np.where(wm1, np.maximum(ms[ii[0], ii[1]], SEA + .4), np.maximum(ms, SEA + .4))
    elif wm1.all(): ms[:] = SEA - 3
    GR = R(ms, x0, y1, 1); g4 = np.arange(0, T + 1, 4.)
    HH = GR.lin(*np.meshgrid(bx0 + g4, by0 + T - g4))
    def ground(x, y): return ndi.map_coordinates(HH, [(by0 + T - np.asarray(y))/4, (np.asarray(x) - bx0)/4], order=1, mode='nearest')
    # trees
    nt = paint(mns.shape, x0, y1, .5, [(p, 1) for q in G['gone'] for p in polys(q.buffer(4))]) > 0
    sm = ndi.gaussian_filter(np.where(bm | wm | nt, 0, np.clip(mnh, 0, 40)), 1.7); pk = (sm == ndi.maximum_filter(sm, 9)) & (sm > 2.0) & (bdist > .9)
    ry, rx = np.nonzero(pk); tx, ty = x0 + (rx + .5)*.5, y1 - (ry + .5)*.5; k = (tx >= bx0) & (tx < bx0 + T) & (ty > by0) & (ty <= by0 + T); ry, rx, tx, ty = ry[k], rx[k], tx[k], ty[k]
    th = np.array([mnh[max(a-3, 0):a+4, max(b-3, 0):b+4].max() for a, b in zip(ry, rx)]) if len(ry) else np.zeros(0); th = np.clip(th, 0, 30)
    ox = np.clip((rx + th*kx*2).astype(int), 3, ortho.shape[1]-4); oy = np.clip((ry - th*ky*2).astype(int), 3, ortho.shape[0]-4)
    of = ndi.uniform_filter(f, (5, 5, 1)); col = of[oy, ox]; ex = 2*col[:, 1] - col[:, 0] - col[:, 2]
    crown = ndi.distance_transform_edt((mnh > 2) & ~bm) * .5; cr = crown[ry, rx] if len(ry) else np.zeros(0)
    from scipy.spatial import cKDTree
    nn = cKDTree(np.c_[tx, ty]).query(np.c_[tx, ty], 2)[0][:, 1] if len(tx) > 1 else np.full(len(tx), 9.)
    rad = np.clip(np.maximum(np.minimum(cr*1.15 + .5, nn*.75), nn*.55), 1.1, 7.5); rad = np.minimum(rad, th*.55 + .6)
    dark = col.sum(1); pb = bdist[ry, rx] if len(ry) else np.zeros(0); gn = ex / np.maximum(dark, 60)
    # masts, balconies and awnings also stand above the ground: a tree is green, and greener still beside a wall
    ok = (ex > 3) & (th > 2.4) & (rad > 1.0) & (gn > .018) & ((pb > 3.2) | ((gn > .06) & (cr > 1.1))) & ((th < rad*6) | (gn > .05)) & ((dark < 470) | (gn > .07)); rdt = np.abs(R(rd, bx0, by0 + T, 1).at(tx, ty)) if len(tx) else np.zeros(0)
    typ = np.where(th > rad*6, 2, np.where((dark < 210) & (rdt > 6), 1, 0))
    keep = np.nonzero(ok)[0]; ti = dict(x=tx[keep], y=ty[keep], h=th[keep], r=rad[keep], c=np.clip(col[keep], 0, 255), t=typ[keep]); tg = ground(ti['x'], ti['y'])
    # walls and roof triangles
    wallsby, roofby = {}, {}; OW, SW = 0.62, 0.9
    RDg = R(rd, bx0, by0 + T, 1); order = {}
    for n, (l, bi, base, gmin, mine) in enumerate(L):
        if not mine: continue
        c = l[0].representative_point() if False else None
        q = l[0]; key = order.setdefault(bi, None)
        if key is None:
            cc = G['blds'][bi][0].centroid; key = order[bi] = (min(max(int((cc.x - bx0)//S), 0), 1), min(max(int((cc.y - by0)//S), 0), 1))
        rings = [np.array(q.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in q.interiors]
        V = np.concatenate(rings); ends = np.cumsum([len(r) for r in rings]).astype('u4'); tri = earcut.triangulate_float64(V, ends); z = hz(l, V[:, 0], V[:, 1])
        roofby.setdefault(key, []).append((bi, V, z, tri))
        ccw = q.exterior.is_ccw
        for ri, r in enumerate(rings):
            a = np.array(r); area2 = np.sum(a[:, 0]*np.roll(a[:, 1], -1) - np.roll(a[:, 0], -1)*a[:, 1])
            if (area2 < 0) != (ri > 0): r = r[::-1]            # outer rings ccw, holes cw: outside is on the right
            for a, b in zip(r, np.roll(r, -1, 0)):
                d = b - a; ln = math.hypot(*d)
                if ln < .12: continue
                u = d / ln; nrm = np.array([u[1], -u[0]]); ns = max(int(ln / .8), 1); t = (np.arange(ns) + .5) / ns * ln
                px, py = a[0] + u[0]*t + nrm[0]*OW, a[1] + u[1]*t + nrm[1]*OW; nb = LR.at(px, py).copy(); nb[nb == n + 1] = 0
                e = [0] + [k + 1 for k in range(ns - 1) if nb[k] != nb[k+1]] + [ns]; runs = [[e[k], e[k+1], int(nb[e[k]])] for k in range(len(e) - 1)]
                if len(runs) > 1:                             # swallow slivers
                    k = 0
                    while len(runs) > 1 and k < len(runs):
                        if (runs[k][1] - runs[k][0]) * ln / ns < 1.2:
                            o = k - 1 if k else k + 1; keepv = runs[o][2]; lo, hi = min(runs[k][0], runs[o][0]), max(runs[k][1], runs[o][1]); runs[min(k, o):max(k, o)+1] = [[lo, hi, keepv]]; k = 0
                        else: k += 1
                for s0, s1, w in runs:
                    p, q2 = a + u*(s0/ns*ln), a + u*(s1/ns*ln); zt = hz(l, [p[0], q2[0]], [p[1], q2[1]])
                    if w:
                        o = L[w-1][0]; zo = hz(o, [p[0], q2[0]], [p[1], q2[1]]); 
                        if (zt - zo).max() < .12: continue
                        lowz = float(min(zo.min(), zt.min())) - .3; fl = 1
                    else:
                        mx, my = (p + q2)/2 + nrm*2.2; lowz = float(min(g.at(p[0], p[1]), g.at(q2[0], q2[1]), gmin + 2)) - 1.2
                        ro = float(RDg.at(mx, my)); wlen = (s1 - s0)/ns*ln
                        fl = 1 if wlen < 1.7 else (2 if ro < 7 else 0)
                    wallsby.setdefault(key, []).append((bi, p, q2, zt, lowz, fl))
    # write the four 512 m tiles
    stats = []
    for b in range(2):
        for a in range(2):
            tx0, ty1 = bx0 + a*S, by0 + (b+1)*S; gi, gj = i*2 + a, j*2 + b; name = f'{gi}_{gj}'
            ra, rb = (T - (b+1)*S), a*S; hs = HH[ra//4:ra//4 + 129, rb//4:rb//4 + 129]; sec = {}
            wd_ = wd[ra:ra+S+1, rb:rb+S+1]; allsea = bool((wd_ < 0).all()) and not len(wallsby.get((a, b), []))
            h50 = (hs*50).round().astype('i2')
            meta = dict(k=[round(kx, 3), round(ky, 3)], hmin=round(float(hs.min()), 1), hmax=round(float(hs.max()), 1), sea=int((wd_ < 0).any()))
            if not allsea:
                dz = h50.astype('i4').copy(); dz[:, 1:] -= h50[:, :-1]; dz[1:, 0] -= h50[:-1, 0]; sec['h'] = dz.astype('i2')
                sec['g'] = delta(enc[ra:ra+S+1, rb:rb+S+1]).transpose(2, 0, 1)
                rf = roofby.get((a, b), []); wl = wallsby.get((a, b), []); ids = sorted({r[0] for r in rf}); ix = {q: n for n, q in enumerate(ids)}
                base = {bi: bs for l, bi, bs, gm, mine in L if mine}; gmn = {bi: gm for l, bi, bs, gm, mine in L if mine}
                U = 40.                                        # 2.5 cm units
                bz = np.zeros(len(ids), 'i2'); bs = np.zeros((len(ids), 4), 'u1')
                for q, n in ix.items():
                    B = G['blds'][q]; bb = base[q]; top = max(float(z.max()) for w_, V, z, t in rf if w_ == q) if False else 0
                    hgt = max(B[1], 3); ar = B[0].area; yr = int(B[8]) if B[8].isdigit() else 0; mat = B[6][:1]; roofm = B[7][:1]
                    if B[4] or ar < 25: st = 5                                         # shed
                    elif B[2].startswith('Indus') or B[3] in ('Industriel', 'Agricole', 'Sportif') and ar > 250: st = 4   # hall
                    elif B[2] in ('Eglise', 'Chapelle') or B[3] == 'Religieux' or B[2].startswith(('Fort', 'Château', 'Tour')): st = 6      # stone, monument
                    elif hgt > 24 or (yr >= 1950 and hgt > 13) or (mat == '3' and hgt > 12) or (ar > 900 and roofm == '4'): st = 2 if ar < 2500 or B[3] == 'Résidentiel' else 3     # slab / offices
                    elif B[3] == 'Commercial et services' and ar > 700 and hgt > 8: st = 3
                    elif hgt < 8.5 and ar < 320: st = 1                                # house
                    else: st = 0                                                       # the old town front
                    bz[n] = round(bb*U); bs[n] = (st, rnd.randint(256), rnd.randint(256), min(int(B[5]), 255))
                xy = lambda P: np.c_[(P[:, 0] - tx0), (ty1 - P[:, 1])]
                if rf:
                    Vs = np.concatenate([np.c_[xy(V), z] for _, V, z, _ in rf]); sec['rv'] = (Vs*U).round().astype('i4').clip(-32768, 32767).astype('i2')
                    o = np.cumsum([0] + [len(V) for _, V, _, _ in rf]); sec['ri'] = np.concatenate([t + o[n] for n, (_, _, _, t) in enumerate(rf)]).astype('u4'); sec['rb'] = np.concatenate([np.full(len(V), ix[q]) for q, V, _, _ in rf]).astype('u2')
                    sec['bz'] = bz; sec['bs'] = bs
                if wl:
                    wv = np.array([[*(p - (tx0, 0)), *(q - (tx0, 0)), zt[0], zt[1], lz] for _, p, q, zt, lz, _ in wl]); wv[:, 1] = ty1 - wv[:, 1]; wv[:, 3] = ty1 - wv[:, 3]
                    sec['w'] = (wv*U).round().clip(-32768, 32767).astype('i2'); sec['wb'] = np.array([ix[w[0]] for w in wl], 'u2'); sec['wf'] = np.array([w[5] for w in wl], 'u1')
                k = (ti['x'] >= tx0) & (ti['x'] < tx0 + S) & (ti['y'] <= ty1) & (ti['y'] > ty1 - S)
                if k.any():
                    sec['tp'] = np.c_[(ti['x'][k] - tx0)*100, (ty1 - ti['y'][k])*100, (tg[k] + 20)*50].round().astype('u2')
                    sec['ta'] = np.c_[ti['h'][k]*8, ti['r'][k]*30, ti['c'][k], ti['t'][k]].round().clip(0, 255).astype('u1')
                cc = [s for s in cst if tx0 <= (s[0]+s[2])/2 < tx0 + S and ty1 - S <= (s[1]+s[3])/2 < ty1]
                if cc:
                    c = np.array(cc); e1, e2 = ground(c[:, 0], c[:, 1]), ground(c[:, 2], c[:, 3]); sec['q'] = (np.c_[c[:, 0]-tx0, ty1-c[:, 1], c[:, 2]-tx0, ty1-c[:, 3], e1, e2]*U).round().clip(-32768, 32767).astype('i2')
                    meta['hmax'] = max(meta['hmax'], 1)
                pack(f'{OUT}/t/{name}.bin', sec, meta)
            im = Image.fromarray(ortho[2*(m + ra):2*(m + ra + S), 2*(m + rb):2*(m + rb + S)])
            im.resize((205, 205), Image.LANCZOS).save(f'{CACHE}/m_{name}.png')
            if not (wd_ < -14).all(): im.save(f'{OUT}/o/{name}.webp', quality=74, method=5)
            top = float(max([z.max() for _, _, z, _ in roofby.get((a, b), [])] or [0]))
            stats.append([gi, gj, 0 if allsea else 1, 1 if os.path.exists(f'{OUT}/o/{name}.webp') else 0, meta['k'][0], meta['k'][1], meta['hmin'], round(max(meta['hmax'], top, 0), 1), len(rf) if not allsea else 0, int(k.sum()) if not allsea else 0])
    return stats, score

def widths():
    """Real carriageway half widths: the room between the house fronts, less the pavements."""
    G = pickle.load(open(CACHE + '/prep.pkl', 'rb')); tr = STRtree([b[0] for b in G['blds']]); g = [b[0] for b in G['blds']]
    for r in G['roads']:
        l = LineString(r['xyz'][:, :2]); h = r['w']/2
        if r['foot'] or r['dirt'] or r['pos'] or l.length < 1: r['half'] = h; continue
        ds = []
        for t in np.linspace(.12, .88, 5):
            p = l.interpolate(t, True); n = tr.query(p.buffer(14)); ds.append(min([g[int(k)].distance(p) for k in n] or [14]))
        c = float(np.median(ds)); r['clear'] = c; r['half'] = float(np.clip(c - 2.0, h, h + 2.1)) if c < 13 else h + .4
        r['half'] = max(r['half'], 1.5)
    pickle.dump(G, open(CACHE + '/prep.pkl', 'wb'), 4)

if __name__ == '__main__':
    st = sys.argv[4:] or ['prep', 'widths', 'roofs', 'tiles']; all_ = [(i, j) for j in range(NY) for i in range(NX)]
    only = [s for s in st if re.match(r'^\d+_\d+$', s)]
    if only: all_ = [tuple(map(int, s.split('_'))) for s in only]
    t = time.time()
    if 'prep' in st: prep()
    if 'widths' in st: widths(); print('widths', round(time.time() - t))
    if 'roofs' in st:
        with Pool(10) as p: r = p.map(roofs, all_, 1)
        print('roofs', sum(a for a, b in r), 'buildings', sum(b for a, b in r), 'planes', round(time.time() - t), 's')
    if 'tiles' in st:
        with Pool(8) as p: r = p.map(tiles, all_, 1)
        rows = [x for s, _ in r for x in s]
        if not only: json.dump(rows, open(CACHE + '/rows.json', 'w'))
        else: print(rows)
        print('tiles', len(rows), 'trees', sum(x[9] for x in rows), round(time.time() - t), 's')
