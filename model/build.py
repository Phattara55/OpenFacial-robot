"""Rebuild the public glTF previews. No personal data, capture files or browser needed."""
from s32_skull import *
from n35_neck import *
from face import *
from s32_tissue import build as tissue
import shapely
ASSETS=ROOT/'assets'
ASSETS.mkdir(exist_ok=True)
pal={'temple':'ece9df','occiput':'dddcd4','jaw':'f3d9b4','neck':'386471','stand':'203744',
     'pico':'216d59','headers':'3d4353','card':'387b65','plinth':'475767','bank':'388886',
     'axle':'b8834c','fix':'a2b7bd','spacers':'bbc6c4','guard':'80b9ca','fs':'34526f',
     'horn':'f5af52','mount':'96a5a9','trunnion':'a5bbc4','yawpin':'788e9b','globe':'fcf5ed',
     'iris':'523027','glint':'fffefb','pupil':'25171e','pitch':'2c6266','lid':'efb39a',
     'orbit':'4e6173','elastic':'7bcbc2','wire':'d68e47','void':'461d28','tooth':'ffefd9'}
def color(k):
    h=pal.get(k.split('_')[0],'c7c7c7')
    for pref,tint in [('n_tower','479990'),('n_cross','dc9866'),('n_seat','dfdac6'),('nx_arm','e7a362'),('nx_rod','f6b85c')]:
        if k.startswith(pref):h=tint
    return [int(h[i:i+2],16) for i in (0,2,4)]
def oral():
    # Soft black lining and a flexible tooth print on its upper lip, for fit visualisation.
    pp,tr=surface(shapely.box(-26.5,36.,26.5,64.5),.95,.5)
    dep=-61.7+.018*pp[:,0]**2
    lining=solid(pp,tr,dep,dep+.46)
    teeth=[]
    for s in (-1,1):
        for lo,hi,line in [(.11,6.0,55.85),(6.17,11.47,56.4),(11.65,15.9,57.1),(16.10,19.7,58.0)]:
            y=-62.85+.018*lo*lo
            teeth.append(mirror(roundbox(lo,hi,y,y+.44,line,63.4,1.23,'y'),s))
    return dict(void_mouth=lining,tooth_band=add(*teeth))

def swatch():
    pal.update(n='476775',nx='324459',bearingX='a3bbc2',bearingY='a3bbc2',bearingZ='879fa7',
       pivotX='b7c6c9',pivotY='b7c6c9',stopX='d99850',stopY='d99850',stopZ='db9058')

def setcols(t,rgb):
    c=np.array(rgb)
    if c.ndim==1:c=np.tile(c,(len(t.vertices),1))
    # Vertex colours in glTF are linear.
    rgb=np.clip(np.rint((np.clip(c/255.,0,1)**2.2)*255),0,255).astype('uint8')
    t.visual=trimesh.visual.ColorVisuals(mesh=t,vertex_colors=np.column_stack([rgb,np.full(len(rgb),255,dtype=np.uint8)]))
    return t


def shell_paint(v):
    x,y,z=v.T;a=np.abs(x)
    rgb=np.tile(np.array([231.,234.,241.]),(len(v),1))
    def pigment(c,s):
        rgb[:]+=np.clip(s,0,1)[:,None]*(np.array(c)-rgb)
    pigment([162,159,178],.38*G(a,z,31,123,20,11))
    pigment([173,173,191],.32*G(a,z,13,88,11,11))
    t=z-lip_line(x)
    half=np.where(t>0,4.1+1.6*G(a,t,6,4,4,5),5.4)
    half*=np.maximum(0,1-(a/24.25)**2)**.65
    pigment([161,80,101],smooth((half-np.abs(t)+.7)/1.6)*smooth((25-a)/2))
    pigment([77,43,69],smooth((1.7-np.abs(t))/1.5)*smooth((24-a)/3))
    pigment([51,50,73],.88*G(a,z,8.55,80,3.5,1.4))
    pigment([39,40,62],smooth((2.35-np.abs(z-brow_line(a)))/1.4)*smooth((a-12)/5)*smooth((53-a)/13))
    up=eye_line(x)+5.05*np.sqrt(np.maximum(0,1-((a-31.5)/13.5)**2))
    pigment([42,39,62],smooth((1.55-np.abs(z-up))/1.05)*smooth((16-np.abs(a-31.5))/3.0))
    # Milled temples, registration dots and chin seams.
    pigment([121,126,147],.42*G(a,z,54,88,1.15,10))
    for i in range(3):pigment([77,63,162],G(a,z,46+i*3.6,97+i*.9,1.01,1.01))
    return rgb

def export(models,name):
    scene=trimesh.Scene()
    for k,v in models.items():
        a=mesh(v)
        count=len(a.faces)
        target={'temple':23600,'occiput':8900,'jaw':7400,'skin':28000}.get(k,4100)
        if count>target:
            a=a.simplify_quadric_decimation(face_count=target,aggression=5)
        if k!='skin':a=trimesh.graph.smooth_shade(a,angle=np.radians(40),facet_minarea=None)
        setcols(a,shell_paint(np.asarray(a.vertices)) if k=='skin' else color(k))
        a.apply_scale(.001)
        scene.add_geometry(a,node_name=k,geom_name=k)
    scene.export(file_obj=ASSETS/name,file_type='glb',include_normals=True)
    print(name, len(models), sum(len(t.faces) for t in scene.geometry.values()),'faces',flush=True)

def build():
    swatch()
    pal.update(temple='e4e6ef',occiput='c7cbda',jaw='dedbda',orbit='535773',lid='e5e5ed',pitch='405a6a',iris='3f4b6e',
        n='454c68',neck='484a5e',nx='25283a')
    parts=body(.86,False)
    head={k:v for k,v in {**parts,**fasteners()}.items() if k not in ['neck','stand'] and not k.startswith('mount_')}
    export({**head,'skin':mask(.95),**oral()},'head.glb')
    b,t,c,u=components()
    export(pose(),'neck.glb')
    conf=dict(limits=LIMIT.tolist(),origin=ORG.tolist(),floor=FLOOR,base=list(b),rotor=list(t),pitch=list(c),head=list(u),
      linkage=dict(upper_ball=[45.,-36.,34.],arm_axis=[70.,-36.,-53.],length=87.,radius=25.),
      horns=['nx_arm_R','nx_arm_L'],rods=['nx_rod_R','nx_rod_L'],board='C',gpio=['yaw','right_crank','left_crank'],
      note='Yaw about Z then pitch about X then tilt about Y in the moving local frame. Servo signs require measurement.')

    (ASSETS/'neck.json').write_text(json.dumps(conf,indent=1))
    (ASSETS/'layout.json').write_text(json.dumps([info(i) for i in range(32)],indent=1))
    tissue()
if __name__=='__main__':build()
