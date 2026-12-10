import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
a=sys.argv[sys.argv.index('--')+1:]; W,H,S=int(a[0]),int(a[1]),int(a[2]); out=a[3]; view=a[4] if len(a)>4 else 'wide'; LIT=float(a[5]) if len(a)>5 else 1.
R=os.path.dirname(os.path.abspath(__file__)); random.seed(7)
s=reset(); world((.99,.995,1),.74); room(14); ledge(13,depth=.24,thick=.046,gap=.03)
L=12.6
area('led_down',(0,-.06,-.052),(0,0,0),L,.012,WARM,12.5*LIT+1e-6,150)
area('led_up',(0,-.014,-.015),(180,0,0),L,.012,WARM,7*LIT+1e-6,170)
area('day',(-2.4,-3.0,3.3),(44,0,-34),2.6,2.0,(1,.985,.965),66)
def picture(name,img,w,h,x,y,tilt,frame=.016,matw=.034,depth=.02,seed=1.,tone=None):
    """oak moulding, cream mat, print. Origin sits on the ledge; the top leans back to the wall"""
    e=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(e)
    o=dict(dark='#a9794c',mid='#c99c6c',light='#dcb68a'); o.update(tone or {})
    ox=oak(name+'x','X',seed=seed,**o); oz=oak(name+'z','Z',seed=seed+3,**o); P=[]
    P+= [box(name+'b',-w/2,w/2,-depth,0,0,frame,ox,.0012),box(name+'t',-w/2,w/2,-depth,0,h-frame,h,ox,.0012),
         box(name+'l',-w/2,-w/2+frame,-depth,0,frame,h-frame,oz,.0012),box(name+'r',w/2-frame,w/2,-depth,0,frame,h-frame,oz,.0012),
         box(name+'m',-w/2+frame,w/2-frame,-.006,-.002,frame,h-frame,simple(name+'mat','#f6f3ee',.9,.1),0)]
    m,n,l=mat(name+'img'); b=n['Principled BSDF']; t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(R+'/'+img); l.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.55; b.inputs['Specular IOR Level'].default_value=.2
    l.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.12
    iw,ih=w-2*(frame+matw),h-2*(frame+matw); bpy.ops.mesh.primitive_plane_add(size=1,location=(0,-.0075,h/2),rotation=(math.radians(90),0,0)); p=bpy.context.object; p.scale=(iw,ih,1); p.data.materials.append(m); P.append(p)
    print(name,'print aspect',iw/ih)
    for q in P: q.parent=e
    e.location=(x,y,.0006); e.rotation_euler=(math.radians(-tilt),0,0)
def lathe(name,prof,x,y,m,seg=96):
    v=[(r,0,z) for r,z in prof]; me=bpy.data.meshes.new(name); me.from_pydata(v,[(i,i+1) for i in range(len(v)-1)],[]); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    k=o.modifiers.new('s','SCREW'); k.steps=seg; k.render_steps=seg; k.use_merge_vertices=True; k.use_normal_calculate=True
    q=o.modifiers.new('ss','SUBSURF'); q.render_levels=2; q.levels=2; me.materials.append(m); o.location=(x,y,.0005)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.shade_smooth(); o.select_set(False); return o
picture('wiz','prints/left.jpg',.66,.50,.30,-.075,6.0,matw=.040,seed=2)
picture('liu','prints/middle.jpg',.315,.405,.735,-.125,9.0,matw=.030,seed=9,tone=dict(dark='#6b4a30',mid='#8a6443',light='#a37a55'))
picture('f1','prints/right.jpg',.235,.265,1.02,-.11,9.0,matw=.026,seed=15)
ce=simple('ceramic','#f3efe7',.42,.35); cm=simple('matteclay','#e6ddd0',.85,.15)
# cup + saucer + coffee, nearest the edge
cx,cy=-.16,-.185
lathe('saucer',[(0,.004),(.030,.004),(.052,.009),(.066,.0155),(.067,.0175),(.052,.012),(.030,.007),(0,.007)],cx,cy,ce)
lathe('cup',[(0,.0085),(.020,.0085),(.0225,.012),(.034,.030),(.0405,.052),(.0418,.064),(.0405,.0648),(.0385,.052),(.032,.031),(.018,.014),(0,.013)],cx,cy,ce)
lathe('coffee',[(0,.0545),(.0388,.0545)],cx,cy,simple('coffee','#6f4527',.25,.5))
h=bpy.data.curves.new('h','CURVE'); h.dimensions='3D'; h.bevel_depth=.0042; h.bevel_resolution=6; sp=h.splines.new('NURBS'); pts=[(.038,0,.054),(.056,0,.057),(.066,0,.044),(.056,0,.029),(.033,0,.028)]; sp.points.add(len(pts)-1)
for i,p in enumerate(pts): sp.points[i].co=(*p,1)
sp.use_endpoint_u=True; ho=bpy.data.objects.new('h',h); bpy.context.collection.objects.link(ho); h.materials.append(ce); ho.location=(cx,cy,0); ho.rotation_euler=(0,0,math.radians(-24))
# vase
vx,vy=1.28,-.135
lathe('vase',[(0,.002),(.040,.002),(.052,.010),(.070,.050),(.074,.090),(.062,.135),(.034,.168),(.023,.185),(.022,.205),(.028,.214),(.025,.214),(.018,.204),(.018,.186),(.0,.16)],vx,vy,cm)
lm,n,l=mat('leaf'); b=n['Principled BSDF']; b.inputs['Base Color'].default_value=(*lin('#848a68'),1); b.inputs['Roughness'].default_value=.62; b.inputs['Specular IOR Level'].default_value=.25
stem=simple('stem','#7b6247',.8,.1)
def leafmesh():
    N=8; v=[];f=[]
    for i in range(N+1):
        t=i/N; w=.0068*math.sin(math.pi*t**.8)**.9; z=.010*math.sin(math.pi*t)*.35
        v+=[(t*.062,-w,z*.2),(t*.062,0,z),(t*.062,w,z*.2)]
    for i in range(N): q=i*3; f+=[(q,q+3,q+4,q+1),(q+1,q+4,q+5,q+2)]
    me=bpy.data.meshes.new('leaf'); me.from_pydata(v,[],f); me.materials.append(lm)
    for p in me.polygons: p.use_smooth=True
    return me
LM=leafmesh()
def branch(dx,dy,top,curl,n):
    P0=Vector((vx,vy,.19)); P1=P0+Vector((dx*.18,dy*.18,top*.55)); P2=P0+Vector((dx,dy,top)); P3=P2+Vector((dx*curl,dy*curl*.4,-.02*curl))
    bez=lambda t:(1-t)**3*P0+3*(1-t)**2*t*P1+3*(1-t)*t*t*P2+t**3*P3
    c=bpy.data.curves.new('st','CURVE'); c.dimensions='3D'; c.bevel_depth=.0017; c.bevel_resolution=3; sp=c.splines.new('POLY'); sp.points.add(30)
    for i in range(31): sp.points[i].co=(*bez(i/30),1); sp.points[i].radius=1.25-.95*i/30
    o=bpy.data.objects.new('st',c); bpy.context.collection.objects.link(o); c.materials.append(stem)
    for i in range(n):
        t=.30+.70*i/(n-1); p=bez(t); d=(bez(min(1,t+.01))-bez(t-.01)).normalized()
        for side in (-1,1):
            if random.random()<.12: continue
            ax=Vector((random.uniform(-.4,.4),random.uniform(-1,.2),random.uniform(-.25,.35))).normalized(); perp=d.cross(ax).normalized()*side
            v=(d*random.uniform(.55,1.0)+perp*random.uniform(.55,.95)).normalized(); q=v.to_track_quat('X','Z')
            lo=bpy.data.objects.new('lf',LM); bpy.context.collection.objects.link(lo); lo.location=p; lo.rotation_mode='QUATERNION'; lo.rotation_quaternion=q; k=random.uniform(.62,1.05)*(1.05-.35*t); lo.scale=(k,k,k)
branch(-.15,-.05,.36,.7,18); branch(.09,-.03,.44,.5,19); branch(.20,-.06,.28,.6,15); branch(-.04,-.05,.49,.5,18); branch(-.08,-.10,.24,1.0,12)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(co); s.camera=co; c.sensor_width=36
if view=='wide': d=4.6; hgt=.52; c.lens=56; co.location=(.10,-d,hgt); ycen=.245
else: d=4.6; hgt=.52; c.lens=94; co.location=(.60,-d,hgt); ycen=.17
co.rotation_euler=(math.radians(90),0,0); span=36*d/c.lens; big=max(W,H)/W
c.shift_y=(ycen-hgt)/(span) if W>=H else (ycen-hgt)/span
render_tm(out,W,H,S,exposure=1.40)
