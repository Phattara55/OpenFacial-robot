"""Skull S32. Coordinates are in mm; X to robot left, -Y anterior, Z superior."""
import math,json
import numpy as np
from face import ROOT,skinback
from math import radians,degrees,sin,cos,asin
IPD=63.
EYE_Z=123.6
EYE_Y=-51.8
PIVOT=np.array([0.,-14.,87.])
PLATE=[(s*20,y) for s in (-1,1) for y in (11,55)]
PINS=[1,2,4,5,6,7,9,10,11,12,14,15,16,17,19,20]
BANK_NAMES=['AR','AL','BR','BL']
def side(i):return 1 if i%16>=8 else -1
def cent(s):return np.array([s*IPD/2,EYE_Y,EYE_Z])
def eye_local(s,p):return cent(s)+np.array(p)*[s,1,1]
def rotatejaw(a,pt):
    x,y,z=np.array(pt)-PIVOT
    return PIVOT+np.array([x,y*cos(a)-z*sin(a),y*sin(a)+z*cos(a)])
def eye_xyz(s,p,yaw=0,elev=0):
    """Yaw right-handed around Z, elevation positive upwards. Angles in radians."""
    a=-elev; x0,y0,z=p
    x=x0*cos(yaw)-y0*sin(yaw);y=x0*sin(yaw)+y0*cos(yaw)
    return cent(s)+np.array([x,y*cos(a)-z*sin(a),y*sin(a)+z*cos(a)])
def lid_point(s,p,u):
    x,y,z=p;a=radians(44)*u
    return eye_local(s,[x,y*cos(a)-z*sin(a),y*sin(a)+z*cos(a)])
# eye attachment lever, fixed guide and elastic return anchor
LEVER=(15.12,9.,-3.55)
LID_GUIDE=(15.12,13.,10.)
LID_TIE=(13.4,9.,-3.55)
YAW_TIE=(2.75,17.8,0.)
PITCH_TIE=(0.,22.,-2.75)
EYE_LIMIT=(28.,12.)
def blink_mm(u):
    a=lid_point(1,LID_TIE,0);b=lid_point(1,LID_TIE,u);g=eye_local(1,LID_GUIDE)
    return float(np.linalg.norm(g-a)-np.linalg.norm(g-b))
# Static guide positions sit on the drive side of the hinge.
JAW_EYE=np.array([-44.,-11.,61.])
JAW_GUIDE=np.array([-44.,0.,62.])
def jaw_mm(rad):
    b=rotatejaw(rad,JAW_EYE)
    return float(np.linalg.norm(JAW_GUIDE-JAW_EYE)-np.linalg.norm(JAW_GUIDE-b))
# Positions in the XZ projection. A support eyelet lies a specified
# distance behind the inner surface of the unstrained mask.
SKIN={
 # family, patch XZ, stand-off, guide XZ, protrusion from support face
 1:(6,64.3,2.45,6,72.6,.6),2:(21,64.,.85,11.6,64.3,.8),
 3:(27.8,66.25,1.6,40.4,77.,-.9),4:(36,88,.9,46.5,99.,-1.1),
 6:(18,145.75,.7,15,160,.85),7:(42,142,.8,43,156,1.3),
 18:(26.45,56.25,1.1,35,49.,-.6),19:(32.5,60.8,1.2,37.7,67.25,.3),
 20:(20.5,54.55,.9,13.4,53.,1.05),21:(7.2,51.9,1.,7.2,55.7,.85),
 22:(16.,139.55,.7,8.5,133.,1.2),23:(35.,115.2,.8,56.8,133.8,-3.35)
}
def family(i):return i%8+(16 if i>=16 else 0)
def skinguide(i):
    _,_,_,x,z,q=SKIN[family(i)]
    return np.array([side(i)*x,float(skinback(x,z))+5.3-q,z])
def skinpoint(i):
    x,z,q,*_=SKIN[family(i)]
    return np.array([side(i)*x,float(skinback(x,z))+q,z])
LABELS=['Jaw open','Upper lift','Purse upper','Smile','Cheek lift','Blink','Brow inner','Brow arch',
        'Lower lip','Upper lift','Purse upper','Smile','Cheek lift','Blink','Brow inner','Brow arch',
        'Gaze yaw','Gaze pitch','Frown lip','Stretch lip','Purse lower','Lip seal','Brow knit','Squint']*1
LABELS+=LABELS[16:]
def name(i):return LABELS[i]+('' if i in (0,8) else (' L' if side(i)>0 else ' R'))
def eye_channel(i):return i in (16,17,24,25)
def travel(i):
    return [round(jaw_mm(radians(13.5)),3),2.6,6.3,5.5,3.2,round(blink_mm(1),3),4.5,3.5,2.9,
            2.6,6.3,5.5,3.2,round(blink_mm(1),3),4.5,3.5,*([18.9,15.6,3.35,3.5,4.0,1.55,3.2,2.8]*2)][i]
def release(i):
    # Extra length provided at the servo. Gaze has symmetric travel already.
    return [0.,1.6,6.,4.8,.5,0.,1.4,.5,3.7,1.6,6.,4.8,.5,0.,1.4,.5,
            *([0.,0.,13.1,3.1,7.,3.6,2.6,.5]*2)][i]
def radius(i):return 12. if eye_channel(i) or family(i) in (2,5,18) else 10.
def angle(i):return degrees(asin(.5*(travel(i)+release(i))/radius(i)))
def anchor(i):
    s=side(i);k=family(i)
    if i==0:return JAW_EYE
    if i==8:return np.array([0,float(skinback(0,53.6))+.7,53.6])
    if k==5:return eye_local(s,LID_TIE)
    if k==16:return eye_local(s,YAW_TIE)
    if k==17:return eye_local(s,PITCH_TIE)
    return skinpoint(i)
def route(i):
    s=side(i);k=family(i);p=anchor(i)
    if i==0:return np.array([p,JAW_GUIDE,[-44,7.,62]])
    if i==8:return np.array([p,[0,-60,45],[0,-53,45],[0,-14,87],[0,-7,87]])
    if k==5:return np.array([p,eye_local(s,LID_GUIDE),eye_local(s,[15.12,18,10])])
    if k==16:return np.array([p,eye_local(s,[17,18.5,0]),eye_local(s,[17,24,0])])
    if k==17:return np.array([p,eye_local(s,[0,18.2,-16]),eye_local(s,[0,28.5,-16])])
    g=skinguide(i)
    if k==23:
        # Reinforced soft fairlead at the outer canthus prevents the line crossing the globe.
        return np.array([p,[s*50.,-60.8,126.4],g,g+[0,8,0]])
    return np.array([p,g,g+[0,8,0]])
def servo(i):
    return np.array([45.5*side(i),42.7,25+20.5*(i%8)])
def guide(i):
    x,y,z=servo(i)
    return np.array([x,14.,z+radius(i)*cos(radians(angle(i)))])
def horn(i,f):
    x,y,z=servo(i);a=radians(angle(i)*(2*f-1));r=radius(i)
    return np.array([x,y+r*sin(a),z+r*cos(a)])
def home(i):
    if eye_channel(i):return .5
    if not release(i):return 0.
    exit=guide(i)+[0.,3.,0.]
    length=np.linalg.norm(horn(i,0.)-exit)+release(i)
    lo,hi=0.,1.
    for _ in range(35):
        f=(lo+hi)/2
        if np.linalg.norm(horn(i,f)-exit)<length:lo=f
        else:hi=f
    return round((lo+hi)*.5,7)
def rack_offset(i):return np.array([(-64. if i<16 else 64.),0.,0.])
def info(i):
    return dict(id=i,name=name(i),pin=PINS[i%16],board='AB'[i//16],gpio=i%16,side='RL'[i%16>=8],
       row=i%8+1,radius=radius(i),travel=travel(i),angle=round(angle(i),5),centered=eye_channel(i),release=release(i),home=home(i),
       axis=servo(i).round(3).tolist(),rack=rack_offset(i).tolist(),path=route(i).round(3).tolist(),
       guide=guide(i).round(3).tolist(),neutral=horn(i,home(i)).round(3).tolist(),slack=horn(i,0.).round(3).tolist(),full=horn(i,1).round(3).tolist())
