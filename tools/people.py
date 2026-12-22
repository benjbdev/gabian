#!/usr/bin/env python3
"""Builds the crowd of the Vieux-Port from MakeHuman's CC0 body, its morph targets and community garments.
people.py <raw> <work> <out>   raw: base.obj, rig, targets and unpacked asset packs; writes <work>/<name>.npz for people_pack.mjs and the texture pages to <out>."""
import sys, os, glob, json, ctypes, numpy as np, cv2
from PIL import Image
Image.MAX_IMAGE_PIXELS = None; np.seterr(all='ignore')
RAW, WORK, OUT = sys.argv[1:4]; ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None
A, TG = RAW + '/a', RAW + '/repo/makehuman/data/targets'; os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)
lib = ctypes.CDLL(WORK + '/people_ao.dylib')
SYS = 'makehuman_system_assets_cc0'
SKIN, TOP, BOTTOM, HAIR, SHOE, KEEP, EYE, LENS, MOUTH, PRINT, LEATHER = range(11)

# ---------------------------------------------------------------- the base body
def obj(path):
    V, T, F, g, G = [], [], [], '', []
    for l in open(path, errors='ignore'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): T.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l.split()[1] if len(l.split()) > 1 else ''
        elif l.startswith('f '):
            q = [(int(p.split('/')[0]) - 1, int(p.split('/')[1]) - 1 if '/' in p and p.split('/')[1] else 0) for p in l.split()[1:]]
            for k in range(1, len(q) - 1): F.append([q[0], q[k], q[k + 1]]); G.append(g)
    return np.array(V), np.array(T or [[0, 0]]), np.array(F), np.array(G)
BV, BT, BF, BG = obj(RAW + '/mh/base.obj'); body = BG == 'body'; BF = BF[body]
SK = json.load(open(RAW + '/mh/default.mhskel')); WT = json.load(open(RAW + '/mh/default_weights.mhw'))['weights']
# 163 bones become 57
MAIN = ['root', 'spine1', 'spine2', 'spine3', 'spine4', 'neck', 'head', 'jaw', 'eye.L', 'eye.R', 'lid.L', 'lid.R']
SIDE = ['hip', 'thigh', 'shin', 'foot', 'toe', 'clav', 'arm', 'armb', 'fore', 'foreb', 'hand', 'f1a', 'f1b', 'f2a', 'f2b', 'f3a', 'f3b', 'f4a', 'f4b', 'f5a', 'f5b']
BONES = MAIN + [s + '.L' for s in SIDE] + [s + '.R' for s in SIDE]; BI = {b: i for i, b in enumerate(BONES)}
def lump(b):
    n, s = (b[:-2], b[-2:]) if b[-2:] in ('.L', '.R') else (b, '')
    m = dict(root='root', spine05='spine1', spine04='spine1', spine03='spine2', spine02='spine3', breast='spine3', spine01='spine4', neck01='neck', neck02='neck', neck03='neck', jaw='jaw', special04='jaw', oris01='jaw', oris02='jaw', oris06='jaw', oris07='jaw')
    if n == 'oris06' and not s: return 'head'
    if n in m: return m[n]
    if n.startswith('tongue'): return 'jaw'
    q = dict(eye='eye', orbicularis03='lid', pelvis='hip', upperleg01='thigh', upperleg02='thigh', lowerleg01='shin', lowerleg02='shin', foot='foot', clavicle='clav', shoulder01='clav', upperarm01='arm', upperarm02='armb', lowerarm01='fore', lowerarm02='foreb', wrist='hand')
    if n in q: return q[n] + s
    if n.startswith('toe'): return 'toe' + s
    if n.startswith('metacarpal'): return 'hand' + s
    if n.startswith('finger'): return 'f' + n[6] + ('a' if n[8] == '1' else 'b') + s
    return 'head'
HEADB = dict(root='root', spine1='spine05', spine2='spine03', spine3='spine02', spine4='spine01', neck='neck01', head='head', jaw='jaw', eye='eye', lid='orbicularis03', hip='pelvis', thigh='upperleg01', shin='lowerleg01', foot='foot', toe='toe2-1', clav='clavicle', arm='upperarm01', armb='upperarm02', fore='lowerarm01', foreb='lowerarm02', hand='wrist')
for k in range(1, 6): HEADB[f'f{k}a'] = f'finger{k}-1'; HEADB[f'f{k}b'] = f'finger{k}-2'
BW = np.zeros((len(BV), len(BONES)), np.float32)
for b, w in WT.items():
    a = np.array(w).reshape(-1, 2); np.add.at(BW, (a[:, 0].astype(int), BI[lump(b)]), a[:, 1])
none = BW.sum(1) < .05; BW[none, 0] = 1; BW /= BW.sum(1, keepdims=True)
def joint(V, name): return V[SK['joints'][name]].mean(0)
def pivots(V):
    J = []
    for b in BONES:
        n, s = (b[:-2], b[-2:]) if b[-2:] in ('.L', '.R') else (b, ''); m = HEADB[n] + s; J.append(joint(V, SK['bones'][m]['head']))
    J = np.array(J)
    for s in ('.L', '.R'): J[BI['lid' + s]] = J[BI['eye' + s]]          # lids slide round the eyeball
    ends = {('tip%d' % k) + s: joint(V, SK['bones'][f'finger{k}-3{s}']['tail']) for k in range(1, 6) for s in ('.L', '.R')}
    for s in ('.L', '.R'): ends['toetip' + s] = joint(V, SK['bones']['toe2-3' + s]['tail'])
    ends['crown'] = joint(V, SK['bones']['head']['tail']); return J, ends

# ---------------------------------------------------------------- morphs
_t = {}
def target(p):
    if p not in _t:
        a = [l.split() for l in open(f'{TG}/{p}.target') if l.strip() and l[0] != '#']; _t[p] = (np.array([int(x[0]) for x in a], int), np.array([[float(y) for y in x[1:4]] for x in a]).reshape(-1, 3))
    return _t[p]
def shape(c):
    V = BV.copy()
    def add(p, w):
        if abs(w) > 1e-4: i, d = target(p); V[i] += d*w
    sex = {'f': 'female', 'm': 'male'}[c['sex']]; ages = c['age']; race = c['race']
    lv = lambda x: {'min': max(0, 1 - 2*x), 'average': 1 - abs(2*x - 1), 'max': max(0, 2*x - 1)}; M, W, H = lv(c.get('muscle', .5)), lv(c.get('weight', .5)), c.get('tall', .5)
    for a, wa in ages.items():
        for r, wr in race.items(): add(f'macrodetails/{r}-{sex}-{a}', wa*wr)
        for m, wm in M.items():
            for w, ww in W.items():
                k = wa*wm*ww
                if k <= 0: continue
                add(f'macrodetails/universal-{sex}-{a}-{m}muscle-{w}weight', k); add(f'macrodetails/height/{sex}-{a}-{m}muscle-{w}weight-{"max" if H > .5 else "min"}height', k*abs(2*H - 1))
                add(f'macrodetails/proportions/{sex}-{a}-{m}muscle-{w}weight-{"ideal" if c.get("prop", .7) > .5 else "uncommon"}proportions', k*abs(2*c.get('prop', .7) - 1))
    for p, w in c.get('face', {}).items():
        if p.startswith('expression') or os.path.exists(f'{TG}/{p}.target'): add(p, w)
        else:
            d, n = p.split('/')
            for s in 'lr': add(f'{d}/{s}-{n}', w)
    return V

# ---------------------------------------------------------------- garments
def garment(path):
    d = f'{A}/{path}'; mc = glob.glob(d + '/*.mhclo')[0]; ref, off, kill, sc, name, st = [], [], set(), {}, None, ''
    mat = None
    for l in open(mc, errors='ignore'):
        q = l.split('#')[0].split()
        if not q: continue
        k = q[0]
        if k == 'obj_file': name = q[1]
        elif k == 'material': mat = q[1]
        elif k in ('x_scale', 'y_scale', 'z_scale'): sc[k[0]] = (int(q[1]), int(q[2]), float(q[3]))
        elif k == 'verts': st = 'v'
        elif k == 'delete_verts': st = 'd'
        elif st == 'v' and (k.lstrip('-').isdigit()):
            if len(q) == 1: ref.append([[int(k)]*3, [1, 0, 0]]); off.append([0, 0, 0])
            elif len(q) >= 9: ref.append([[int(x) for x in q[:3]], [float(x) for x in q[3:6]]]); off.append([float(x) for x in q[6:9]])
            else: ref.append([[int(x) for x in q[:3]], [float(x) for x in q[3:6]]]); off.append([0, 0, 0])
        elif st == 'd':
            i = 0
            while i < len(q):
                if i + 2 < len(q) and q[i + 1] == '-': kill.update(range(int(q[i]), int(q[i + 2]) + 1)); i += 3
                else: kill.add(int(q[i])); i += 1
    V, T, F, G = obj(f'{d}/{name}'); m = {}
    mm = glob.glob(f'{d}/{os.path.basename(mat)}') if mat else []; mm = mm or glob.glob(d + '/*.mhmat')
    if mm:
        for l in open(mm[0], errors='ignore'):
            q = l.split(None, 1)
            if len(q) == 2 and q[0].endswith('Texture'): m[q[0]] = q[1].strip()
    def tex(k):
        f = m.get(k)
        if not f: return None
        for p in (f'{d}/{f}', f'{d}/{os.path.basename(f)}'):
            try: im = Image.open(p); im.load(); return np.asarray(im.convert('RGBA'))
            except Exception: pass
        return None
    return dict(ref=np.array([r[0] for r in ref]), w=np.array([r[1] for r in ref]), off=np.array(off, float), kill=kill, sc=sc, T=T, F=F, tex=tex('diffuseTexture'), nrm=tex('normalmapTexture'), ao=tex('aomapTexture'), n=len(V))
def fit(g, V):
    s = np.array([abs(V[g['sc'][a][0], i] - V[g['sc'][a][1], i])/g['sc'][a][2] if a in g['sc'] else 1. for i, a in enumerate('xyz')])
    P = (V[g['ref']]*g['w'][..., None]).sum(1) + g['off']*s; w = np.abs(g['w']); w = w/np.maximum(w.sum(1, keepdims=True), 1e-6)
    return P, (BW[g['ref']]*w[..., None]).sum(1)
def normals(P, F):
    N = np.zeros_like(P); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(N, F[:, k], n)
    return N/np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
def parts(F, n):
    """Label per vertex of the connected piece it belongs to."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    a = np.r_[F[:, 0], F[:, 1]]; b = np.r_[F[:, 1], F[:, 2]]; return connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)), directed=False)[1]

# ---------------------------------------------------------------- texture pages
def islands(T, F):
    """UV charts as merged boxes: [x0, y0, x1, y1, faces]."""
    lab = parts(F, len(T)); bx = []
    for l in np.unique(lab[F[:, 0]]):
        f = np.where(lab[F[:, 0]] == l)[0]; t = T[F[f]].reshape(-1, 2); o = np.floor(t.min(0) + 1e-4); bx.append([*(t.min(0)), *(t.max(0)), f])
    ch = True
    while ch:
        ch = False; out = []
        for b in bx:
            for o in out:
                ix, iy = min(b[2], o[2]) - max(b[0], o[0]), min(b[3], o[3]) - max(b[1], o[1])
                if ix > 0 and iy > 0 and ix*iy > .25*min((b[2]-b[0])*(b[3]-b[1]), (o[2]-o[0])*(o[3]-o[1])) + 1e-9: o[0], o[1], o[2], o[3] = min(b[0], o[0]), min(b[1], o[1]), max(b[2], o[2]), max(b[3], o[3]); o[4] = np.r_[o[4], b[4]]; ch = True; break
            else: out.append(b)
        bx = out
    return bx
def pack(R, W, H):
    """Skyline packing of (w, h); None when it does not fit."""
    sky = [(0, 0, W)]; pos = [None]*len(R)
    for i in sorted(range(len(R)), key=lambda i: (-R[i][1], -R[i][0])):
        w, h = R[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > W: break
            y, j = 0, k
            while j < len(sky) and sky[j][0] < x + w: y = max(y, sky[j][1]); j += 1
            if y + h <= H and (best is None or (y, x) < best[:2]): best = (y, x)
        if best is None: return None
        y, x = best; pos[i] = (x, y); new = []
        for (sx, sy, sw) in sky:
            if sx < x: new.append((sx, sy, min(sw, x - sx)))
            if sx + sw > x + w: a = max(sx, x + w); new.append((a, sy, sx + sw - a))
        new.append((x, y + h, w)); sky = sorted(new)
    return pos
def sample(im, X, Y):
    h, w = im.shape[:2]; return cv2.remap(im, X.astype(np.float32) % w, Y.astype(np.float32) % h, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
def lin(a): return np.where(a <= .04045, a/12.92, ((a + .055)/1.055)**2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a*12.92, 1.055*a**(1/2.4) - .055)
PAD = 4
def page(items, size):
    """items: dict(g, T, F, P, dens, mode). Packs every chart into one page, returns albedo, normals and the new uv per garment."""
    B = []
    for n, it in enumerate(items):
        t = it['T'][it['F'][..., 1]]; p = it['P'][it['F'][..., 0]]; ar = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1); e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; au = np.abs(e1[:, 0]*e2[:, 1] - e1[:, 1]*e2[:, 0])
        for b in islands(it['T'], it['F'][..., 1]):
            f = b[4]; k = np.sqrt(ar[f].sum()/max(au[f].sum(), 1e-9)); b[2], b[3] = min(b[2], b[0] + 1), min(b[3], b[1] + 1); B.append((n, b, k*it.get('dens', 1)))       # uv units to decimetres
    lo, hi = .5, 400
    for _ in range(22):
        s = (lo*hi)**.5; R = [(int(np.ceil((b[2]-b[0])*k*s)) + 2*PAD + 1, int(np.ceil((b[3]-b[1])*k*s)) + 2*PAD + 1) for _, b, k in B]
        if any(r[0] > size or r[1] > size for r in R) or pack(R, size, size) is None: hi = s
        else: lo = s
    s = lo; R = [(int(np.ceil((b[2]-b[0])*k*s)) + 2*PAD + 1, int(np.ceil((b[3]-b[1])*k*s)) + 2*PAD + 1) for _, b, k in B]; pos = pack(R, size, size)
    alb = np.zeros((size, size, 4), np.float32); nrm = np.full((size, size, 3), (.5, .5, 1), np.float32); used = np.zeros((size, size), np.uint8); uv = [np.zeros((len(it['F']), 3, 2)) for it in items]
    for (n, b, k), (w, h), (x, y) in zip(B, R, pos):
        it = items[n]; g = it['g']; K = k*s; f = b[4]; uv[n][f] = ((it['T'][it['F'][f][..., 1]] - [b[0], b[1]])*[K, K] + PAD + [x, y] + .5)/size
        yy, xx = np.mgrid[0:h, 0:w]; U, V = b[0] + (xx - PAD)/K, b[1] + (yy - PAD)/K
        def get(im):
            q = max(1., im.shape[1]/K); ss = int(min(4, np.ceil(q))); acc = 0
            for a in range(ss):
                for c in range(ss): acc = acc + sample(im, (U + ((a + .5)/ss - .5)/K)*im.shape[1] - .5, (1 - (V + ((c + .5)/ss - .5)/K))*im.shape[0] - .5).astype(np.float32)
            return acc/(ss*ss*255)
        t = it['tex2']; t = t.get(int(it['reg'][f[0]]), t[None]); c = get(t); c[..., :3] = lin(c[..., :3])
        if g['ao'] is not None: c[..., :3] *= (get(g['ao'])[..., :1])**.8
        alb[y:y+h, x:x+w] = c; used[y:y+h, x:x+w] = 1
        if g['nrm'] is not None: m = get(g['nrm'])[..., :3]; nrm[y:y+h, x:x+w] = m
    return alb, nrm, uv, s

def dilate(rgb, a, it=24):
    """Carries colour into transparent texels so that small mips keep their edges."""
    m = a > .35; out = rgb.copy(); w = m.astype(np.float32)
    acc, ww = out*w[..., None], w
    for k in (3, 7, 15, 31, 63):
        A2, W2 = cv2.blur(acc, (k, k)), cv2.blur(ww, (k, k)); f = (w < .5) & (W2 > 1e-3); out[f] = (A2/np.maximum(W2, 1e-6)[..., None])[f]; w = np.maximum(w, f)
        acc, ww = out*w[..., None], w.astype(np.float32)
    return out

# skin page shared by every body: head large, trunk, hands and feet small
SKIN_BOX = [  # x0, y0, x1, y1 in the original (of 1100), then x, y, scale in the page (of 1024)
    ((697, 194, 1100, 944), (480, 0, 1024/750)), ((0, 22, 836, 952), (0, 0, 478/836)),
    ((396, 878, 846, 1096), (0, 534, 478/450)), ((20, 906, 412, 1096), (0, 768, 478/392)), ((826, 940, 1024, 1090), (978, 0, .22))]
def skinuv(T):
    x, y = T[..., 0]*1100, (1 - T[..., 1])*1100; out = np.zeros(T.shape); c = np.stack([x.mean(-1), y.mean(-1)], -1); done = np.zeros(len(T), bool)
    for (x0, y0, x1, y1), (px, py, s) in [SKIN_BOX[i] for i in (4, 0, 2, 3, 1)]:
        f = ~done & (x.min(-1) >= x0 - 1) & (x.max(-1) <= x1 + 1) & (y.min(-1) >= y0 - 1) & (y.max(-1) <= y1 + 1); out[f, :, 0] = (px + (x[f] - x0)*s)/1024; out[f, :, 1] = (py + (y[f] - y0)*s)/1024; done |= f
    return out, done
def skinpage(path):
    im = np.asarray(Image.open(path).convert('RGB')); n = im.shape[0]; out = np.zeros((1024, 1024, 3), np.uint8); out[:] = im[int(n*.02), int(n*.02)]
    for (x0, y0, x1, y1), (px, py, s) in [SKIN_BOX[i] for i in (1, 2, 3, 0, 4)]:
        c = im[int(y0/1100*n):int(y1/1100*n), int(x0/1100*n):int(x1/1100*n)]; w, h = round((x1-x0)*s), round((y1-y0)*s); c = cv2.resize(c, (w, h), interpolation=cv2.INTER_AREA); out[py:py+h, px:px+w] = c[:1024-py, :1024-px]
    return out
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from people_cast import CAST, SKINS

def tint(tex, how, logo=()):
    """Grey a garment so that the crowd can wear it in any colour (linear mean .5); 'raw' keeps its own colours.
    plain: no pattern at all; tee: weave and seams only, prints wiped; soft: pattern toned down; fine: large shades removed; grey: as it is."""
    if how == 'raw': return tex.copy()
    t = tex.astype(np.float32)/255; a = t[..., 3:]; L = lin(t[..., :3])@np.array([.3, .59, .11], np.float32); m = a[..., 0] > .5; k = max(np.median(L[m]) if m.any() else .5, 1e-3); n = tex.shape[0]
    if how == 'plain': L = np.full_like(L, .5)
    elif how == 'tee':
        w = np.ones_like(L); w[(t[..., 0] > t[..., 2] + .04)] = 0
        for x0, y0, x1, y1 in logo: w[int(y0*n):int(y1*n), int(x0*n):int(x1*n)] = 0
        w = cv2.erode(w, np.ones((5, 5))); lo = cv2.GaussianBlur(L*w, (0, 0), n/150)/np.maximum(cv2.GaussianBlur(w, (0, 0), n/150), 1e-3); L = .5 + np.clip((L - lo)*w/k*.5, -.12, .12)
    else:
        L = L/k*.5
        if how == 'fine': L = .5 + (L - cv2.GaussianBlur(L, (0, 0), n/90))*.7
        if how == 'soft': L = .5*np.maximum(L/.5, .02)**.45
        L = np.clip(L, .08, 1)
    return np.dstack([np.repeat(srgb(L)[..., None], 3, 2)*255, a*255]).astype(np.uint8)

def covered(P, N, Q, T, back, far):
    """Points hidden under cloth, a ring of neighbours kept."""
    P, N, Q = [np.ascontiguousarray(a, np.float32) for a in (P, N, Q)]; T = np.ascontiguousarray(T, np.int32); out = np.zeros(len(P), np.uint8); lib.cover(*[a.ctypes.data_as(ctypes.c_void_p) for a in (P, N)], len(P), Q.ctypes.data_as(ctypes.c_void_p), T.ctypes.data_as(ctypes.c_void_p), len(T), ctypes.c_float(back), ctypes.c_float(far), out.ctypes.data_as(ctypes.c_void_p)); return out > 0
def shrink(h, F, n=1):
    for _ in range(n): b = ~h[F].all(1); h = h.copy(); h[np.unique(F[b])] = False
    return h
def build(c):
    V = shape(c); J, ends = pivots(V); pieces = []; kill = set()
    # body
    g = [garment(q[0]) for q in c['wear']]
    for q, e in zip(c['wear'], g):
        if not (len(q) > 2 and q[2].get('nokill')): kill |= {i for i in e['kill'] if i < 13380}
    fits = [fit(e, V)[0] + (normals(fit(e, V)[0], e['F'][..., 0])*q[2]['puff'] if len(q) > 2 and q[2].get('puff') else 0) for q, e in zip(c['wear'], g)]
    P, F = V[:13380], BF; dead = np.zeros(len(V), bool); dead[list(kill)] = 1; cloth = [i for i, q in enumerate(c['wear']) if q[1] in (TOP, BOTTOM, PRINT)]
    for i in cloth: dead[:13380] |= shrink(covered(P, normals(P, BF[..., 0]), fits[i], g[i]['F'][..., 0], .12, .45), BF[..., 0], 2)
    f = ~dead[F[..., 0]].all(1); F = F[f]; uv, ok = skinuv(BT[F[..., 1]]); F, uv = F[ok], uv[ok]
    N = normals(P, BF[..., 0]); y = P[F[..., 0]].mean(1)
    pieces.append(dict(P=P, N=N, W=BW[:13380], F=F[..., 0], uv=uv, reg=np.full(len(F), SKIN), name='skin', keep=c.get('skinKeep', 3400)))
    items = []
    for q, e in zip(c['wear'], g):
        o = q[2] if len(q) > 2 else {}; P, W = fit(e, V); F = e['F']; n = normals(P, F[..., 0]); 
        if o.get('puff'): P = P + n*o['puff']
        reg = np.full(len(F), q[1])
        if o.get('split'):                                   # one mesh, several garments
            lab = parts(F[..., 0], len(P))[F[:, 0, 0]]
            for l in np.unique(lab): s = lab == l; yy = P[F[s][..., 0]][..., 1]; lo, hi = yy.min(), yy.max(); print('  part', l, s.sum(), round(float(lo - J[0][1]), 2), round(float(hi - J[0][1]), 2)); reg[s] = o['split'](lo, hi, J) if 'belt' not in o or lo > J[0][1] - .3 or hi < J[0][1] + .3 else np.where(yy.mean(1) > J[0][1] + o['belt'], TOP, BOTTOM)
        if 'drop' in o:
            lab = parts(F[..., 0], len(P))[F[:, 0, 0]]; keep = np.ones(len(F), bool)
            for l in np.unique(lab):
                s = lab == l; p = P[F[s][..., 0]].reshape(-1, 3)
                if o['drop'](p, J): keep[s] = 0
            F, reg = F[keep], reg[keep]
        hat = [i for i, w in enumerate(c['wear']) if '/hats' in '/' + w[0] or 'fedora' in w[0]]
        if '/hair/' in q[0] and hat: h = covered(P, n, fits[hat[0]], g[hat[0]]['F'][..., 0], .35, 1.2); k = ~h[F[..., 0]].any(1); F, reg = F[k], reg[k]
        tex = np.asarray(Image.open(f"{A}/{o['pic']}").convert('RGBA')) if o.get('pic') else e['tex'] if e['tex'] is not None else np.full((64, 64, 4), 200, np.uint8); how = o.get('tint')
        def one(h):
            t = tint(tex, h, o.get('logo', ())) if h else tex.copy()
            if o.get('solid') is not None: t = np.dstack([np.full(tex.shape[:2] + (3,), o['solid'], np.uint8), tex[..., 3]])
            if o.get('opaque'): t = np.dstack([t[..., :3], np.full(t.shape[:2], 255, np.uint8)])
            if o.get('gain'): t = np.dstack([(srgb(lin(t[..., :3]/255.)*o['gain'])*255).astype(np.uint8), t[..., 3]])
            return t
        t2 = {k: one(h) for k, h in how.items()} if isinstance(how, dict) else {None: one(how)}; t2.setdefault(None, next(iter(t2.values())))
        items.append(dict(g=e, T=e['T'], F=F, P=P, W=W, N=n, reg=reg, dens=o.get('dens', 1), tex2=t2, name=os.path.basename(q[0]), keep=o.get('keep')))
    alb, nrm, uvs, dens = page(items, 1536); print(c['name'], 'height %.2f' % (np.ptp(V[:13380, 1])/10), 'texels/m %.0f' % (dens*10), [(i['name'], len(i['F'])) for i in items], flush=True)
    for it, u in zip(items, uvs): pieces.append(dict(P=it['P'], N=it['N'], W=it['W'], F=it['F'][..., 0], uv=u, reg=it['reg'], name=it['name'], keep=it['keep']))
    a = alb[..., 3]; rgb = dilate(alb[..., :3], a); Image.fromarray((np.dstack([srgb(rgb), a])*255 + .5).astype(np.uint8)).save(f'{WORK}/{c["name"]}_c.png')
    Image.fromarray(cv2.resize((np.clip(nrm, 0, 1)*255 + .5).astype(np.uint8), (768, 768), interpolation=cv2.INTER_AREA)).save(f'{WORK}/{c["name"]}_n.png')
    # one vertex per (point, uv); everything in metres, soles on the ground
    y0 = min(p['P'][np.unique(p['F'])][:, 1].min() for p in pieces); X0 = J[0][0]; Z0 = J[BI['thigh.L']][2]; O = np.array([X0, y0, Z0])
    VP, VN, VW, VU, VR, IX, PI, LAB = [], [], [], [], [], [], [], []; base = 0
    for k, p in enumerate(pieces):
        F, u = p['F'], p['uv']; key = np.c_[F.reshape(-1), np.round(u.reshape(-1, 2)*65535).astype(int), np.repeat(p['reg'], 3)]; uq, inv = np.unique(key, axis=0, return_inverse=True); v = uq[:, 0]
        VP.append((p['P'][v] - O)/10); VN.append(p['N'][v]); VW.append(p['W'][v]); VU.append(uq[:, 1:3]); VR.append(uq[:, 3]); IX.append(inv.reshape(-1, 3) + base); PI += [k]*len(F); base += len(uq)
    VP, VN, VW, VU, VR, IX = map(np.concatenate, (VP, VN, VW, VU, VR, IX)); VP = VP.astype(np.float32); VN = VN.astype(np.float32); ao = np.zeros(len(VP), np.float32); T = np.ascontiguousarray(IX.astype(np.int32))
    lib.ao(VP.ctypes.data_as(ctypes.c_void_p), VN.ctypes.data_as(ctypes.c_void_p), len(VP), T.ctypes.data_as(ctypes.c_void_p), len(T), 300, ctypes.c_float(.012), ao.ctypes.data_as(ctypes.c_void_p))
    top = np.argsort(-VW, 1)[:, :4]; w = np.take_along_axis(VW, top, 1); w /= w.sum(1, keepdims=True); wi = np.round(w*255).astype(int); wi[:, 0] += 255 - wi.sum(1)
    J = (J - O)/10; ends = {k: ((v - O)/10).round(5).tolist() for k, v in ends.items()}
    # the seat of the trousers and the lips, found on the mesh itself
    meta = dict(name=c['name'], sex=c['sex'], bones=BONES, joints=J.round(5).tolist(), ends=ends, pieces=[dict(name=p['name'], keep=p['keep']) for p in pieces], **c.get('meta', {}))
    m = V[target('expression/units/caucasian/mouth-corner-puller')[0]]; m = (m - O)/10; meta['mouth'] = [0, float(m[:, 1].mean()), float(m[:, 2].max())]
    d = f'{WORK}/{c["name"]}'
    for n, arr, t in (('p', VP, '<f4'), ('n', VN, '<f4'), ('u', VU, '<u2'), ('r', VR, 'u1'), ('a', np.clip(ao*255, 0, 255), 'u1'), ('b', top, 'u1'), ('w', wi, 'u1'), ('i', IX, '<u4'), ('k', np.array(PI), 'u1')): arr.astype(t).tofile(f'{d}.{n}')
    json.dump(meta, open(d + '.json', 'w'))
if __name__ == '__main__':
    if not ONLY or 'skins' in ONLY:
        for i, (n, p) in enumerate(SKINS): Image.fromarray(skinpage(glob.glob(f'{A}/{p}/*.png')[0])).save(f'{WORK}/skin{i}.png')
    for c in CAST:
        if not ONLY or c['name'] in ONLY: build(c)
    json.dump([c['name'] for c in CAST], open(WORK + '/cast.json', 'w'))
