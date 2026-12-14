"""Milled interfaces on the S32 anthropomorphic face frame, jaw and occipital shell."""
from s32_bone import field,cache
from s32_eyes import *
from face import mask,depth
from pathlib import Path
from functools import lru_cache
STEP=.68
SEAM=[(x*s,z) for s in (-1,1) for x,z in [(68.,118.),(70.6,185.)]]
LACE=[(x*s,z) for s in (-1,1) for x,z in [(25.,177.),(54.8,141.),(48.,84.)]]
CHIN_LACE=[(s*13.,31.8) for s in (-1,1)]
ARC=[rotatejaw(radians(-a),(0,-18.5,72.)) for a in np.linspace(0,13.5,10)]
JAWMAX=13.5
BOARD_Z=59.
LIP_GUIDE=np.array([0.,-14.,87.])
def chin(a=0):return rotatejaw(radians(a),[0,-57.5,51.])
def material(p):return [round(q.volume(),2) for q in p.decompose() if q.volume()>1e-3]
def orbmounts(s):
    for p in MOUNTS:
        yield eye_local(s,p)
def eye_room(s):
    # Approach from the back, leaving the front orbital rim intact.
    # Machine the cylindrical pocket for the moving eyelid and the cage pivots.
    c=cent(s)
    return add(box(-19.65,19.65,-4.1,55,-18.94,18.94),
               box(-4.25,4.25,-6.65,55,-18.95,18.95),
               box(-23.25,23.25,-3.95,55,-5.85,5.85),
               box(-23.25,23.25,11.1,55,-19.55,19.55),
               cyl(0,-4.,0,32.85,24,'y',80)).translate(c)
def guides(k):
    solids=[];cuts=[]
    for i in range(32):
        fam=family(i)
        if fam not in SKIN or ((fam in (18,20,21))!=(k=='jaw')):continue
        x,y,z=skinguide(i)
        r=5.45 if fam in (1,2,21) else 5.65
        # The eyelet is chamfered in the actual approach direction of each line.
        target=route(i)[-3]
        cuts.append(radial(target,[x,y,z],1.65,22))
        if fam in (2,20,21):
            # A recessed shoulder leaves the first 1.35 mm of liner exposed.
            # Round its mouth. The medial pulls sweep through a fan, not a single ray.
            cuts.append(cyl(x,y-2.64,z,6.42,8.0,'y'))
        if fam==23:
            # Merge the squint guide with the outside of the socket pillar.
            solids.append(bar((x,y+4.6,z),(x-2.6*side(i),y+4.6,z+5.),5.6,'y',6.6))
        if fam in (20,21):
            # Mandibular guide lands tied to the chin. Both pursing and lip seal
            # remain wholly below the lip opening, following the moving jaw.
            solids.append(bar((x,y+5.,z),(x,-56.4,48.5),5.5,'x',5.2))
        solids.append(cyl(x,y+4.,z,r,8.,'y'))
        # Each guide has a 2.35 mm full passing bore. Dress with a thin-walled 2 mm OD liner.
        cuts.extend([cyl(x,y+2,z,2.35,32,'y'),
                     cyl(x,y+18,z,3.35,20.1,'y'),
                     cyl(x,y-4,z,3.9,8.03,'y')])
    return solids,cuts
def lacing(locs,amount):
    return [cyl(x,-55,z,2.65,amount,'y') for x,z in locs]
def anterior(dome):
    body=dome^box(-90,90,-112,0,0,244)
    additions=[];cuts=[]
    for s in (-1,1):
        for x,y,z in orbmounts(s):
            start=max(float(skinback(abs(x),z))+8.4,-69.)
            additions.append(cyl(x,(start+y)/2,z,7.35,y-start,'y'))
            # M2.5 x 10 into hand-tapped holes, 5.6 mm engagement.
            cuts.append(cyl(x,y-3.65,z,2.13,9.5,'y'))
        # Jaw yoke. A central beam kept behind the lips leaves a line of sight to both eyes.
        bits=[roundbox(31.8,39.3,-25.6,-6.2,65.2,96.1,5,'x'),
              bar((35.55,-12,94.4),(53,-12,104.8),9.1,'y',10),
              bar((53,-12,104.8),(61.,-12,114),9.7,'y',10),
              bar((34.8,-13.,87),(35.5,-34.,87),6.9,'x',6.9)]
        additions.append(mirror(add(*bits),s))
        cuts.append(cyl(46.6*s,-14,87,16.8,14.0,'x'))
        # Hinge and stop pilots, dry-return anchor.
        cuts.extend([cyl(35.5*s,y,z,2.53,13,'x') for y,z in [(-14,87),(-18.5,72)]])
        cuts.append(cyl(35.*s,-34.,87,2.35,13,'x'))
    # Cable bridge includes a central lower-lip fairlead on the hinge axis.
    additions.extend([roundbox(-37.5,37.5,-14.,-7.,83.4,90.6,3.1,'y')])
    cuts.append(cyl(*LIP_GUIDE,2.35,22,'y'))
    for x,z in SEAM:
        additions.append(cyl(x,-4.65,z,10.5,9.3,'y'))
        cuts.append(cyl(x,-4.5,z,2.55,12,'y'))
    g,h=guides('face');additions+=g;cuts+=h
    cuts+=lacing(LACE,80)
    cuts.extend(eye_room(s) for s in (-1,1))
    body=sub(add(body,*additions),*cuts)
    return body
def mandible(h=STEP):
    jaw=field('jaw',h)
    pieces=[];cuts=[]
    for s in (-1,1):
        # Condyle with two parallel polished cheeks, bearing strip and a guided end-stop.
        pieces.extend([mirror(bar((44.15,-14,87),(44.15,-18.5,72),14.,'x',8.3),s),
                       mirror(bar((44.15,-18.5,72),(44.15,-19.,61),11.2,'x',8.3),s)])
        # Lateral running clearance against the fixed hinge.
        cuts.extend([mirror(box(26,40.,-29.,0.,64.,98.),s),
                     mirror(box(48.3,55.,-29.,0.,64.,98.),s),
                     cyl(44*s,-14,87,4.35,16,'x'),
                     cyl(36.*s,-34.,46.,2.3,24,'x')])
    # The slot is the inverse transform of a stationary post.
    for a,b in zip(ARC,ARC[1:]):cuts.append(bar(a,b,4.5,'x',109))
    # Principal drive tether passes from the mouth side into the rear stop.
    pieces.append(cyl(-44.,-16.5,61.,7.6,11.,'y'))
    cuts += [box(-52,-39.,-11.,-2.,55.2,65.2),cyl(-44.,-17.,61,2.4,33.,'y'),cyl(-44.,-28.,61,4.3,12.,'y')]
    # Independent lower lip and lower orbicularis patches move with this member.
    pieces.append(cyl(0.,-56.5,45,5.6,7.,'y'))
    cuts.extend([cyl(0.,-54,45,2.35,31,'y'),cyl(0.,-47.,45,3.65,12.02,'y')])
    cuts.append(radial([0,-53.3,44.7],[0,-42,56.85],3.2,32))
    g,c=guides('jaw');pieces+=g;cuts+=c+lacing(CHIN_LACE,50)
    body=add(jaw,*pieces)
    return sub(body,*cuts)
def posterior(dome):
    body=dome^box(-90,90,0,110,0,245)
    # The occipital saddle carries the bench load, leaving the face removable.
    pieces=[roundbox(-31.5,31.5,1.,65.,59.,66.,8),
            roundbox(-31.,31.,4.,63.,65.5,77.5,10)]
    cuts=[roundbox(-16.,16.,9.,57.,55.,98.,9)]
    for x,y in PLATE:
        cuts.append(cyl(x,y,71,5.6,32))
        cuts.append(cyl(x,y,88.,12.5,44))
    cuts.append(roundbox(-23.,23.,13.,53.,66.5,92,9.))
    # A separate shroud guide shoulder on the rear part drives the opening cable.
    pieces.extend([roundbox(-48.,-20,0,7.,59.,66.,3.1,'y'),box(-30,-23,2.,11.,60.,66.)])
    cuts.append(cyl(-44.,3.5,62.,2.35,15.,'y'))
    for x,z in SEAM:
        pieces.append(cyl(x,3.7,z,10.5,7.4,'y'))
        cuts.extend([cyl(x,4,z,3.45,12,'y'),cyl(x,52.4,z,7.5,90.,'y')])
    # Gentle, curved vent lines at the occiput. No battery or hot electronics in the head.
    for s in (-1,1):
        for j in range(3):
            cuts.append(bar((s*9,84,103.+j*8),(s*34,84,111.+j*8),3.55,'y',98))
    body=sub(add(body,*pieces),*cuts)
    return body
def stand():
    # M5 button screw recesses under the bench base; through bolts enter the neck.
    f=roundbox(-82,82,-55,101,-5.,4.,12)
    h=[cyl(x,y,0,5.6,16) for x,y in PLATE]
    h += [cyl(x,y,-3.45,11.5,4.3) for x,y in PLATE]
    for x in [-69,69]:
        for y in [-33,78]:h.append(bar((x,y-7,0),(x,y+7,0),7,h=16))
    h += [roundbox(-13,13,12,54,-7,8,8)]
    return sub(f,*h)
def neck():
    b=add(roundbox(-32,32,1,65,4.,11.,10),roundbox(-31.5,31.5,1.,65.,52.,59.,8.),
          roundbox(-29,29,2.4,63.6,10.,53.,13))
    h=[cyl(x,y,31,5.6,69) for x,y in PLATE]
    h.extend([roundbox(-16.,16.,9.,57.,0.,68.,9.),
             roundbox(-13.5,13.5,21.,70.,13.,49.,9.,'y')])
    return sub(b,*h)
def fasteners():
    p={}
    for s in (-1,1):
        for j,(y,z) in enumerate([(-14.,87.),(-18.5,72.)]):
            shaft=cyl(40.6*s,y,z,3.,16.,'x')+cyl(43.95*s,y,z,4.,9.3,'x')
            hd=cyl(49.75*s,y,z,5.8,2.3,'x')
            p['axle_'+str(s)+'_'+str(j)]=shaft+hd
        for t,(x,y,z) in enumerate(orbmounts(s)):
            p['fix_eye_'+str(s)+'_'+str(t)]=cyl(x,y-.6,z,2.50,10.,'y')+cyl(x,y+5.4,z,4.65,2.,'y')
    for i,(x,z) in enumerate(SEAM):
        p['fix_case_'+str(i)]=cyl(x,-.6,z,3.,16.,'y')+cyl(x,8.7,z,5.7,2.6,'y')
    for i,(x,y) in enumerate(PLATE):
        p['mount_'+str(i)]=cyl(x,y,36.2,5.,75.)+cyl(x,y,-2.8,9.5,3.)+cyl(x,y,69.2,9.2,6.4,n=6)
    return p
def body(h=STEP,soft=False,hardware=False):
    dome=field('cranial',h)
    objs=dict(temple=anterior(dome),occiput=posterior(dome),jaw=mandible(h),neck=neck(),stand=stand())
    for s in (-1,1):
        objs.update(assemble_eye(s));objs.update(aperture_parts(s))
    if soft:objs['skin']=mask(.82)
    if hardware:objs.update(fasteners())
    return objs
