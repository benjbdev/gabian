"""The straight-on image of each front at a given relief. Pass 1 (no model yet): the bare wall plane, for finding windows and balconies. Pass 2: with the model's own depths.
Usage: python flat.py <pano_dir> <tiles_dir> <work_dir> 1|2 [front ids...]   writes <work_dir>/im<pass>/<id>.npz"""
import sys, os, json, time, numpy as np, cv2
from multiprocessing import Pool
import facades as F, relief as R
WD = sys.argv[3]; GD, GI, UP = R.GD, R.GI, R.UP
def plane(f, D):
    """depth of the bare wall for every column: per laser piece, the depth most of its height lies at"""
    H, W = D.shape; r0, r1 = int((UP + .8)/GD), H - int(3.6/GD); out = np.full(W, np.nan, 'f4'); B = np.arange(-2.7, 3.3, .04)
    def mode(a): h = np.histogram(a, B)[0].astype('f4'); h = np.convolve(h, np.ones(5)/5, 'same'); k = h.argmax(); s = np.abs(a - B[k]) < .12; return float(np.median(a[s])) if s.sum() > 20 else 0.
    sg = sorted([s for s in f['s']], key=lambda s: s[1] - s[0]) if not f.get('one') else [(0, f['L'], 0)]
    whole = mode(D[r0:r1].ravel()) if r1 > r0 + 5 else 0.
    for a, b, d in sg[::-1]:
        i, j = int(max(a, 0)/GD), int(min(b, f['L'])/GD); 
        if j - i < 4: continue
        m = mode(D[r0:r1, i:j].ravel()) if (b - a) > 2.2 and r1 > r0 + 5 else whole
        if abs(m - whole) > .9: m = whole
        k = np.isnan(out[i:j]); out[i:j][k] = m
    out[np.isnan(out)] = whole; return out
def go(a):
    p, fi, f, cams, gains = a; t0 = time.time(); cv2.setNumThreads(1); z = np.load(f'{WD}/fr/{fi}.npz'); D = z['D']; f = dict(f, L=D.shape[1]*GD); w2, h2 = int(round(f['L']/GI)), int(round((f['y1'] + UP - f['y0'])/GI)); dw = plane(f, D); smp = [] if p == 1 else None
    if p == 1: M = np.tile(cv2.resize(dw[None], (w2, 1), interpolation=cv2.INTER_NEAREST), (h2, 1))
    else: M = np.load(f'{WD}/mod/{fi}.npy').astype('f4'); M = cv2.resize(M, (w2, h2), interpolation=cv2.INTER_NEAREST)
    o, see, spr = R.ortho(f, cams, gains, D, M, 8, sample=smp); img = np.clip(np.exp(o) - .01, 0, 3); q = lambda a: np.clip(cv2.resize(a, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)*255, 0, 255).astype('u1')
    np.savez_compressed(f'{WD}/im{p}/{fi}.npz', img=np.clip(img**(1/2.2)*160, 0, 255).astype('u1'), see=q(see), spr=q(spr), dw=dw); print(p, fi, f"{f['L']:.0f} m {time.time() - t0:.0f} s", flush=True)
    if p == 1: import pickle; os.makedirs(f'{WD}/smp', exist_ok=True); pickle.dump((fi, smp), open(f'{WD}/smp/{fi}.pkl', 'wb'))
    return fi
if __name__ == '__main__':
    p = int(sys.argv[4]); ids = [int(a) for a in sys.argv[5:]]; os.makedirs(f'{WD}/im{p}', exist_ok=True); J = [(p, *j) for j in R.jobs(ids, 3.) if os.path.exists(f'{WD}/fr/{j[0]}.npz') and (p == 1 or os.path.exists(f'{WD}/mod/{j[0]}.npy')) and (p == 2 or not os.path.exists(f'{WD}/smp/{j[0]}.pkl'))]; J.sort(key=lambda j: int(np.median([c['t'] for c in j[3]]))); print(len(J), 'fronts', flush=True)
    with Pool(max(1, min(5, len(J))), F.init) as P: r = [x for x in P.imap_unordered(go, J, 1)]
