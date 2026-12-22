"""Where the picture of a front ends upwards, against where the laser says it ends."""
import numpy as np, cv2
def edge(f, im, W, GI, UP):
    """height by which the picture's roof line lies above the laser's, for each stretch: the strongest step from sky to building"""
    a = cv2.resize(im, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); g = GI*4; yT = f['y1'] + UP; L = np.log(a.mean(2) + .01); n = 6; C = np.cumsum(np.pad(L, ((1, 0), (0, 0))), 0); out = []; H = len(L)
    for r in W:
        i, j = max(0, int(r[0]/g)), min(L.shape[1], int(r[1]/g) + 1); ts = []
        for c in range(i, j):
            t = np.interp(c*g, [p[0] for p in r[4]], [p[1] for p in r[4]]); k0 = int((yT - t)/g); K = np.arange(max(n, k0 - int(1.5/g)), min(H - n, k0 + int(1.5/g)))
            if len(K) < 5: continue
            up, dn = (C[K, c] - C[K - n, c])/n, (C[K + n, c] - C[K, c])/n; e = up - dn; b = a[np.maximum(K - 3, 0), c]; e = np.where((b[:, 0] > b[:, 2]*1.0) & (up > np.log(.10)), e, 0) - np.abs(K - k0)*g*.12; q = int(np.argmax(e))
            if e[q] > .35: ts.append((k0 - K[q])*g)
        d = float(np.median(ts)) if len(ts) > max(4, .25*(j - i)) else 0.; out.append(d if abs(d) > .06 else 0.)
    return out
