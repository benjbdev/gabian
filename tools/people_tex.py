"""Writes the texture pages made by people.py as webp. people_tex.py <work> <out>"""
import sys, json, glob, os
from PIL import Image
W, O = sys.argv[1:3]; tot = 0
for f in sorted(glob.glob(W + '/*_[cn].png') + glob.glob(W + '/skin[0-9]*.png')):
    n = os.path.basename(f)[:-4]; a = Image.open(f); c = n.endswith('_c')
    a.save(f'{O}/{n}.webp', quality=80 if c else 84 if n.startswith('skin') else 78, method=6, alpha_quality=80, exact=c); tot += os.path.getsize(f'{O}/{n}.webp')
print('%.2f MB' % (tot/1e6))
