"""Anatomical understructure, CSG on sampled signed fields. Dimensions in mm.
OpenFacial robot. Synthetic profile dimensions in millimetres.
"""
from pathlib import Path
import os, functools, math
import numpy as np, trimesh
from scipy.ndimage import gaussian_filter,distance_transform_edt
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
from primitives import *
from face import ROOT,make,mesh,skinback,depth,smooth,mix,OUTLINE,rim
from s32_layout import *
cache=ROOT/'.model-cache'
cache.mkdir(parents=True,exist_ok=True)

def union(a,b,r=0):
    if r<=0:return np.minimum(a,b)
    return np.minimum(a,b)-np.maximum(0,r-np.abs(a-b))**2/(4*r)
def meet(a,b,r=0):
    return -union(-a,-b,r)
def curve(a,*points):
    knots,values=np.array(points).T
    return PchipInterpolator(knots,values)(np.clip(a,knots[0],knots[-1])).astype(np.float32)
def egg(X,Y,Z,c,r):
    a=(X-c[0])/r[0];b=(Y-c[1])/r[1];d=(Z-c[2])/r[2]
    return (np.sqrt(a*a+d*d+b*b)-1)*min(r)
def inset_capsule(X,Y,Z,a,b,r):
    u=np.array(b)-a;v=u/np.linalg.norm(u)
    i=X-a[0];j=Y-a[1];k=Z-a[2]
    h=np.clip((i*v[0]+k*v[2]+j*v[1]).astype(np.float32),0,np.linalg.norm(u))
    return np.sqrt((i-h*v[0])**2+(j-h*v[1])**2+(k-h*v[2])**2)-r
def sweep(X,Y,Z,*points,width=7,smoothness=0):
    prev=None
    for a,b in zip(points,points[1:]):
        thing=inset_capsule(X,Y,Z,a,b,width)
        prev=thing if prev is None else union(prev,thing,smoothness)
    return prev
def field(which,h=.65,regenerate=False):
    f=cache/(which+'_'+str(h)+'.npz')
    if not regenerate and f.exists() and f.stat().st_mtime>max(Path(s).stat().st_mtime for s in [__file__,ROOT/'design/face.py']):
        with np.load(f) as d:return make(d['v'],d['f'])
    lim={'cranial':(79,-94,112,61,239),'jaw':(53,-73,0,12,99)}[which]
    a,b,c,d,e=lim
    # Reflecting about zero before polygonisation preserves left/right symmetry.
    x=np.arange(0,a,h,dtype='f'); y=np.arange(b,c,h,dtype='f'); z=np.arange(d,e,h,dtype='f')
    X=x[:,None,None]; Y=y[None,:,None]; Z=z[None,None,:]
    fit=skinback(X,Z).astype('f')
    dep=depth(X,Z).astype('f')
    if which=='cranial':
        # A pyriform braincase with a high parietal arch and a low occipital pole.
        # Both cranial pieces are machined at Y=0 only after shaping one complete vault.
        def dome(t):
            height=154.5-6*smooth(Y/75)
            r=78.5+21.5*smooth((Y+4)/68)-t-12.7*smooth((Z-164)/39.)*smooth((-Y+10)/50.)
            cap=(np.sqrt((X/(74.-t))**2+((Z-height)/(80.5-t))**2+(Y/r)**2)-1)*(74.-t)
            low=egg(X,Y,Z,(0,35,108),(56.-t,54.-t,40.-t))
            cap=union(cap,low,7)
            # clear throat and temples, keeping a thickened supra-orbital roll
            base=curve(Y,(-86,151),(-59,144),(-42,134),(-28,119),(-14,107),(-2,96),(11,82),(30,66),(65,67))
            cap=meet(cap,base-Z,6.)
            return cap
        exterior=dome(0); inside=dome(3.6)
        # Rise at the temporal edge is blended into the brow and forehead.
        # Continue the actual trim surface outward, fading into the dome. The flat mold land
        # beyond the trim witness must not cut a groove in the cranium.
        outside,nearest=distance_transform_edt(dep[:,0,:]<.1,return_indices=True)
        extrap=fit[:,0,:][tuple(nearest)]
        margin=gaussian_filter(extrap-29*smooth(outside*h/18.),2.05/h)[:,None,:]
        boundary=np.where(dep>0,np.maximum(fit-.35,margin),margin)
        # Above the silicone hairline, continue as a fair convex dome.
        boundary-=27.*smooth((Z-190.)/13.)
        def keepoff(front):
            return boundary+front-Y
        # Shift inner wall with the skin when cutting the clearance at the temples.
        exterior=meet(exterior,keepoff(4.1),3.5)
        inside=meet(inside,keepoff(8.0),3.5)
        skull=meet(exterior,-inside,.65)
        # Frontal shield follows the relief of the face, feathering into the cranium.
        fw=curve(Z,(59,22),(64,26),(71,47),(81,50),(94,55.5),(107,57),(123,57.8),(141,59),(152,61),(170,58),(178,50),(186,24),(190,0))
        floor=curve(X,(0,63.7),(18,63.5),(31,66.5),(42,65.2),(47,68.5),(54,90),(61,109))
        roll=np.exp(-((Z-142)/6.)**2)*np.exp(-((X-31)/24.)**4)
        malar=np.exp(-((Z-99)/10.)**2-((X-43)/13.)**2)
        nose=np.exp(-((Z-92)/16.)**2-(X/11.)**2)
        forehead=smooth((Z-148)/22)
        relief=fit+7.25-1.85*roll-1.75*malar+6.4*nose+2.35*np.exp(-((Z-127)/10)**2-((X-31.5)/17)**2)
        relief=np.maximum(relief,-79.5-0.1*(Z-102))
        # Avoid a floating upper edge at the forehead by blending down to the braincase.
        cr_front=-(78.5-12.7*smooth((Z-164)/39.))*np.sqrt(np.maximum(.001,1-(X/74.)**2-((Z-154.5)/80.5)**2))
        relief=mix(relief,np.maximum(cr_front,boundary+4.2),smooth((Z-148)/27.))
        # Keep the frontal section inside the temple margin and form a rounded eyebrow ridge.
        contour=meet(meet(X-fw,floor-Z,2.8),-dep+.5,2.2)
        contour=meet(contour,Z-188.,4.)
        # 4-7 mm wall with a thicker superciliary ridge. Thicken locally to meet the dome.
        eyex=(X-31.5)/18.9
        eyez=(Z-123.65-1.25*eyex)/16.6
        orbital=(np.power(np.abs(eyex)**2.5+np.abs(eyez)**2.5,.4)-1)*16.6
        flange=1.+4.3*np.exp(-((orbital-1.)/4.6)**2)
        behind=relief+4.4+flange+2.3*roll+2.3*malar
        behind=behind-1.3*forehead
        bone=meet(meet(contour,relief-Y,1.55),Y-behind,1.3)
        # Posterior process of the zygoma and roots over the temporal fossa.
        arch=sweep(X,Y,Z,(45,-46,97),(52,-36,98),(56,-25,98),(60,-13,100),(61,-5,111),width=6.0,smoothness=2.6)
        arch=union(arch,sweep(X,Y,Z,(49,-46,98),(52,-39,109),(53,-37,131),(51,-44,145),width=5.15,smoothness=1.9),3.)
        bone=union(bone,arch,3.3)
        # Inner orbital wall & lacrimal pillar.
        pillar=sweep(X,Y,Z,(10,-57,101),(9,-60,116),(9,-60,139),(13,-55,147),width=5.2,smoothness=2.6)
        bone=union(bone,pillar,2.8)
        # Wall return into the upper vault at both sides.
        bone=union(bone,sweep(X,Y,Z,(53,-37,134),(54,-30,141),(62,-18,147),width=6.),3.)
        skull=union(skull,bone,2.5)
        skull=meet(skull,keepoff(3.85),1.2)
        # Orbital and piriform apertures. Deep orbit is then post-machined for the insert.
        socket=meet(orbital,Y+22,2.)
        skull=meet(skull,-socket,2.)
        nasal_w=curve(Z,(80,1),(82,7),(85,10.6),(90,10.95),(97,8.8),(105,6.4),(111,4.4),(114.5,.1))
        nasal=meet(meet(X-nasal_w,80.8+1.9*np.exp(-(X/2.8)**2)-Z,1),Z-114.2,2.)
        nasal=meet(nasal,Y+45,1.)
        skull=meet(skull,-nasal,1.25)
        skull=meet(skull,-73.7-Y+0.05*(Z-86)-30*smooth((Z-100)/22),2.3)
        # Small paired malar relief ports for ventilation and lacing.
        for xc,zc,rx,rz in [(28,87.8,6.2,7.6),(19.4,101.5,3.,3.35)]:
            port=(np.sqrt(((X-xc-.34*(Z-zc))/rx)**2+((Z-zc)/rz)**2)-1)*rx
            skull=meet(skull,-meet(port,Y+43,1),.9)
        # Posterior cervical service window in the lower braincase.
        bore=(np.sqrt((X/19.5)**2+((Y-35.)/25.5)**2)-1)*19.
        skull=meet(skull,-meet(bore,Z-95.,1),1.)
        val=skull
        del exterior,inside,skull,bone,pillar,arch,socket,nasal,port
    else:
        # Lower dentary body loft with a defined mental eminence and angular rami.
        lo=curve(X,(0,22.6),(10,23.4),(16,25.1),(25,30.),(31,33),(38,37.5),(43,41.6),(47,44))
        top=curve(X,(0,52.4),(13,52.9),(24,52.),(35,54.1),(41,56.),(43,57.5),(47,58.))
        ybase=curve(X,(0,-60.5),(10,-58.7),(18,-55.),(26,-49.8),(32,-44.),(36,-39.7),(41,-31.),(45,-24.),(48,-20.))
        ybase=ybase+4.2*np.exp(-((Z-21.)/6.)**2)+1.8*np.exp(-((Z-42.)/5.6)**2)
        yf=meet(ybase,fit+5.-18*smooth((-dep)/6),1.)
        body=meet(meet(Y*-1+yf,Y-ybase-9.6-2.5*smooth((X-32.)/8),2.5),X-47.,3.)
        body=meet(body,meet(lo-Z,Z-top,4.),2.9)
        # Shallow hollow each side of the chin, with a ring of material around the guide lands.
        body=meet(body,-egg(X,Y,Z,(22,-53,42),(4.75,11,4.2)),1.5)
        ram=sweep(X,Y,Z,(40,-23,48),(43,-20,56),(44,-18,66),(44,-17,78),(44,-14,87),width=6.65,smoothness=3.)
        ram=union(ram,sweep(X,Y,Z,(42,-20,58),(43,-15,52),(43,-15,47),(40,-23,45),width=6.5,smoothness=3.),4.)
        ram=meet(ram,meet(X-48.2,39.95-X,1),1.8)
        val=union(body,ram,3.6)
        # Keep a free lateral bearing face and pass the submental flange behind the mask.
        val=meet(val,fit+3.45-25*smooth((-dep)/5)-Y,1.25)
    val=gaussian_filter(np.clip(val,-4.,4.).astype('f'),sigma=.46/h)
    val=np.concatenate([val[:0:-1],val])
    assert min(val[0].min(),val[-1].min(),val[:,0].min(),val[:,-1].min(),val[:,:,0].min(),val[:,:,-1].min())>0, 'out of field'
    v,faces,_,_=marching_cubes(val,level=0,spacing=[h]*3,allow_degenerate=False,method='lewiner')
    v+=np.array([-x[-1],y[0],z[0]])
    del val
    temp=trimesh.Trimesh(v,faces,process=True);temp.fix_normals()
    # A smoothing pass can create minute, isolated projections. Report all components.
    pieces=sorted(temp.split(only_watertight=False),key=lambda t:-t.volume)
    print('field',which,h,len(faces),'cc',[round(c.volume,2) for c in pieces[:10]],flush=True)
    if not all(c.volume<150.0 for c in pieces[1:]):print('SECONDARY',[(np.round(c.bounds,1).tolist(),round(c.volume)) for c in pieces[1:6]])
    t=pieces[0]; assert t.is_volume
    # Avoid high-valence needle triangles at the seam while preserving the sculpt.
    m=make(t.vertices,t.faces).simplify(.053 if h<.8 else .1)
    data=m.to_mesh();np.savez(f,v=data.vert_properties[:,:3],f=data.tri_verts)
    return m
