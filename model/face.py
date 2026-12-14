"""Analytic robot face. X points left on the robot, -Y forward and Z up. All units mm.
The gasket profile, nose, forehead, eyelids and lips are generated from curves.
This mesh is for visualization only.
"""
from pathlib import Path
import json
import numpy as np
from scipy.interpolate import RectBivariateSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from scipy.spatial import Delaunay, cKDTree
from shapely import Polygon, contains_xy
import manifold3d as mf
import trimesh
ROOT=Path(__file__).resolve().parents[1]
G=lambda x,z,cx,cz,sx,sz: np.exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)
def smooth(a):
    t=np.clip(a,0.,1.)
    return t*t*(3.-2.*t)
def mix(a,b,t):return a*(1-t)+b*t
def lip_line(x):
    a=np.abs(x)/27
    return 58.5+2.45*a**1.7+.38*np.exp(-(x/4.5)**2)
def eye_line(x):return 123.5+.105*(np.abs(x)-31.5)
def brow_line(x):return 142+2.7*np.cos((np.abs(x)-29)/12)-.06*(np.abs(x)-28)
# Hand drawn control points for one half of a manufactured front cover.
contour=np.array([(0,17),(12,18.8),(23,25),(35,36),(46,49),(53,62),(61,84),
  (65,102),(65.5,123),(64,146),(61,160),(55,176),(40,188),(20,193),(0,195)],dtype=float)
# Interpolate by perimeter length to retain a round chin and forehead.
d=np.r_[0,np.linalg.norm(np.diff(contour,axis=0),axis=1).cumsum()]
rim=PchipInterpolator(d,contour)(np.linspace(0,d[-1],500))
OUTLINE=Polygon(np.vstack([rim,rim[-2:0:-1]*[-1,1]]))
def aperture(which):
    u=np.linspace(0,2*np.pi,145)[:-1]
    if which==0:
        x=23.65*np.cos(u)
        return Polygon(np.c_[x,lip_line(x)+.48*np.sin(u)])
    x=which*31.5+13.5*np.cos(u)
    h=np.where(np.sin(u)>0,5.05,4.25)
    return Polygon(np.c_[x,eye_line(x)+np.sin(u)*h*(.9+.10*np.abs(np.sin(u)))])
OPENINGS=[aperture(i) for i in (0,-1,1)]
def grid():
    # Elliptical sections of the front shell, flattened at the eyes.
    xx,zz=np.arange(0,91.),np.arange(2.,207.)
    x,z=np.meshgrid(xx,zz)
    width=np.maximum(6,np.interp(z,rim[:,1],rim[:,0]))
    zk=[16,22,31,44,55,72,87,107,123,143,158,170,183,195,207]
    middle=PchipInterpolator(zk,[-55,-61,-66,-66,-68,-71,-73,-72,-72,-78,-81,-80,-75,-66,-59])(z)
    fall=PchipInterpolator(zk,[3,14,22,33,37,42,44,43,39,36,34,30,20,3,0])(z)
    r=np.clip(x/width,0,1)
    y=middle+fall*(.42*r**2+.58*r**4)
    y-=7.7*G(x,z,0,108,9,22)+17.9*G(x,z,0,89,11,11)+4.2*G(x,z,12,84,6,6)
    y-=3*G(x,z,34,99,17,13)
    y+=1.6*G(x,z,31,122,16,10)
    # Soft lip rolls with an upper Cupid's bow, and an inset at each corner.
    line=lip_line(x); t=z-line; f=smooth((31-x)/12)
    field=-70.15+.013*x**2-.12*(z-58)
    lip=field - f*(5.2*np.exp(-((t-3.6-1.55*np.exp(-((x-6)/4.7)**2))/3.7)**2)
                   +5.6*np.exp(-((t+3.9)/4.7)**2)-1.65*np.exp(-(t/1.1)**2))
    lip+=1.2*G(x,z,27,61,3.7,3.8)-.95*G(x,z,4,71,2.2,4.5)
    y=mix(y,lip,smooth((35-x)/11)*smooth((19-np.abs(t))/9))
    y-=1.55*G(x,z,37,92,14,13)+1.85*G(x,z,0,32,17,8.5)
    y+=1.25*G(x,z,25+.48*(64-z),66,3,10)
    # Nose detail. Limit local slopes so the two rigid halves can separate axially.
    y+=2.55*G(x,z,10,94,9,13)+1.6*G(x,z,0,109,6,22)
    y-=.92*G(x,z,0,86,7.2,5.6)+2.65*G(x,z,12,83.2,4.5,4.8)
    y+=5.25*G(x,z,8.35,80,3.2,1.95)+.9*G(x,z,16.8,83,1.6,4)
    # Preserve clearance for the rotating orbital inserts at the lateral canthi.
    socket=np.exp(-((x-31.5)/17.8)**4-((z-124)/13.3)**4)
    y=mix(y,-69.4+.04*(x-31.5),socket*.89)
    y=np.minimum(y,-65.3+np.maximum(0,x-51)*3+np.maximum(0,109-z)*2+np.maximum(0,z-151)*1.4)
    y=gaussian_filter(y,1.48)
    y-=5.85*G(x,z,55.1,124,4.5,14.5)
    # Blend the orbital land into the malar pad over the full cheek.
    soften=gaussian_filter(y,(4.2,2.6))
    y=mix(y,soften,.66*G(x,z,49,107,13.5,9.2))
    y-=2.55*G(x,z,46,101,9.8,8.8)
    y-=1.0*G(x,z,32,122,15,7)+1.35*G(x,z,29,145,20,5)
    et=eye_line(x)+5.2*np.sqrt(np.maximum(0,1-((x-31.5)/14.)**2))
    y+=.75*np.exp(-((z-et-2.2)/1.3)**2)*smooth((15-np.abs(x-31.5))/4)
    y+=.58*G(x,z,33,116,11,2.2)
    y=np.maximum(-101.5,np.minimum(y,-23.0))
    y=np.c_[y[:,1:][:,::-1],y]; xx=np.arange(-90,91)
    x,z=np.meshgrid(xx,zz)
    inside=contains_xy(OUTLINE,x,z)
    # Border: extend the nearest face value then ease to a common flat flange.
    dist,idx=distance_transform_edt(~inside,return_indices=True)
    outer=mix(y[tuple(idx)],-14.,smooth(dist/10))
    outer=gaussian_filter(outer,.68)
    dst=distance_transform_edt(inside)-dist
    # Clearance in draw direction scaled from slope, with a thin free lip.
    gz,gx=np.gradient(y); scale=np.sqrt(1+gx*gx+gz*gz)
    t=1.95-.58*G(x,z,0,59,24,14)-.46*G(np.abs(x),z,31.5,123,17,10)+.55*smooth((6-dst)/4)
    gap=gaussian_filter(t*np.minimum(scale,2.85),.7)
    gap=mix(gap,.32,smooth((-dst+1)/5))
    gap*=1-smooth((np.abs(x)-74)/4)
    # Hard stop lands on each flank. Extra clearance elsewhere avoids binding.
    core=outer+gap
    return [RectBivariateSpline(zz,xx,q) for q in (outer,core,dst,gap)]
OUT,IN,DIST,GAP=grid()
def val(fn,x,z):
    a,b=np.broadcast_arrays(np.array(x,dtype=float),np.array(z,dtype=float))
    return fn.ev(b,a)
def face(x,z): return val(OUT,x,z)
def skinback(x,z):return val(IN,x,z)
def depth(x,z):return val(DIST,x,z)
def sample_rings(poly,step):
    rings=[]
    for ring in [poly.exterior,*poly.interiors]:
        L=ring.length; n=max(8,int(np.ceil(L/step)))
        s=np.linspace(0,L,n,endpoint=False)
        rings.append(np.array([[pt.x,pt.y] for pt in (ring.interpolate(t) for t in s)]))
    return rings
def surface(poly,step=1.,edge=None):
    rings=sample_rings(poly,edge or step*.72); points=np.vstack(rings)
    u,v,U,V=poly.bounds
    x,z=np.meshgrid(np.arange(u,U,step),np.arange(v,V,step*np.sqrt(.75)))
    x[1::2,:]+=step*.5
    ok=contains_xy(poly,x,z); inside=np.c_[x[ok],z[ok]]
    inside=inside[cKDTree(points).query(inside)[0]>step*.65]
    points=np.vstack([points,inside])
    tri=Delaunay(points).simplices
    mid=points[tri].mean(axis=1); tri=tri[contains_xy(poly,*mid.T)]
    return points,tri
def solid(pts,tri,front,back):
    # Triangles are CCW in (x,z), hence point forward at the viewer (-Y).
    n=len(pts)
    a=np.broadcast_to(front,n); b=np.broadcast_to(back,n)
    if np.min(b-a)<.04:raise ValueError('crossing surfaces')
    v=np.vstack([np.c_[pts[:,0],h,pts[:,1]] for h in (a,b)])
    e=np.vstack([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]])
    _,ids,counts=np.unique(np.sort(e,axis=1),axis=0,return_index=True,return_counts=True)
    l,r=e[ids[counts==1]].T
    f=np.vstack([tri,tri[:,::-1]+n,np.c_[r,l,l+n],np.c_[r,l+n,r+n]])
    return make(v,f)
def make(v,f):
    raw=mf.Mesh(vert_properties=np.array(v,dtype=np.float32,order='C'),tri_verts=np.array(f,dtype=np.uint32,order='C'))
    s=mf.Manifold(raw)
    if s.status()!=mf.Error.NoError:raise ValueError(str(s.status()))
    return s
def mesh(m):
    d=m.to_mesh()
    return trimesh.Trimesh(np.array(d.vert_properties)[:,:3],np.array(d.tri_verts),process=False)
def mask(step=.7,cut=True):
    poly=Polygon(OUTLINE.exterior,[p.exterior for p in OPENINGS]) if cut else OUTLINE
    pts,tri=surface(poly,step,.32 if cut else .55)
    return solid(pts,tri,face(*pts.T),skinback(*pts.T))
