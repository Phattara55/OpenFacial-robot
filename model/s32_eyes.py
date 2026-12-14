"""Concentric ocular mechanism. Each assembled cartridge loads from behind the face."""
from primitives import *
from s32_layout import *
from face import make,mesh
from functools import lru_cache
def globe_local():
    # 27 mm eye. Vertical through-bore takes a 2 mm polished pin.
    orb=M.sphere(13.5,80)
    # Flat iris seat at y=-12.05. Painting or a thin decal leaves lid clearance.
    orb=orb-box(-16,16,-19,-12.05,-16,16)
    orb=orb+roundbox(-2.35,2.35,12.1,24.3,-2.35,2.35,1.5,'y')
    return sub(orb,cyl(0,0,0,2.20,35),cyl(0,17.8,0,1.55,9,'x'),cyl(0,22,0,1.55,9,'z'))
def cage_local():
    # Upper/lower shaft lands carry the yaw pin; left and right pads carry pitch.
    bits=[];cuts=[]
    for s in [-1,1]:
        bits.extend([mirror(box(16.45,19.05,1.0,7.0,-17.2,17.2),s),
           mirror(cyl(17.75,0,0,6.1,2.6,'x'),s),
           box(-18.1,18.1,2.5,7.,s*15.8-1.4,s*15.8+1.4),
           box(-3.2,3.2,-1.90,7.,s*15.8-1.4,s*15.8+1.4)])
        cuts.append(cyl(s*17.75,0,0,2.23,5,'x'))
    cuts.append(cyl(0,0,0,2.03,39))
    return sub(add(*bits),*cuts)
def eyelid_band():
    # spherical shutter, 1.1 mm radial thickness; straight opening is never used.
    la=np.radians(np.linspace(-87,87,85));ph=np.radians(np.linspace(22.,68.4,27))
    L,P=np.meshgrid(la,ph);ix=np.arange(L.size).reshape(L.shape)
    pts=np.stack([np.sin(L),-np.cos(L)*np.cos(P),np.cos(L)*np.sin(P)],-1).reshape(-1,3)
    v=np.vstack([15.38*pts,14.26*pts])
    a=ix[:-1,:-1].ravel();b=a+1;c=a+len(la);d=c+1;n=len(pts)
    top=np.vstack([np.c_[a,b,d],np.c_[a,d,c]])
    edge=np.r_[ix[0,:-1],ix[:-1,-1],ix[-1,::-1][:-1],ix[::-1,0][:-1]]
    l=edge;r=np.roll(edge,-1)
    return make(v,np.vstack([top,top[:,::-1]+n,np.c_[r,l,l+n],np.c_[r,l+n,r+n]]))
def lid_local():
    cap=eyelid_band()
    ears=[cyl(s*15.12,0,0,5.6,1.86,'x') for s in (-1,1)]
    lever=bar((15.12,0,0),LEVER,4.1,'x',1.86)
    return sub(add(cap,*ears,lever),cyl(0,0,0,2.25,40,'x'),cyl(*LEVER,1.55,4.5,'x'))
# x, y, z of each securing screw in local coordinates
MOUNTS=[(x,18,z) for x in (-9.,9.) for z in (-22.5,22.5)]
def holder_local():
    parts=[];cut=[]
    for s in (-1,1):
        parts.extend([mirror(roundbox(19.55,22.5,-3.2,22.5,-3.5,3.5,3.,'x'),s),
            mirror(box(19.55,22.5,12.,22.5,-18.7,18.7),s),
            mirror(box(14.5,22.5,18.5,24.,-3.25,3.25),s),
            box(-22.4,22.4,18.2,22.4,s*16.65-2.05,s*16.65+2.05),
            box(-3.1,3.1,18.2,28.5,s*16.65-2.55,s*16.65+2.55),
            # lid pull and return. Pin holes face the back of the cartridge.
            box(12.65,21.5,13.,18.,s*10-2.55,s*10+2.55)])
        cut.extend([cyl(21*s,0,0,2.04,6,'x'),cyl(17*s,21,0,2.3,10,'y'),
                    cyl(0,23.5,s*16.,2.3,14,'y'),cyl(15.12,15.5,s*10.,2.3,10,'y')])
    # Radiused fairlead mouths to avoid crushing the cord between two perpendicular bores.
    for s in (-1,1):
        cut.append(radial([10*s,17.8,0],[17*s,18.5,0],2.15,24))
        cut.append(radial([0,22.,0],[0,18.2,16.*s],2.22,24))
        # A shallow conical mouth allows lateral excursions at compound yaw and pitch.
        cut.append(M.cylinder(3.9,3.83,1.15,quality=40).rotate((-90,0,0)).translate((0,17.45,16.*s)))
    for x,y,z in MOUNTS:
        parts.append(bar((x,20.2,z),(x,20.2,np.sign(z)*17),7.6,'y',4.4))
        cut.append(cyl(x,20,z,2.75,8,'y'))
    return sub(add(*parts),*cut)
@lru_cache(None)
def pieces():
    return dict(globe=globe_local(),pitch=cage_local(),lid=lid_local(),orbit=holder_local(),
             yawpin=cyl(0,0,0,2,34.),trunnion=add(*[cyl(18.38*s,0,0,2,8.,'x') for s in (-1,1)]))
def assemble_eye(s=1,yaw=0,elev=0,blink=0):
    p=pieces();suffix='_L' if s>0 else '_R';out={}
    for k,b in p.items():
        o=mirror(b,s)
        if k=='globe':o=o.rotate((0,0,yaw))
        if k in ('globe','pitch','yawpin'):o=o.rotate((-elev,0,0))
        if k=='lid':o=o.rotate((44*blink,0,0))
        out[k+suffix]=o.translate(cent(s))
    return out
def iris_insert():
    # A small edge flat keeps the printed rim from thinning to zero.
    return M.sphere(13.39,96)^cyl(0,-13.04,0,10.95,1.92,'y',80)
def aperture_parts(s):
    c=cent(s)
    # Thin painted dome on the flat seat. Keep all finishing inside the
    # 13.50 mm globe radius. Only the iris insert is a physical volume.
    iris=iris_insert()
    pupil=(M.sphere(13.425,96)-M.sphere(13.396,96))^cyl(0,-13.,0,5.65,1.8,'y',72)
    glint=(M.sphere(13.47,96)-M.sphere(13.44,96))^cyl(-1.95,-13.,1.7,1.5,1.75,'y',36)
    return {n+('_L' if s==1 else '_R'):m.translate(c) for n,m in [
        ('iris',iris),('pupil',pupil),('glint',glint)]}
def pose_issues(yaw,elev,blink,log=False):
    """Return positive-volume part overlaps for a single eye, in cubic mm."""
    from itertools import combinations
    objs=assemble_eye(1,yaw,elev,blink)
    probs=[]
    for k1,k2 in combinations(objs,2):
        q=objs[k1]^objs[k2]
        v=q.volume()
        if v>1e-4:
            bb=(np.array(q.bounding_box()).reshape(2,3)-cent(1)).round(2)
            probs.append((k1,k2,round(v,4),bb.tolist()))
    if log:print('Pose',yaw,elev,blink,probs)
    return probs
