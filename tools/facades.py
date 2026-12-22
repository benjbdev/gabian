"""Straighten open 360-degree street photos (Panoramax, IGN, Licence Ouverte) onto the real walls round the Vieux-Port.
Usage: python facades.py <pano_dir> <tiles_dir> <out_dir>   needs cal2.json from the skyline calibration."""
import sys, json, gzip, os, numpy as np, cv2, warnings
warnings.filterwarnings('ignore'); np.seterr(all='ignore')
from multiprocessing import Pool
PD, TD, OD = (sys.argv + ['']*3)[1:4]; RES = .025
def read(p):
    b = gzip.decompress(open(p, 'rb').read()); n = np.frombuffer(b, '<u4', 1)[0]; h = json.loads(b[4:4+n]); T = {'i2': '<i2', 'u1': 'u1', 'u2': '<u2', 'i4': '<i4', 'u4': '<u4', 'f4': '<f4'}
    return h, {k: np.frombuffer(b, T[t], c, 4 + n + o) for k, (t, o, c) in h['s'].items()}
def Rm(yaw, pitch, roll):
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    return np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]) @ np.array([[1,0,0],[0,cp,sp],[0,-sp,cp]]) @ np.array([[cr,-sr,0],[sr,cr,0],[0,0,1]])
X0, Z0 = -600, -1300; G = {}
def init(): G['m'] = np.load(PD + '/clean.npy', mmap_mode='r'); G['g'] = np.load(PD + '/mnt.npy', mmap_mode='r'); G['im'] = {}
def sees(c, P):
    """fraction of wall points P with a free line to the camera, by the laser surface"""
    C = np.array([c['x'], c['h'], c['z']]); d = P - C; L = np.linalg.norm(d[:, [0, 2]], axis=1); ok = 0
    for q, l in zip(d, L):
        t = np.arange(2., max(l - 1.6, 2.1), .5) / l; x, y, z = C[0] + q[0]*t, C[1] + q[1]*t, C[2] + q[2]*t; ok += not np.any(G['m'][((z - Z0)*2).astype(int), ((x - X0)*2).astype(int)] > y + .25)
    return ok / len(P)
def image(c):
    k = c['id']
    if k not in G['im']:
        if len(G['im']) > 14: G['im'].pop(next(iter(G['im'])))
        G['im'][k] = cv2.imread(f"{PD}/img/{k}.jpg")
    return G['im'][k]
def rect(c, w, W, H):
    im = image(c); h_, w_ = im.shape[:2]; u = (np.arange(W) + .5) / W; v = (np.arange(H) + .5) / H
    X = w['p'][0] + (w['q'][0] - w['p'][0])*u; Z = w['p'][1] + (w['q'][1] - w['p'][1])*u; Y = w['y1'] - (w['y1'] - w['y0'])*v
    dx, dz = np.tile(X - c['x'], (H, 1)), -np.tile(Z - c['z'], (H, 1)); dy = np.tile((Y - c['h'])[:, None], (1, W)); D = np.stack([dx, dy, dz], -1) @ Rm(c['yaw'], c['pitch'], c['roll'])
    lon = np.arctan2(D[..., 0], D[..., 2]); lat = np.arctan2(D[..., 1], np.hypot(D[..., 0], D[..., 2])); mx = ((lon / (2*np.pi) + .5)*w_ - .5).astype('f4'); my = ((.5 - lat/np.pi)*h_ - .5).astype('f4')
    return cv2.remap(im, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
def wall(a):
    w, cams = a; L = w['L']; Hm = w['y1'] - w['y0']; W, H = max(8, round(L/RES)), max(8, round(Hm/RES)); W, H = min(W, 4000), min(H, 1800)
    mid = (np.array(w['p']) + w['q'])/2; n = np.array(w['n']); P = np.array([[w['p'][0] + (w['q'][0]-w['p'][0])*u + n[0]*.4, w['y0'] + Hm*v, w['p'][1] + (w['q'][1]-w['p'][1])*u + n[1]*.4] for u in (.1, .5, .9) for v in (.45, .85)]); S = []
    for c in cams:
        d = np.array([c['x'], c['z']]) - mid; t = np.hypot(*d); cs = d @ n / t
        if t > 85 or cs < .28 or d @ n < 2.5: continue
        wpx = 12288 if 'imaj' in c['cam'] else 7680; S.append((wpx/(2*np.pi*np.hypot(t, Hm*.35))*cs**1.5*(.55 + .6*min(c['fit'], 1)), c))
    S.sort(key=lambda s: -s[0]); V = []
    for s, c in S[:26]:
        f = sees(c, P)
        if f > .6: V.append((s*f, c))
    if not V: return None
    V.sort(key=lambda s: -s[0]); fam = V[0][1]['cam'][:4]; V = [v for v in V if v[1]['cam'][:4] == fam][:9]
    I = [rect(c, w, W, H) for _, c in V]; ref = I[0]; gs = max(1, max(W, H)//700); small = lambda i: cv2.GaussianBlur(cv2.cvtColor(cv2.resize(i, (max(W//gs, 8), max(H//gs, 8)), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), (0, 0), 1.).astype('f4'); r = small(ref); mask = np.full(r.shape, 255, 'u1'); mask[int(r.shape[0]*.72):] = 0
    keep = [ref.astype('f4')]
    for im in I[1:]:
        g = small(im); M = np.eye(2, 3, dtype='f4')
        try:
            cc, M = cv2.findTransformECC(r, g, M, cv2.MOTION_AFFINE, (3, 60, 1e-4), mask, 5); M[:, 2] *= gs
            if cc < .55 or abs(M[0, 0]-1) > .12 or abs(M[1, 1]-1) > .12 or np.abs(M[:, 2]).max() > 1.6/RES: continue
            k = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE).astype('f4'); gain = np.median(keep[0].reshape(-1, 3), 0)/np.maximum(np.median(k.reshape(-1, 3), 0), 1); keep.append(k*np.clip(gain, .6, 1.6))
        except cv2.error: pass
    if len(keep) >= 3:
        A = np.stack(keep); st = 2 if W*H > 4e5 else 1; B = A[:, ::st, ::st]; med = np.median(B, 0); cost = np.stack([cv2.GaussianBlur(np.abs(b - med).sum(2), (0, 0), 5/st*2) + (0 if i == 0 else 9 + 2*i) for i, b in enumerate(B)]); ch = cost.argmin(0).astype('u1'); ch = cv2.medianBlur(ch, 5); out = np.zeros_like(ref, 'f4'); tot = np.zeros((H, W, 1), 'f4')
        for i in range(len(A)):
            m = cv2.GaussianBlur(cv2.resize((ch == i).astype('f4'), (W, H)), (0, 0), 3)[..., None]; out += A[i]*m; tot += m
        out /= np.maximum(tot, 1e-4)
    else: out = keep[0]
    return dict(t=w['t'], i=w['i'], y0=w['y0'], y1=w['y1'], W=W, H=H, fam=fam, n=len(keep), s=float(V[0][0]), L=L, p=w['p']), cv2.imencode('.png', np.clip(out, 0, 255).astype('u1'))[1]
def walls(minL=1.5):
    out = []
    for gi in range(8, 13):
        for gj in range(10, 15):
            f = f'{TD}/{gi}_{gj}.bin'
            if not os.path.exists(f): continue
            h, s = read(f)
            if 'w' not in s: continue
            ox, oz = -5120 + gi*512, 6144 - (gj + 1)*512; w = s['w'].reshape(-1, 7)/40.; fl = s['wf']; bz = s['bz'][s['wb']]/40.
            for k in range(len(fl)):
                x1, z1, x2, z2, t1, t2, lo = w[k]; L = np.hypot(x2-x1, z2-z1); x, z = ox + (x1+x2)/2, oz + (z1+z2)/2
                if L < minL or not (-340 < x < 860 and -1010 < z < -270): continue
                nx, nz = -(z2-z1)/L, (x2-x1)/L; g = float(np.asarray(G['g'][int(z + nz*1. - Z0), int(x + nx*1. - X0)])); y1 = max(t1, t2)
                hi = lo > g + 2.5                                                       # a storey set back above a lower front
                if y1 - g < 2.5 or (fl[k] == 1 and not hi) or (hi and y1 - lo < 2): continue
                out.append(dict(t=f'{gi}_{gj}', i=int(k), p=(ox + x1, oz + z1), q=(ox + x2, oz + z2), n=(nx, nz), L=L, y0=float(lo) if hi else g - .1, y1=float(y1)))
    return out
if __name__ == '__main__':
    init(); cams = [c for c in json.load(open(PD + '/cal2.json')) if c['fit'] > .5 and c['n'] > 30]; ws = walls(); near = []
    C = np.array([[c['x'], c['z']] for c in cams]); ws = [w for w in ws if np.min(np.hypot(*(C - (np.array(w['p']) + w['q'])/2).T)) < 85]; ws.sort(key=lambda w: (round(w['p'][0]/60), round(w['p'][1]/60)))
    if len(sys.argv) > 4: x, z, r = map(float, sys.argv[4].split(',')); ws = [w for w in ws if abs(w['p'][0]-x) < r and abs(w['p'][1]-z) < r]
    jobs = [(w, [c for c in cams if np.hypot(c['x']-w['p'][0], c['z']-w['p'][1]) < 85 + w['L']]) for w in ws]; print(len(cams), 'photos', len(jobs), 'walls')
    with Pool(9, init) as P: R = [r for r in P.imap(wall, jobs, 6) if r]
    import pickle; pickle.dump(R, open(PD + '/fac.pkl', 'wb')); print(len(R), 'walls with photos', 'area', round(sum((m['W']*m['H']) for m, _ in R)/1e6, 1), 'Mpx')
