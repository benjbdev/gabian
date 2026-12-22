import json,numpy as np,cv2,os
CT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(d):
    k=os.path.basename(d); j=json.load(open(f'{d}/{k}.gltf')); bufs=[open(os.path.join(d,b['uri']),'rb').read() for b in j['buffers']]
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); n=NC[a['type']]; t=np.dtype(CT[a['componentType']]); st=v.get('byteStride',0) or n*t.itemsize
        raw=np.frombuffer(bufs[v['buffer']],'u1',count=st*(a['count']-1)+n*t.itemsize,offset=o); return np.lib.stride_tricks.as_strided(raw,(a['count'],n*t.itemsize),(st,1)).copy().view(t).reshape(a['count'],n)
    out=[]
    def node(i,M):
        n=j['nodes'][i]; L=np.eye(4)
        if 'matrix' in n: L=np.array(n['matrix']).reshape(4,4).T
        else:
            x,y,z,w=n.get('rotation',[0,0,0,1]); R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]); L[:3,:3]=R*np.array(n.get('scale',[1,1,1])); L[:3,3]=n.get('translation',[0,0,0])
        M=M@L
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                A=p['attributes']; P=acc(A['POSITION']); N=acc(A['NORMAL']); U=acc(A['TEXCOORD_0']); I=acc(p['indices']).ravel().astype(int); m=j['materials'][p['material']]; T=lambda t: os.path.join(d,j['images'][j['textures'][t['index']]['source']]['uri']) if t else None
                pb=m.get('pbrMetallicRoughness',{}); out.append(dict(name=n.get('name'),mat=m['name'],P=P@M[:3,:3].T+M[:3,3],N=N@np.linalg.inv(M[:3,:3]),U=U,I=I.reshape(-1,3),diff=T(pb.get('baseColorTexture')),nor=T(m.get('normalTexture')),arm=T(pb.get('metallicRoughnessTexture')),alpha=m.get('alphaMode')))
        for c in n.get('children',[]): node(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: node(r,np.eye(4))
    return out
if __name__=='__main__':
    import sys
    for d in sys.argv[1:]:
        for m in load(d): print(os.path.basename(d),m['name'],m['mat'],len(m['I']),m['alpha'],m['P'].min(0).round(2),m['P'].max(0).round(2),os.path.basename(m['diff'] or ''))
