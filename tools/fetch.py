"""Download the open data the city is built from. Usage: python fetch.py <raw_dir>
IGN Géoplateforme (Licence Ouverte 2.0): LiDAR HD, BD ORTHO, BD TOPO. OpenStreetMap (ODbL)."""
import sys, os, json, time, warnings
warnings.filterwarnings('ignore')
import requests, numpy as np
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer
RAW = sys.argv[1]; os.makedirs(RAW, exist_ok=True)
X0, Y0, NX, NY, T = 887000, 6240000, 10, 11, 1024      # Lambert-93, 1024 m tiles
WMS = 'https://data.geopf.fr/wms-r/wms'
def get(url, params, tries=6, **k):
    for i in range(tries):
        try:
            r = requests.get(url, params=params, timeout=180, **k)
            if r.status_code == 200 and 'xml' not in r.headers.get('content-type', ''): return r
            err = r.text[:200]
        except Exception as e: err = str(e)[:200]
        time.sleep(2 + 3 * i)
    raise RuntimeError(err)
def wms(layer, box, w, h, fmt, out, style=''):
    if os.path.exists(out): return
    r = get(WMS, dict(SERVICE='WMS', VERSION='1.3.0', REQUEST='GetMap', LAYERS=layer, STYLES=style, CRS='EPSG:2154',
        BBOX=','.join(map(str, box)), WIDTH=w, HEIGHT=h, FORMAT=fmt))
    if 'bil' in fmt: assert len(r.content) == w * h * 4, len(r.content)
    open(out + '.part', 'wb').write(r.content); os.rename(out + '.part', out)
BIL = 'image/x-bil;bits=32'
L = 'IGNF_LIDAR-HD_%s_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
jobs = []
for j in range(NY):
    for i in range(NX):
        b = (X0 + i*T, Y0 + j*T, X0 + (i+1)*T, Y0 + (j+1)*T); n = f'{i}_{j}'
        jobs += [(L % 'MNS', b, 2048, 2048, BIL, f'{RAW}/mns_{n}.bil'), (L % 'MNT', b, 1024, 1024, BIL, f'{RAW}/mnt_{n}.bil'),
                 ('HR.ORTHOIMAGERY.ORTHOPHOTOS', b, 2048, 2048, 'image/jpeg', f'{RAW}/ortho_{n}.jpg')]
cx, cy = X0 + NX*T/2, Y0 + NY*T/2; H = 32768
jobs.append(('ELEVATION.ELEVATIONGRIDCOVERAGE', (cx-H, cy-H, cx+H, cy+H), 1024, 1024, BIL, f'{RAW}/far.bil'))
for a in range(4):
    for b in range(4):
        s = H/2; jobs.append(('ORTHOIMAGERY.ORTHOPHOTOS.BDORTHO' if False else 'HR.ORTHOIMAGERY.ORTHOPHOTOS', (cx-H+a*s, cy-H+b*s, cx-H+(a+1)*s, cy-H+(b+1)*s), 1024, 1024, 'image/jpeg', f'{RAW}/farortho_{a}_{b}.jpg'))
def run(j):
    try: wms(*j)
    except Exception as e: print('FAIL', j[-1], e, flush=True)
def wfs(layer):
    out = f'{RAW}/{layer}.json'
    if os.path.exists(out): return
    feats, start = [], 0
    while True:
        r = get('https://data.geopf.fr/wfs/ows', dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='BDTOPO_V3:'+layer,
            OUTPUTFORMAT='application/json', SRSNAME='EPSG:2154', COUNT=5000, STARTINDEX=start, SORTBY='cleabs',
            BBOX=f'{X0},{Y0},{X0+NX*T},{Y0+NY*T},EPSG:2154')).json()
        feats += r['features']; start += 5000
        if len(r['features']) < 5000: break
    json.dump(feats, open(out, 'w')); print(layer, len(feats), flush=True)
def osm(name, body):
    out = f'{RAW}/osm_{name}.json'
    if os.path.exists(out): return
    inv = Transformer.from_crs(2154, 4326, always_xy=True)
    w, s = inv.transform(X0, Y0); e, n = inv.transform(X0+NX*T, Y0+NY*T); bb = f'{s-.002},{w-.002},{n+.002},{e+.002}'
    for host in ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'] * 4:
        try:
            r = requests.post(host, data={'data': f'[out:json][timeout:170][bbox:{bb}];({body});out geom;'}, timeout=200, headers={'User-Agent': 'city-model-builder/1.0'})
            if r.status_code == 200: open(out, 'wb').write(r.content); print('osm', name, len(r.json()['elements']), flush=True); return
            print('osm', name, host, r.status_code, flush=True)
        except Exception as ex: print('osm', name, str(ex)[:120], flush=True)
        time.sleep(15)
def vectors():
    for l in ['troncon_de_route', 'troncon_de_voie_ferree', 'zone_de_vegetation', 'surface_hydrographique', 'limite_terre_mer', 'construction_surfacique',
              'construction_lineaire', 'construction_ponctuelle', 'terrain_de_sport', 'cimetiere', 'zone_d_habitation', 'zone_d_activite_ou_d_interet', 'batiment']:
        try: wfs(l)
        except Exception as e: print('FAIL', l, e, flush=True)
def osms():
    osm('trees', 'node[natural=tree];way[natural=tree_row];')
    osm('pois', 'node[shop][name];node[amenity~"restaurant|cafe|bar|pharmacy|bank|theatre|cinema|fast_food|pub|ice_cream|post_office"][name];node[tourism][name];way[tourism][name];node[place][name];')
    osm('marine', 'way[man_made~"pier|breakwater|groyne|quay"];way[leisure=marina];way[natural~"coastline|beach|bare_rock|cliff"];')
    osm('green', 'way[leisure~"park|garden|pitch|playground|swimming_pool"];relation[leisure=park];way[landuse~"grass|forest|cemetery"];way[natural~"wood|scrub|water|sand"];way["area:highway"];way[highway=pedestrian][area=yes];way[place=square];')
    osm('street', 'way[railway~"tram|rail"];node[highway~"bus_stop|crossing|traffic_signals"];node[amenity~"bench|fountain"];node[historic];way[historic];way["building:levels"][name];relation[boundary=administrative][admin_level~"9|10|11"];')
with ThreadPoolExecutor(8) as ex:
    fs = [ex.submit(vectors), ex.submit(osms)] + [ex.submit(run, j) for j in jobs]
    for f in fs: f.result()
print('done', flush=True)
