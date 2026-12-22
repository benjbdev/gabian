"""Depth of every front from many views at once, and its true straight-on image.
A sweep of planes parallel to the front finds how far each point stands out (balconies, cornices, awnings) or in (loggias, windows); the image is then sampled at the right depth in every
photo, so nothing is skewed or doubled, and passers-by, cars and lamps fall out against the other views.
Usage: python relief.py <pano_dir> <tiles_dir> <work_dir> [front ids...]   needs cal3.json and fronts.json from pose.py; writes <work_dir>/fr/<id>.npz"""
import sys, json, os, numpy as np, cv2, time
from scipy import ndimage as ndi
from multiprocessing import Pool
import facades as F
PD, TD, WD = sys.argv[1:4]; F.PD, F.TD = PD, TD
GD, GI = .05, .02                                                         # metres a pixel: depth, image
DS = np.arange(-2.7, 3.31, .075).astype('f4'); UP = 3.                    # depths tried; metres kept above the eave
G = {}
def band(c, half=False):
    """the part of a photo between 76 degrees up and 24 down, and its first row; a cache holds about 550 MB"""
    k = (c['id'], half)
    if k in G: G[k] = G.pop(k); return G[k]
    f = G.get((c['id'], False))
    if not f: im = cv2.imread(f"{PD}/img/{c['id']}.jpg"); h = im.shape[0]; r0, r1 = int(h*14/180)//2*2, int(h*114/180)//2*2; f = (im[r0:r1].copy(), r0)
    v = (cv2.resize(f[0], None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), f[1]) if half else f
    G[k] = v
    while sum(a.nbytes for a, _ in G.values()) > 6e8 and len(G) > 2: G.pop(next(iter(G)))
    return v
def size(c): return (7680, 3840) if c['cam'][0] == 'Q' else (12288, 6144)
def take(c, X, scale=1., flat=False):
    """photo c at points (..., 3) in E, U, N; scale: photo pixels per wanted pixel"""
    half = scale > 1.6; im, r0 = band(c, half); h = im.shape[1]/2; w = im.shape[1]; k = 2 if half else 1; Y = X
    if flat: H, W = X.shape[:2]; i, j = np.append(np.arange(0, H - 1, 4), H - 1), np.append(np.arange(0, W - 1, 4), W - 1); Y = X[i][:, j]                       # smooth over a plane: every fourth point will do
    d = (Y - np.array([c['x'], c['h'], -c['z']])) @ np.array(c['R']); lon = np.arctan2(d[..., 0], d[..., 2]); m = lon[lon.shape[0]//2, lon.shape[1]//2]; lon = m + (lon - m + np.pi) % (2*np.pi) - np.pi
    mx = (lon/(2*np.pi) + .5)*w - .5; my = (.5 - np.arctan2(d[..., 1], np.hypot(d[..., 0], d[..., 2]))/np.pi)*h - .5 - r0/k
    if flat: gx, gy = np.meshgrid(np.interp(np.arange(W), j, np.arange(len(j))).astype('f4'), np.interp(np.arange(H), i, np.arange(len(i))).astype('f4')); mx, my = (cv2.remap(a.astype('f4'), gx, gy, cv2.INTER_LINEAR) for a in (mx, my))
    return cv2.remap(im, mx.astype('f4'), my.astype('f4'), cv2.INTER_LINEAR if half else cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
def pts(f, u, y, d):
    o, a, n = f['o'], f['u'], f['n']; return np.stack([o[0] + a[0]*u + n[0]*d, y + 0*u + 0*d, -(o[1] + a[1]*u + n[1]*d) + 0*y], -1)
def quality(c, f, u0, u1, y):
    """pixels a metre on the wall, less for slanting views"""
    p = np.array([c['x'], c['z']]) - np.array(f['o']) - np.array(f['u'])*(u0 + u1)/2; e = p @ f['n']; t = np.hypot(*p); s = p @ f['u']
    if e < 2.5 or t > 80 or e/t < .22: return 0, s/max(e, .1)
    px = 7680 if c['cam'][0] == 'Q' else 12288; r = np.hypot(t, max(y - c['h'], 0)); return px/(2*np.pi*r)*(e/r)**.7*(e/t)**.8, s/e
def views(f, cams, u0, u1, k):
    """the k best photos of a stretch, spread over the angles it is seen from"""
    ym = f['y0'] + (f['y1'] - f['y0'])*.6; P = pts(f, np.array([u0 + .5, (u0+u1)/2, u1 - .5]*2), np.array([ym]*3 + [f['y1'] - .7]*3), np.full(6, .7)); P[:, 2] *= -1; L = []
    for c in cams:
        q, s = quality(c, f, u0, u1, ym)
        if q > 0: L.append((q, s, c))
    L.sort(key=lambda t: -t[0]); out = []
    for q, s, c in L[:60]:
        if len(out) >= k: break
        if sum(abs(np.arctan(s) - np.arctan(t)) < .10 for _, t, _ in out) >= 2: continue
        v = F.sees(c, P)
        if v < .45: continue
        out.append((q*v, s, c))
    return sorted(out, key=lambda t: -t[0])
def sgm(C, g, P1=.07, P2=.42):
    """semi-global smoothing of a cost volume (h, w, depths), jumps cheaper at image edges"""
    H, W, D = C.shape; S = np.zeros_like(C); ex = np.exp(-np.abs(np.diff(g, axis=1, prepend=g[:, :1]))/14.); ey = np.exp(-np.abs(np.diff(g, axis=0, prepend=g[:1]))/14.)
    def run(C, e):
        out = np.empty_like(C); L = C[0].copy(); out[0] = L
        for i in range(1, len(C)):
            m = L.min(1, keepdims=True); p2 = np.maximum(P2*e[i], P1*1.5)[:, None]; b = np.minimum(L, m + p2); b[:, 1:] = np.minimum(b[:, 1:], L[:, :-1] + P1); b[:, :-1] = np.minimum(b[:, :-1], L[:, 1:] + P1); L = C[i] + b - m; out[i] = L
        return out
    S += run(C, ey) + run(C[::-1], np.roll(ey[::-1], 1, 0))[::-1]; T = C.transpose(1, 0, 2); S += (run(T, ex.T) + run(T[::-1], np.roll(ex.T[::-1], 1, 0))[::-1]).transpose(1, 0, 2); return S
def depth(f, V, u0, u1):
    """depth of a stretch on a GD grid (rows from the top), and how sure it is"""
    W, H = int(round((u1 - u0)/GD)), int(round((f['y1'] + UP - f['y0'])/GD)); u = u0 + (np.arange(W) + .5)*GD; y = f['y1'] + UP - (np.arange(H) + .5)*GD; uu, yy = np.meshgrid(u, y)
    k = (7, 7); box = lambda a, k=k: cv2.boxFilter(a, -1, k); pairs = [(i, j) for i in range(len(V)) for j in range(i + 1, len(V)) if .08 < abs(np.arctan(V[i][1]) - np.arctan(V[j][1])) < .75][:16]
    if len(pairs) < 2: pairs = [(i, j) for i in range(len(V)) for j in range(i + 1, len(V))]
    side = [np.arctan(V[i][1]) + np.arctan(V[j][1]) for i, j in pairs]; o = np.argsort(side); lft, rgt = o[:(len(o) + 1)//2 + 1], o[len(o)//2 - (len(o) > 1):]          # a jutting part hides what is behind it from one side only
    C = np.empty((H, W, len(DS)), 'f4'); ref = None
    for q, d in enumerate(DS):
        X = pts(f, uu, yy, d); I, full = [], []
        for _, _, c in V:
            g = cv2.cvtColor(take(c, X, 2., True), cv2.COLOR_BGR2GRAY).astype('f4'); full.append(g); g = cv2.GaussianBlur(g, (1, 3), .8) - cv2.blur(g, (13, 1)); m = box(g)*0;   # the photos lie side by side: only change along the wall tells depth
            s = np.sqrt(np.maximum(box(g*g) - m*m, 0)); I.append((g - m, s))
        cs = []
        for i, j in pairs:
            a, b = I[i], I[j]; z = (box(a[0]*b[0]) - 0*a[1])/(a[1]*b[1] + 6.); cs.append(1 - np.clip(z, -1, 1))
        C[..., q] = np.minimum(sum(cs[k] for k in lft)/len(lft), sum(cs[k] for k in rgt)/len(rgt))
        if abs(d) < .04: ref = np.median(np.stack(full[:5]), 0)
    C = np.minimum(C, .9); prior = .05*np.minimum(np.abs(DS), 1) + .02*np.abs(DS); S = sgm(C + prior, cv2.GaussianBlur(ref, (0, 0), 1)); i = S.argmin(2); i1 = np.clip(i, 1, len(DS) - 2); g = np.take_along_axis
    a, b, c = (g(S, (i1 + o)[..., None], 2)[..., 0] for o in (-1, 0, 1)); den = a - 2*b + c; off = np.where(den > 1e-5, np.clip((a - c)/(2*np.maximum(den, 1e-5)), -.5, .5), 0); d = DS[i1] + off*(DS[1] - DS[0]); conf = 1 - g(C, i[..., None], 2)[..., 0]
    return cv2.medianBlur(d.astype('f4'), 5), conf.astype('f4')
def seen(f, c, D, M):
    """which points at depths M photo c sees past the relief D (GD grid): march towards it"""
    H, W = D.shape; uu, yy = np.meshgrid((np.arange(W) + .5)*GD, f['y1'] + UP - (np.arange(H) + .5)*GD); p = np.array([c['x'], c['z']]) - np.array(f['o']); pu, pn = p @ f['u'], p @ f['n']; ok = np.ones((H, W), 'f4')
    for t in (.1, .2, .35, .5, .75, 1., 1.4, 1.9, 2.5, 3.2, 4.2):
        k = t/np.maximum(pn - M, 1.); a = (uu + (pu - uu)*k)/GD - .5; b = (f['y1'] + UP - (yy + (c['h'] - yy)*k))/GD - .5; o = cv2.remap(D, a.astype('f4'), b.astype('f4'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) - (M + t); ok *= np.clip(1 - (o - .05)/.10, 0, 1)
    return cv2.erode(ok, np.ones((3, 3), 'u1'))
def sweep(f, cams):
    """depth of a whole front, stretch by stretch"""
    L = f['L']; n = max(1, int(np.ceil(L/14.))); W, H = int(round(L/GD)), int(round((f['y1'] + UP - f['y0'])/GD)); acc, wt, cf = np.zeros((H, W), 'f4'), np.zeros((H, W), 'f4') + 1e-6, np.zeros((H, W), 'f4'); nv = []
    for i in range(n):
        c0, c1 = L*i/n, L*(i + 1)/n; a0, a1 = max(0, c0 - 1.), min(L, c1 + 1.); a0, a1 = round(a0/GD)*GD, round(a1/GD)*GD; V = views(f, cams, c0, c1, 9); nv.append(len(V))
        if len(V) < 2: continue
        d, s = depth(f, V, a0, a1); j = int(round(a0/GD)); w = d.shape[1]; ramp = np.minimum(np.minimum(np.arange(w) + 1, np.arange(w)[::-1] + 1)*GD/1., 1)[None]**2; acc[:, j:j+w] += d*ramp; wt[:, j:j+w] += ramp; cf[:, j:j+w] += s*ramp
    return acc/wt, cf/wt, (wt > 1e-3).mean(), nv
def ortho(f, cams, gains, D, M2, nmax=11, sample=None):
    """the front seen straight on: every photo read at depths M2 (GI grid), hidden parts by the relief D (GD grid). Returns log colour, seen share, spread between views"""
    L = f['L']; h2, w2 = M2.shape; M1 = cv2.resize(M2, (D.shape[1], D.shape[0]), interpolation=cv2.INTER_AREA); out = np.zeros((h2, w2, 3), 'f4'); tw = np.zeros((h2, w2, 1), 'f4') + 1e-6; hid, spr = np.zeros((h2, w2, 1), 'f4'), np.zeros((h2, w2, 1), 'f4'); m = max(1, int(np.ceil(L/8.))); see = {}
    for i in range(m):
        c0, c1 = L*i/m, L*(i + 1)/m; a0, a1 = int(max(0, c0 - .8)/GI), int(min(L, c1 + .8)/GI); V = views(f, cams, c0, c1, nmax)
        if not V: continue
        fam = V[0][2]['cam'][0]; V = [v for v in V if v[2]['cam'][0] == fam] if sum(v[2]['cam'][0] == fam for v in V) >= 3 else V
        uu, yy = np.meshgrid((np.arange(a0, a1) + .5)*GI, f['y1'] + UP - (np.arange(h2) + .5)*GI); X = pts(f, uu, yy, M2[:, a0:a1]); L_, M, Q = [], [], []
        for q, s, c in V:
            if c['id'] not in see: see[c['id']] = seen(f, c, D, M1)
            im = take(c, X, q*GI).astype('f4'); L_.append(np.log((im/255.)**2.2*np.array(gains.get(c['id'], [1, 1, 1]), 'f4') + .01)); M.append(cv2.resize(see[c['id']], (w2, h2), interpolation=cv2.INTER_LINEAR)[:, a0:a1]); Q.append(q)
        L_, M, Q = np.stack(L_), np.stack(M), np.array(Q, 'f4'); w_ = np.maximum(M, .02); hh, ww = h2//2, (a1 - a0)//2; dn = lambda a: cv2.resize(a, (ww, hh), interpolation=cv2.INTER_AREA); up = lambda a: cv2.resize(a, (a1 - a0, h2))
        def med(A):                                                       # weighted median per pixel on a half-size stack
            B = np.stack([dn(a) for a in A]); Wm = np.stack([dn(a) for a in w_]); g = B.mean(3); o = g.argsort(0); cw = np.take_along_axis(Wm, o, 0).cumsum(0); k = (cw >= cw[-1:]*.5).argmax(0); k = np.take_along_axis(o, k[None], 0)[0]
            return np.take_along_axis(B, k[None, ..., None], 0)[0]
        # bring every view onto the median: small smooth shifts left by stitching and pose
        to8 = lambda a: np.clip((a.mean(2) + 4.6)*55, 0, 255).astype('u1'); r8 = to8(med(L_)); dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); xx, y_ = np.meshgrid(np.arange(a1 - a0, dtype='f4'), np.arange(h2, dtype='f4'))
        for j in range(len(L_)):
            fl = dis.calc(r8, to8(dn(L_[j])), None); big = up(np.stack([cv2.GaussianBlur(cv2.medianBlur(np.clip(fl[..., k], -6, 6), 5), (0, 0), 9) for k in (0, 1)], -1))*2; L_[j] = cv2.remap(L_[j], xx + big[..., 0], y_ + big[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        Rb = cv2.GaussianBlur(med(L_), (0, 0), 2.); E = np.stack([np.abs(cv2.GaussianBlur(dn(l), (0, 0), 2.) - Rb).mean(2) for l in L_]); sp = (E*np.stack([dn(a) for a in w_])).sum(0)/np.stack([dn(a) for a in w_]).sum(0); E = np.stack([up(e) for e in E])
        wt = (Q/Q.max())[:, None, None]**5*np.exp(-(E/.22)**2)*np.maximum(M, .003); wt = np.stack([cv2.GaussianBlur(a, (0, 0), 4) for a in wt])[..., None]; o = (L_*wt).sum(0)/np.maximum(wt.sum(0), 1e-9)
        n_ = a1 - a0; ramp = np.minimum(np.minimum(np.arange(n_) + 1, np.arange(n_)[::-1] + 1)*GI/.8, 1)[None, :, None]; ramp = ramp*ramp*(3 - 2*ramp) + 1e-5; out[:, a0:a1] += o*ramp; tw[:, a0:a1] += ramp; hid[:, a0:a1] += M.max(0)[..., None]*ramp; spr[:, a0:a1] += up(sp)[..., None]*ramp
        if sample is not None:                                            # one-metre samples for matching exposures
            k = int(1/GI)
            for j, (q, s, c) in enumerate(V): t = (max(1, L_.shape[2]//k), h2//k); sample.append((c['id'], i, cv2.resize(L_[j], t, interpolation=cv2.INTER_AREA).astype('f2'), cv2.resize(M[j]*np.exp(-(E[j]/.3)**2), t, interpolation=cv2.INTER_AREA).astype('f2')))
    return out/tw, (hid/tw)[..., 0], (spr/tw)[..., 0]
def front(a):
    fi, f, cams, gains = a; t0 = time.time(); cv2.setNumThreads(1); W = int(round(f['L']/GD)); f = dict(f, L=W*GD); D, conf, ok, nv = sweep(f, cams)
    if ok < .25: return fi, None
    np.savez_compressed(f'{WD}/fr/{fi}.npz', D=D.astype('f4'), conf=conf.astype('f2'), d0=f['d0']); print(fi, f"{f['L']:.0f} m, views {nv}, {time.time() - t0:.0f} s", flush=True); return fi, 1
def jobs(ids=None, minL=3.5):
    ws, fr = json.load(open(WD + '/fronts.json')); cams = [c for c in json.load(open(WD + '/cal3.json')) if c['nray'] > 40 and c['px'] < 2.5]; C = np.array([[c['x'], c['z']] for c in cams]); J = []; off = json.load(open(WD + '/offset.json')); g = json.load(open(WD + '/gain.json')) if os.path.exists(WD + '/gain.json') else {}
    for fi, f in enumerate(fr):
        if ids and fi not in ids: continue
        xm, zm = f['o'][0] + f['u'][0]*f['L']/2, f['o'][1] + f['u'][1]*f['L']/2
        if not ids and (f['L'] < minL or abs(xm - 215) > 560 or abs(zm + 650) > 400 or f['y1'] - f['y0'] < 3 or f['L']*(f['y1'] - f['y0']) < 28): continue
        t = np.clip((C - f['o']) @ f['u'], 0, f['L']); near = np.hypot(*(C - f['o'] - t[:, None]*np.array(f['u'])).T); side = (C - f['o']) @ f['n']; k = np.nonzero((near < 62) & (side > 2.5))[0]
        if len(k) < 2: continue
        f = dict(f, d0=off[fi], o=[f['o'][k] + f['n'][k]*off[fi] for k in (0, 1)]); J.append((fi, f, [cams[i] for i in k], {cams[i]['id']: g[cams[i]['id']] for i in k if cams[i]['id'] in g}))
    return J
if __name__ == '__main__':
    F.init(); os.makedirs(WD + '/fr', exist_ok=True); ids = [int(a) for a in sys.argv[4:]]; J = jobs(ids); print(len(J), 'fronts', flush=True); J = [j for j in J if ids or not os.path.exists(f'{WD}/fr/{j[0]}.npz')]; tm = lambda j: int(np.median([c['t'] for c in j[2]])); nr = lambda j: min(abs((np.array([c['x'], c['z']]) - j[1]['o']) @ j[1]['n']) for c in j[2]); J.sort(key=lambda j: (j[1]['L']*(j[1]['y1'] - j[1]['y0']) < 150 or nr(j) > 32, tm(j)))
    with Pool(min(6, len(J)), F.init) as P: R = [r for r in P.imap_unordered(front, J, 4) if r[1]]; print(len(R), 'done')
