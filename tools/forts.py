# Fort walls, the ground inside them and the terrain to lower beneath, from the 1 m bare-earth and 0.5 m surface scans (LiDAR HD, IGN).
# python forts.py <raw_dir> <out.bin> [debug.png]
import sys, json, struct, gzip, warnings, numpy as np, cv2
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import nearest_points
from shapely import contains_xy
warnings.filterwarnings('ignore')
raw, out = sys.argv[1:3]; dbg = sys.argv[3] if len(sys.argv) > 3 else None
def grid(kind, n):
    A = np.vstack([np.hstack([np.fromfile(f'{raw}/{kind}_{i}_{j}.bil', '<f4').reshape(n, n) for i in (4, 5)]) for j in (6, 5)]); A[~np.isfinite(A) | (A < -50)] = 0; return A
T, S = grid('mnt', 1024), grid('mns', 2048)                    # x -1024.., z -1024..1024
def at(A, k, x, z): return ndi.map_coordinates(A, [(np.asarray(z) + 1024)*k - .5, (np.asarray(x) + 1024)*k - .5], order=1, mode='nearest')
JEAN = [(-420.5,-818.6),(-427.9,-791.3),(-431.2,-788),(-435.5,-786.4),(-438.8,-783),(-440.3,-778),(-439.4,-772.6),(-435.6,-768.6),(-430.5,-766.6),(-425.6,-765.1),(-401.9,-728.9),(-384.1,-715.6),(-358.4,-702.4),(-351.5,-704.8),(-348.8,-711),(-344.9,-716),(-337.6,-711),(-327,-716.9),(-313,-716.6),(-311.5,-708),(-297,-692.8),(-295,-681.6),(-281,-681.6),(-274.1,-696.6),(-292.6,-721.5),(-308.1,-742.6),(-325.6,-739.8),(-342.4,-789.9),(-326.4,-800.5),(-326.4,-857.2),(-393.9,-813.4)]
BAS = [(-317,-409.3),(-313.6,-498.3),(-335.4,-516.7),(-327,-540.1),(-305.8,-557.7),(-274.2,-562.3),(-258,-490),(-228.2,-489.6),(-217.4,-454.4),(-227.7,-447.6),(-206.5,-415.6),(-208.4,-411.3),(-251,-410.6),(-258.1,-437.2),(-258.1,-449.7),(-267.1,-456.1),(-268.6,-462.3),(-265.6,-466.4),(-269.3,-487.7),(-279.7,-539),(-277.1,-526),(-282,-528.8),(-308.8,-522.7),(-310.3,-518.3),(-303.8,-471.4),(-306.7,-409.4)]
BAS = [p for p in BAS if p not in ((-279.7,-539),(-277.1,-526))]; BAS.insert(BAS.index((-282,-528.8)), (-278,-526.6))
KEEP = [(-268,-485),(-233.6,-484.6),(-225.6,-457),(-257.6,-441),(-262.4,-458)]
HAUT = [(-341.6,-303.4),(-341.6,-338),(-306.5,-326),(-290,-351.5),(-266.4,-329.1),(-252.9,-333.6),(-243,-326.4),(-237.1,-338.4),(-231.6,-338.4),(-236.9,-307.6),(-244.9,-304.1),(-249.1,-286.1),(-247.1,-282.1),(-233.6,-268),(-235.4,-263.6),(-252.4,-254.6),(-255.1,-251.9),(-254.1,-245.1),(-248,-238),(-246.6,-217.9),(-270.6,-210.4),(-314.6,-198.9),(-341.4,-199.6),(-368.9,-212.9),(-362.9,-240.6),(-371,-260),(-381.9,-264.9),(-375.6,-280.4),(-370.4,-290),(-365,-307),(-350,-300)]
# name, outline, use the surface scan for the top, extra height let through for parapets, hole
REG = [('jean', JEAN, False, 1.7, None), ('bas', BAS, True, 0, KEEP), ('donjon', KEEP, True, 0, None), ('haut', HAUT, False, 2.6, None)]
heads, V, I, nodes, low = [], [], [], [], np.zeros((2048 // 4 + 1, 2048 // 4 + 1), bool); nv = 0; ni = 0; foot = np.full(low.shape, 1e9)
for name, P, surf, extra, hole in REG:
    pts = np.array(P, float); q = Polygon(P); assert q.is_valid, name
    if q.exterior.is_ccw: pts = pts[::-1]                       # z runs south: this keeps the outside on the left walking on
    B = ndi.percentile_filter(S, 25, 5) if surf else None; E = []
    top = (lambda x, z: at(B, 2, x, z)) if surf else (lambda x, z: np.minimum(at(S, 2, x, z), at(T, 1, x, z) + extra))
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]; d = b - a; L = np.hypot(*d); u = d/L; n = np.array([u[1], -u[0]])
        if q.contains(Point(*(a + d/2 + n*.4))): n = -n
        f = np.linspace(.1, .9, max(4, int(L*1.5))); inn = np.stack([top(*(a + d*f[:, None] - n*o).T) for o in ((1.2, 1.8, 2.4) if surf else (.6, 1.1, 1.6, 2.2))]); hi = inn.max(0) if not surf else np.median(inn, 0); o_ = np.stack([at(T, 1, *(a + d*f[:, None] + n*o).T) for o in (2, 3.2)]).min(0)
        E.append([round(float(v), 2) for v in (*a, np.percentile(hi, 60), np.percentile(o_, 8), np.median(at(T, 1, *(a + d*f[:, None] - n*2.4).T) if not surf else inn[2]))])
    if name == 'donjon':
        for e in E: e[3] = 12.5
    # ground inside, one metre apart, its rim drawn onto the outline
    x0, z0, x1, z1 = [int(np.floor(v)) for v in q.bounds]; g = q.buffer(-.55); W = x1 - x0 + 3; H = z1 - z0 + 3; X, Z = np.meshgrid(np.arange(W) + x0 - 1., np.arange(H) + z0 - 1.); ins = contains_xy(g, X, Z)
    if hole: hq = Polygon(hole); ins &= ~contains_xy(hq.buffer(-1.5), X, Z)
    safe = contains_xy(q.buffer(-1.3), X, Z); Y = at(B, 2, X, Z) if surf else ndi.median_filter(at(T, 1, X, Z), 3); ii = ndi.distance_transform_edt(~safe, return_distances=False, return_indices=True); Y = Y[ii[0], ii[1]]
    use = (ndi.maximum_filter(ins.astype('u1'), 3) > 0); idx = -np.ones(use.shape, int); vs = []
    for j, k in np.argwhere(use):
        x, z = X[j, k], Z[j, k]
        if not ins[j, k] and not (hole and hq.buffer(-1.5).contains(Point(x, z))): p = nearest_points(g.exterior, Point(x, z))[0]; x, z = p.x, p.y
        idx[j, k] = len(vs); vs.append((x, Y[j, k], z))
    tr = []
    for j in range(H - 1):
        for k in range(W - 1):
            c = idx[j, k], idx[j, k + 1], idx[j + 1, k], idx[j + 1, k + 1]
            if min(c) >= 0 and (ins[j, k] or ins[j, k + 1] or ins[j + 1, k] or ins[j + 1, k + 1]): tr += [(c[0], c[2], c[1]), (c[1], c[2], c[3])]
    vs = np.array(vs); tr = np.array(tr); ar = np.cross(vs[tr[:, 1]][:, [0, 2]] - vs[tr[:, 0]][:, [0, 2]], vs[tr[:, 2]][:, [0, 2]] - vs[tr[:, 0]][:, [0, 2]]); tr = tr[np.abs(ar) > .02]
    heads.append(dict(n=name, e=E, v=[nv, len(vs)], i=[ni, len(tr)*3])); V.append(vs); I.append(tr); nv += len(vs); ni += len(tr)*3
    print(name, len(pts), 'edges', len(vs), 'points', len(tr), 'triangles; area', round(q.area)); [print('  ', e) for e in E if dbg]
    # terrain nodes (every 4 m) under the fort
    GX, GZ = np.meshgrid(np.arange(low.shape[1])*4. - 1024, np.arange(low.shape[0])*4. - 1024)
    if name != 'donjon': low |= contains_xy(q.buffer(.9), GX, GZ)
    if name != 'donjon':                                       # and those the scan has smeared outside it: level with the ground five metres off
        for j, k in np.argwhere(contains_xy(q.buffer(5.5), GX, GZ) & ~contains_xy(q.buffer(.9), GX, GZ)):
            x, z = GX[j, k], GZ[j, k]; p = nearest_points(q.exterior, Point(x, z))[0]; d = np.array([x - p.x, z - p.y]); d /= np.hypot(*d); f = float(np.min(at(T, 1, *(np.array([p.x, p.y])[:, None] + d[:, None]*np.array([[3.5, 4.5, 5.5]]))))); foot[j, k] = min(foot[j, k], f)
Hn = np.minimum(at(T, 1, GX, GZ), np.where(low, 1e9, foot)); ii = ndi.distance_transform_edt(~~low, return_distances=False, return_indices=True); Hn = np.minimum(Hn, Hn[ii[0], ii[1]]); j, k = np.nonzero(low | (foot < 1e8)); nodes = np.c_[GX[j, k], Hn[j, k]*100 - np.where(low[j, k], 25, 0), GZ[j, k]]
sec, data, s = {}, b'', {}
for key, arr in (('v', np.round(np.concatenate(V)*50).astype('<i2')), ('i', np.concatenate(I).astype('<u2')), ('n', np.round(nodes).astype('<i2'))):
    data += b'\0'*(-len(data) % 4); s[key] = [arr.dtype.str[1:], len(data), int(arr.size)]; data += arr.tobytes()
h = json.dumps(dict(s=s, f=heads)).encode(); h += b' '*(-(len(h) + 4) % 4); open(out, 'wb').write(gzip.compress(struct.pack('<I', len(h)) + h + data, 9)); print(len(nodes), 'nodes;', round(len(open(out, 'rb').read())/1e3), 'KB')
