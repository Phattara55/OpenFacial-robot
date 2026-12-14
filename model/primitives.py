"""Small, dependency-light CSG helpers in world millimetres."""
import numpy as np
import manifold3d as mf
from math import pi, sin,cos
M=mf.Manifold
def box(x1,x2,y1,y2,z1,z2):
    a,b,c=(x2-x1,y2-y1,z2-z1)
    assert min(a,b,c)>0
    return M.cube((a,b,c)).translate((x1,y1,z1))
def cyl(x,y,z,d,h,axis='z',n=40):
    a=M.cylinder(h,d*.5,quality=n,center=True)
    if axis=='x':a=a.rotate((0,90,0))
    if axis=='y':a=a.rotate((-90,0,0))
    return a.translate((x,y,z))
def add(*solids):
    return M.batch_boolean(list(solids),mf.OpType.Add)
def sub(s,*holes):
    return M.batch_boolean([s,*holes],mf.OpType.Subtract) if len(holes) else s
def bar(a,b,d,axis='z',h=4,n=32):
    return M.batch_hull([cyl(*p,d,h,axis,n) for p in (a,b)])
def roundbox(x1,x2,y1,y2,z1,z2,r=3,axis='z'):
    pts=[]
    for i in (0,1):
        x=[x1+r,x2-r][i]
        for j in (0,1):
            y=[y1+r,y2-r][j]
            z=[z1+r,z2-r][j]
            if axis=='z': pts.append(cyl(x,y,(z1+z2)/2,2*r,z2-z1,axis))
            elif axis=='y':pts.append(cyl(x,(y1+y2)/2,z,2*r,y2-y1,axis))
            else:pts.append(cyl((x1+x2)/2,[y1+r,y2-r][i],z,2*r,x2-x1,axis))
    return M.batch_hull(pts)
def radial(a,b,d,n=18):
    a,b=np.array(a),np.array(b)
    v=b-a
    u=v/np.linalg.norm(v)
    x=np.cross([1,0,0] if abs(u[0])<.9 else [0,1,0],u);x/=np.linalg.norm(x)
    y=np.cross(u,x)
    return M.cylinder(np.linalg.norm(v),d/2,quality=n).transform(np.array([x,y,u,a]).T)
def mirror(s,side):
    return s if side==1 else s.mirror((1,0,0))
def pivot(s,center,angle):
    return s.translate(-np.array(center)).rotate((angle,0,0)).translate(center)
