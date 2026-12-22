"""Exposure of every photo, from patches of wall seen by several: log colour = wall + photo. Usage: python gain.py <work_dir>   smp/*.pkl -> gain.json"""
import sys, glob, json, pickle, numpy as np
WD = sys.argv[1]; R = [pickle.load(open(p, 'rb')) for p in glob.glob(WD + '/smp/*.pkl')]; cams = {}; I, J, V, W = [], [], [], []; nj = 0
for fi, smp in R:
    by = {}
    for c, i, a, v in smp: by.setdefault(i, []).append((c, a, v))
    for i, l in by.items():
        H, Wd = l[0][1].shape[:2]; k = np.arange(H*Wd).reshape(H, Wd)[4:-1]
        for c, a, v in l: q = cams.setdefault(c, len(cams)); w = v[4:-1].astype('f4').ravel(); g = w > .5; I.append(np.full(g.sum(), q)); J.append(nj + k.ravel()[g]); V.append(a[4:-1].reshape(-1, 3)[g].astype('f4')); W.append(w[g])
        nj += H*Wd
I, J, V, W = np.concatenate(I), np.concatenate(J), np.concatenate(V), np.concatenate(W); g = np.zeros((len(cams), 3), 'f8'); print(len(V), 'samples', len(cams), 'photos')
for it in range(60):
    w = W*np.exp(-0*W); A = np.stack([np.bincount(J, w*(V[:, k] - g[I, k]), nj)/np.maximum(np.bincount(J, w, nj), 1e-6) for k in range(3)], 1); r = V - A[J] - g[I]; w = W/(1 + (r**2).sum(1)/.05); s = np.bincount(I, w, len(g)) + 3.
    for k in range(3): g[:, k] += np.bincount(I, w*r[:, k], len(g))/s
    m = g.mean(1, keepdims=True); g = m + (g - m)*1.; g -= np.median(g, 0)
print('spread', g.std(0).round(3), 'range', g.min(0).round(2), g.max(0).round(2)); json.dump({c: np.exp(-g[q]).tolist() for c, q in cams.items()}, open(WD + '/gain.json', 'w'))
