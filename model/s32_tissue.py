"""Reduced order, quasi-static facial membrane approximation on the actual trimmed mask.
The 25 drive responses solve a regularized graph equilibrium with compliant lacing.
This is a shape-transfer model. It has no fitted modulus, calibrated friction or force output.
"""
from s32_layout import *
from s32_skull import LACE,CHIN_LACE
from face import *
from scipy.sparse import coo_matrix,diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from shapely import Polygon
import json,csv,time
from pathlib import Path
# name, action, locus family, local spread radius, patch width x height, portion of tissue correction
MUSCLES={
0:('Jaw depression','Opens the mandible against two return elastics. The lateral hinge substitutes for the jaw depressors.',0,0,0,0),
1:('Levator labii superioris','Raises the upper lip to expose the tooth lining.',8,5,4,.54),
2:('Orbicularis oris · upper','Gathers the upper corner inward. Lip roll depends on the compliance of the mouth strip.',7,6,4,.34),
3:('Zygomaticus major','Pulls a corner diagonally toward the cheekbone.',10,6,5,.62),
4:('Zygomaticus minor · cheek','Raises the cheek and supports the lower eyelid during a smile.',13,10,7,.68),
5:('Orbicularis oculi · lid','Closes the upper lid through a rotating cap. The return represents the eyelid elevator.',0,0,0,0),
6:('Frontalis · medial','Raises the inner brow and lifts the forehead above it.',10,8,4,.57),
7:('Frontalis · lateral','Raises the arch of the outer brow.',10,8,5,.58),
8:('Depressor labii inferioris','Pulls the lower lip independently of the mandible through the pivot fairlead.',8,7,4,.60),
16:('Horizontal rectus pair','Turns the globe around its vertical pin. A medial return opposes the outer line.',0,0,0,0),
17:('Vertical rectus pair','Tilts the eye cage. Both stem lengths change during diagonal gaze.',0,0,0,0),
18:('Depressor anguli oris','Lowers a mouth corner toward the mandible.',9,4.8,3.8,.55),
19:('Risorius','Pulls the lip laterally for a wide vowel.',8,4.5,3.6,.43),
20:('Orbicularis oris · lower','Gathers the lower lip toward its medial guide.',7,5.2,4,.29),
21:('Orbicularis oris · seal','Lifts the lower lip toward the upper lip for M, B and P through a jaw-mounted guide. Operate near closure.',7,5,4,.40),
22:('Corrugator supercilii','Draws the inner brow down and inward.',8,7,4,.67),
23:('Orbicularis oculi · lower','Raises the lower eyelid toward a soft redirect at the outer canthus.',8,8,3.5,.53)}
def fam(i):return 8 if i==8 else family(i)
def tendon(i):
    label,action,L,w,h,m=MUSCLES[fam(i)]
    pos,g=route(i)[:2];x,y,z=pos;u=(g-pos)/np.linalg.norm(g-pos)
    if not L:return dict(index=i,label=label,action=action,spread=0,blend=0)
    # Resolve the cord vector in surface coordinates. Soft backing partially resists
    # travel along the local normal. This parameter needs a pull-and-release measurement.
    nx=(face(x+.1,z)-face(x-.1,z))/.2
    nz=(face(x,z+.1)-face(x,z-.1))/.2
    n=np.array([nx,-1,nz]);n/=np.linalg.norm(n)
    guide=(u-.70*np.dot(n,u)*n)*travel(i)
    return dict(index=i,label=label,action=action,spread=L,blend=m,pad_wh_mm=[w,h],patch=pos.round(3).tolist(),
      pull_vec_mm=guide.round(4).tolist(),cord_dir=u.round(4).tolist())
def build(h=1.58):
    t0=time.monotonic()
    poly=Polygon(OUTLINE.exterior,[p.exterior for p in OPENINGS])
    pts,tri=surface(poly,h,.65)
    x,z=pts.T; n=len(x)
    v=np.c_[x,(face(x,z)+skinback(x,z))/2,z]
    # approximate wall-normal thickness, allowing for template draw direction
    gx=(face(x+.25,z)-face(x-.25,z))/.5
    gz=(face(x,z+.25)-face(x,z-.25))/.5
    wall=np.clip((skinback(x,z)-face(x,z))/np.sqrt(1+gx*gx+gz*gz),.8,3)
    edge=np.unique(np.sort(np.vstack([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]),axis=1),axis=0)
    a,b=edge.T
    dl=np.linalg.norm(v[a]-v[b],axis=1)
    # Equal-and-opposite elastic links. The support coefficient has units chosen to give a spread length in mm.
    weight=.5*(wall[a]+wall[b])*np.clip((h/dl)**1.45,.08,2.4)
    W=coo_matrix((np.tile(weight,2),(np.r_[a,b],np.r_[b,a])),shape=(n,n)).tocsr()
    L=diags(np.asarray(W.sum(axis=1)).ravel())-W
    # Lacing points and retained nasal bridge oppose accidental global translation.
    pins=sum(.66*G(x,z,x0,z0,3.,3.) for x0,z0 in LACE+CHIN_LACE)+.16*G(x,z,0,95,8,18)
    pins+=.38*smooth((3.-depth(x,z))/3.)
    driver=[tendon(i) for i in range(32)]
    ids=[i for i,rec in enumerate(driver) if rec['spread']]
    fields=np.zeros((n,len(ids)));solve_res=0
    for radius in sorted(set(driver[i]['spread'] for i in ids)):
        cols=[j for j,i in enumerate(ids) if driver[i]['spread']==radius]
        rhs=[]
        for j in cols:
            info=driver[ids[j]];X,Y,Z=info['patch'];w,d=info['pad_wh_mm']
            vec=G(x,z,X,Z,w*.45,d*.46)
            vec[np.abs(z-Z)>d*1.4]=0;vec[np.abs(x-X)>w*1.4]=0
            if 49<Z<69 and abs(X)<24:
                vec*=(z>lip_line(x))==(Z>lip_line(X))
            rhs.append(vec)
        A=(L+diags(pins+5.2*(h/radius)**2)).tocsc()
        op=splu(A)
        pulls=op.solve(np.asfortranarray(np.stack(rhs,1)))
        # Regularize the edges of the bonded mesh pad with a second membrane pass.
        raw=op.solve(pulls)
        solve_res=max(solve_res,float(np.max(np.abs(A@raw-pulls))))
        for k,j in enumerate(cols):
            info=driver[ids[j]]
            q=raw[:,k]
            X,Y,Z=info['patch']
            p=np.argmin((x-X)**2+(z-Z)**2)
            q=np.clip(q/q[p],0,1.)
            fields[:,j]=q
            info['column']=j
            info['patch_grid_error_mm']=round(float(np.linalg.norm(pts[p]-[X,Z])),3)
            info['peak']=round(float(q.max()),4)
    # Packed regular XZ lookup on a 0.5 mm grid; each value is a normalized nodal weight.
    X,Z=np.meshgrid(np.arange(-66.,66.1,.5),np.arange(16.,194.1,.5))
    near=cKDTree(pts).query(np.c_[X.ravel(),Z.ravel()],k=4)
    id=near[1];alpha=1/(.01+near[0]**2)**1.4
    alpha/=alpha.sum(1)[:,None]
    lut=sum(fields[id[:,j]]*alpha[:,j,None] for j in range(4))
    payload=np.round(np.clip(lut,0,1)*255).astype('uint8')
    meta=dict(model='Regularized equilibrium on a triangulated inner/outer midsurface, plus local pose corrective fields in the viewer.',
       limits='Relative displacements only. No measured material modulus, contact force, friction, glue failure or strength prediction.',
       nodes=n,triangles=len(tri),links=len(edge),linear_residual=solve_res,grid=[X.shape[1],X.shape[0],len(ids)],start=[-66.,16.],spacing=.5,
       source='model/s32_tissue.py',drivers=driver)
    asset=ROOT/'assets'
    (asset/'tissue.bin').write_bytes(payload.tobytes())
    (asset/'tissue.json').write_text(json.dumps(meta,indent=1),encoding='utf8')
    with (ROOT/'model/muscle-map.csv').open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.writer(f);w.writerow(['board','GPIO','movement','muscle_analogue','nominal_max_mm','patch_wh_mm','pull_vector_mm','explanation'])
        for i,a in enumerate(driver):
            w.writerow(['AB'[i//16],i%16,name(i),a['label'],travel(i),a.get('pad_wh_mm',''),a.get('pull_vec_mm',''),a['action']])
    assert solve_res<1e-8 and np.isfinite(fields).all() and np.all(fields.max(axis=0)>.98)
    print('nodes',n,'elements',len(edge),'drivers',len(ids),'residual',solve_res,'bytes',payload.size,'seconds',time.monotonic()-t0)
