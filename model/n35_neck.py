"""OpenFacial S32 + three-axis bench neck. Local origin at the universal-joint centre.
The yoke centre is 33 mm posterior to the head's world origin.
All geometry in mm. All angles passed into the public functions are in degrees.
"""
from primitives import *
from s32_layout import ROOT
from math import radians,degrees,hypot,atan2
from functools import lru_cache
from pathlib import Path
import json
ORG=np.array([0.,33.,0.])
LIMIT=np.array([30.,14.,13.]) # yaw, nod, tilt. Hard geometry is slightly farther.
Z0=-126.
FLOOR=Z0-120
CERVIX=[(s*20.,t*22.) for s in (-1,1) for t in (-1,1)]
TABLE_BOLTS=[(s*x,y) for s in (-1,1) for x,y in [(31.,-20.),(31.,22.),(81.,-22.),(81.,20.)]]
U_BOLT=[(s*42.,t*42.) for s in (-1,1) for t in (-1,1)]
RING_BOLTS=[(62.*cos(radians(a)),62.*sin(radians(a))) for a in (0,36,144,180,225,270,315)]
INSIDE=[(41.*cos(radians(a)),41.*sin(radians(a))) for a in (45,135,225,315)]
# FEETECH drawing: case 62.8 x 32.5 x 55.9, ears 76, holes 67 x 21.
# Shaft-to-near-side 15.95 mm and mounted horn height are fit assumptions.
# Check N00 on an actual sample before making two tall cheeks.
ACT_X=70.; ACT_Y=-9.;ACT_Z=-53.
HINGE_ARM=25.; LINK_LENGTH=87.
def rot(axis,degrees_value):
    t=radians(degrees_value);a=cos(t);b=sin(t)
    if axis=='x':return np.array([[1,0,0],[0,a,-b],[0,b,a]])
    if axis=='y':return np.array([[a,0,b],[0,1,0],[-b,0,a]])
    return np.array([[a,-b,0],[b,a,0],[0,0,1]])
def transform(m,mat):
    return m.transform(np.c_[mat,np.zeros(3)])
def yaw(m,angle):return m.rotate((0,0,angle))
def tilt(m,p,r=0):return m.rotate((0,r,0)).rotate((p,0,0))
def tie(s):return np.array([45.*s,-36.,34.])
def bell(s):return np.array([s*ACT_X,-36.,ACT_Z])
def rod(s,p,r):
    """Solve for the unique near-horizontal inward horn that keeps a fixed rod length."""
    top=rot('x',p)@rot('y',r)@tie(s)
    axis=bell(s)
    def pt(a):return axis+HINGE_ARM*np.array([-s*cos(a),0.,sin(a)])
    lo=radians(-59.5);hi=-lo
    f=lambda a:np.linalg.norm(top-pt(a))-LINK_LENGTH
    if f(lo)<0 or f(hi)>0:raise ValueError(('unreachable',s,p,r,f(lo),f(hi)))
    for _ in range(29):
        a=(lo+hi)/2
        if f(a)>0:lo=a
        else:hi=a
    return degrees(a),top,pt(a)
def rings(r1,r2,z1,z2,n=116):
    assert r2>r1>0
    return cyl(0,0,(z1+z2)*.5,2*r2,z2-z1,n=n)-cyl(0,0,(z1+z2)*.5,2*r1,z2-z1+2.,n=n)
def arc(center,axis,total,d,h):
    path=[rot(axis,t)@np.array(center) for t in np.linspace(-total,total,int(2*total)+1)]
    return add(*[bar(a,b,d,axis,h,24) for a,b in zip(path,path[1:])])
def servo_window(z):
    # Body enters from the upper face of this plate.
    return [box(-16.68,16.68,-16.33,47.24,z-10.,z+5.)]+[cyl(x,y,z-2.,3.55,14.) for x in (-10.5,10.5) for y in (-18.05,48.95)]
def motor():
    # Local shaft at X=Y=0, output along +Z, seat at Z=0.
    base=box(-16.25,16.25,-15.95,46.85,-42.8,13.1)
    ears=box(-16.25,16.25,-22.55,53.45,0,5.1)
    boss=cyl(0,0,13.6,17.,2.)
    spline=cyl(0,0,16.,8.9,4.2)
    return sub(add(base,ears,boss,spline),*[cyl(x,y,3,4.75,12.) for x in (-10.5,10.5) for y in (-18.05,48.95)])
def metal_arm():
    # Purchased Pololu #3431 envelope, 69 x 15.5 x 5, with 5 mm pitch holes.
    ends=[cyl(s*30,0,0,9.,5.) for s in (-1,1)]
    arm=M.batch_hull(ends+[cyl(0,0,0,15.5,5.)])
    return sub(add(arm,cyl(0,0,-.2,13.6,7.6)),cyl(0,0,0,9.3,10.),
        *[cyl(s*x,0,0,2.5,10.) for s in (-1,1) for x in (10.,15.,20.,25.,30.)])
def mount_sample():
    p=roundbox(-23,23,-28.,59.,-6.,0.,5.)
    return sub(p,*servo_window(0))
def seat():
    # Neck-to-skull coupler, anterior anchors, posterior cable exit, and two roll ears.
    bits=[roundbox(-31.5,31.5,-32.,32.,29.,59.,8.),
        roundbox(-50.,50.,-30.,-20.,28.,40.,5.,'y')]
    cuts=[roundbox(-15.,15.,-22.,23.,39.,65.,8.),
          roundbox(-13.2,13.2,5.,39.,39.,63.,6.,'y')]
    for x,y in CERVIX:
        cuts.extend([cyl(x,y,42.,5.6,53.),cyl(x,y,31.4,11.,7.2)])
    for s in (-1,1):
        # Anchor centre to lower ball centre is 87 mm in the neutral pose.
        cuts.append(cyl(45.*s,-25.,34.,3.3,18.,'y'))
        y=25.*s
        bits.append(roundbox(-12.,12.,y-5.,y+5.,-24.,34.,8.,'y'))
        cuts.extend([cyl(0,y,0,8.55,16.,'y'),cyl(0,s*27.75,0,16.2,6.1,'y')])
        cuts.append(arc([0,y,-17.],'y',16.2,4.48,15.))
    return sub(add(*bits),*cuts)
def crossblock():
    # Compact universal joint. Smooth sleeve stops in arcuate slots.
    b=roundbox(-24.,24.,-18.,18.,-23.,12.,6.)
    k=[]
    # Staggered pilots terminate before perpendicular fasteners can meet.
    for s in (-1,1):
        k.extend([cyl(18.5*s,0,0,4.23,14.5,'x'),cyl(0,12.9*s,0,4.23,14.2,'y'),
                  cyl(18.5*s,0,-17.,3.33,14.5,'x'),cyl(0,13.3*s,-17.,3.33,13.5,'y')])
    return sub(b,*k)
def bracket(s):
    # Tower mounts both the pitch bearing and a tilt/nod drive. Mount servo from anterior.
    upright=roundbox(26.,36.,-14.,14.,Z0+9.,12.,8.,'x')
    flange=roundbox(26.,93.,-9.,-3.,Z0+9.,-22.,6.,'y')
    foot=roundbox(24.,92.,-29.,27.,Z0+9.,Z0+17.,4.)
    brace=bar((31.,-4.,-36.),(31.,20.,Z0+14.),10.,'x',8.)
    back=bar((89.95,-5.,-37.),(89.95,16.,Z0+14.),9.,'x',5.4)
    # Coordinate map from servo window (local +Z points anterior, +Y down).
    mat=np.array([[-1.,0.,0.],[0.,0.,-1.],[0.,-1.,0.]])
    cuts=[transform(m,mat).translate((ACT_X,ACT_Y,ACT_Z)) for m in servo_window(0)]
    cuts.extend([cyl(31.,0,0,8.55,16,'x'),cyl(33.75,0,0,16.2,6.1,'x'),
                 arc((31.,0.,-17.),'x',17.2,4.5,15.)])
    # M4 from the underside through the deck into tapped feet.
    cuts.extend(cyl(x,y,Z0+14.,3.35,14.) for x,y in TABLE_BOLTS if x>0)
    return mirror(sub(add(upright,flange,foot,brace,back),*cuts),s)
def table():
    bits=[roundbox(-95.,95.,-69.,70.,0,9.,15.),
          rings(36.6,48.,-7.94,.45),rings(36.6,44.86,-21.,-7.6)]
    # Captured drive fork transmits yaw with a small axial gap. Shim faces to match the purchased horn.
    for s in (-1,1):
        for t in (-1,1):
            x=s*25.8;y=t*9.7
            bits.append(roundbox(x-4.3,x+4.3,y-3.7,y+3.7,-34.,.4,1.9))
    cuts=[cyl(0,0,0,17.,21.)]
    for x,y in TABLE_BOLTS:
        cuts.extend([cyl(x,y,4.5,4.5,14.),cyl(x,y,1.6,8.65,4.8)])
    for x,y in INSIDE:cuts.append(cyl(x,y,-16.,2.55,13.))
    cuts.append(cyl(0.,62.,4.,3.36,16.))
    # Rear cable lacing slots outside the bearing.
    for s in (-1,1):
        cuts.append(bar((s*65.,53.,4.),(s*80.,53.,4.),6.,'z',15.))
    return sub(add(*bits),*cuts).translate((0,0,Z0))
def inner_nut():
    k=[]
    for x,y in INSIDE:k.append(cyl(x,y,-23.,3.6,14.))
    return sub(rings(36.8,48.,-25.2,-21.),*k).translate((0,0,Z0))
def bearing_top():
    b=rings(54.8,68.,-8.,-4.)
    cuts=[cyl(x,y,-6.,3.45,8.) for x,y in RING_BOLTS]
    cuts.append(arc([0,62.,-6.],'z',33.5,4.9,9.))
    return sub(b,*cuts).translate((0,0,Z0))
def bellhouse():
    bits=[rings(54.8,68.,-50.3,-21.05),rings(57.69,68.,-21.2,-8.),
          cyl(0,0,-53.,136.,6.,n=112)]
    k=servo_window(-50.)+[box(-16.85,16.85,48.,54.2,-50.,-20.)]
    for x,y in U_BOLT:
        bits.append(roundbox(x-11,x+11,y-11,y+11,-111.,-52.,6.))
        k.append(cyl(x,y,-104.,4.25,17.))
    for x,y in RING_BOLTS:k.append(cyl(x,y,-13.,2.55,15.))
    for x,y in INSIDE:k.append(cyl(x,y,-53.,10.5,15.))
    # Underbase access and cable relief.
    for s in (-1,1):
        k.append(bar((s*34.,-13.,-53.),(s*34.,13.,-53.),13.,'z',12.))
    return sub(add(*bits),*k).translate((0,0,Z0))
def foot():
    b=roundbox(-103.,103.,-100.,100.,-120.,-111.,13.)
    k=[roundbox(-21.,21.,-25.,47.,-124.,-100.,10.)]
    for x,y in U_BOLT:
        k.extend([cyl(x,y,-115,5.6,15.),cyl(x,y,-118.75,11.,4.9)])
    for s in (-1,1):
        for t in (-1,1):
            k.append(bar((s*85,t*59,-115),(s*85,t*82,-115),8.,'z',15.))
    return sub(b,*k).translate((0,0,Z0))
def bearing():
    return rings(45.,57.5,-21.,-8.).translate((0,0,Z0))
def joints():
    # Bearing seats use 4.95 mm measured plain shoulder sections in the nominal 5 mm bores.
    # This clearance also keeps faceted shaft and bore meshes from touching when indexed.
    fixed={};cradle={};top={}
    for s,suf in [(-1,'R'),(1,'L')]:
        fixed['bearingX_'+suf]=cyl(33.25*s,0,0,16.,5.,'x')-cyl(33.25*s,0,0,5.,9.,'x')
        top['bearingY_'+suf]=cyl(0,27.25*s,0,16.,5.,'y')-cyl(0,27.25*s,0,5.,9.,'y')
        cradle['pivotX_'+suf]=add(cyl(25.75*s,0,0,4.95,20.,'x'),cyl(27.35*s,0,0,8.,6.7,'x'),cyl(37.55*s,0,0,8.5,3.6,'x'))
        cradle['pivotY_'+suf]=add(cyl(0,19.75*s,0,4.95,20.,'y'),cyl(0,21.35*s,0,8.,6.7,'y'),cyl(0,31.55*s,0,8.5,3.6,'y'))
        cradle['stopX_'+suf]=cyl(26.65*s,0,-17.,4.,20.,'x')+cyl(38.15*s,0,-17.,7.2,3.,'x')
        cradle['stopY_'+suf]=cyl(0,20.65*s,-17.,4.,20.,'y')+cyl(0,32.15*s,-17.,7.2,3.,'y')
    return fixed,cradle,top
def linkage(a,b):
    a,b=np.asarray(a),np.asarray(b)
    u=(b-a)/np.linalg.norm(b-a)
    return add(radial(a,b,3.2),*[M.sphere(4.4,24).translate(x) for x in (a,b)],
             radial(a,a+u*13,6.4),radial(b,b-u*13,6.4))
@lru_cache(None)
def components():
    base=dict(n_base=foot(),n_shell=bellhouse(),n_retainer=bearing_top(),bearingZ=bearing(),
              nx_yaw=motor().translate((0,0,Z0-50)))
    rotor=dict(n_table=table(),n_inner=inner_nut(),n_tower_R=bracket(-1),n_tower_L=bracket(1),
               nx_armZ=metal_arm().translate((0,0,Z0-30.)),stopZ=cyl(0,62.,Z0+.7,4.,16.))
    cradle=dict(n_cross=crossblock())
    top=dict(n_seat=seat())
    for s,tag in [(-1,'R'),(1,'L')]:
        mat=np.array([[-1.,0.,0.],[0.,0.,-1.],[0.,-1.,0.]])
        rotor['nx_'+tag]=transform(motor(),mat).translate((s*ACT_X,ACT_Y,ACT_Z))
    b0,b1,b2=joints();rotor.update(b0);cradle.update(b1);top.update(b2)
    # M5 x 40 from the bottom of the adapter into the cranial saddle.
    for i,(x,y) in enumerate(CERVIX):
        top['nx_bolt'+str(i)]=add(cyl(x,y,55.,5.,40.),cyl(x,y,33.25,9.5,3.5),cyl(x,y,69.2,9.2,6.4,n=6))
    return base,rotor,cradle,top
def moving(p,r,parts=True):
    q={}
    for s,tag in [(-1,'R'),(1,'L')]:
        theta,a,b=rod(s,p,r)
        q['nx_rod_'+tag]=linkage(a,b)
        q['nx_arm_'+tag]=metal_arm().rotate((90.,s*theta,0.)).translate((s*70.,-29.,-53.))
        if parts:
            n=a+(rot('x',p)@rot('y',r))@np.array([0.,1.,0.])*12.
            q['nx_ballHi_'+tag]=radial(a,n,2.95)
            q['nx_ballLo_'+tag]=radial(b,b+[0,11.,0],2.25)
    return q
def pose(y=0,p=0,r=0):
    b,t,k,upper=components()
    group={**b,**{key:yaw(v,y) for key,v in t.items()},**{key:yaw(tilt(v,p),y) for key,v in k.items()},
           **{key:yaw(tilt(v,p,r),y) for key,v in upper.items()},**{key:yaw(v,y) for key,v in moving(p,r).items()}}
    return {key:v.translate(ORG) for key,v in group.items()}
def print_items():
    b,t,c,u=components()
    return [('N00_motor_gauge',mount_sample(),'z'),('N01_skull_coupler',u['n_seat'],'-z'),
       ('N02_universal_block',c['n_cross'],'z'),('N03_tower_R',t['n_tower_R'],'z'),('N04_tower_L',t['n_tower_L'],'z'),
       ('N05_turntable',t['n_table'],'-z'),('N06_inner_keeper',t['n_inner'],'z'),('N07_outer_keeper',b['n_retainer'],'z'),
       ('N08_yaw_housing',b['n_shell'],'-z'),('N09_bench_base',b['n_base'],'z')]
