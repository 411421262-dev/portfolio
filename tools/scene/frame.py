import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
a=sys.argv[sys.argv.index('--')+1:]; W,S,out,tone=int(a[0]),int(a[1]),a[2],a[3]
s=reset(); world((1,.99,.98),.75); f=.05; w=1.
t={} if tone=='oak' else dict(dark='#6b4a30',mid='#8a6443',light='#a37a55')
ox=oak('x','X',seed=4,scale=.55,**t); oz=oak('z','Z',seed=8,scale=.55,**t)
for n,x0,x1,z0,z1,m in (('b',-w/2,w/2,-w/2,-w/2+f,ox),('t',-w/2,w/2,w/2-f,w/2,ox),('l',-w/2,-w/2+f,-w/2+f,w/2-f,oz),('r',w/2-f,w/2,-w/2+f,w/2-f,oz)): box(n,x0,x1,-.05,0,z0,z1,m,.006)
area('day',(-1.6,-2.2,2.6),(44,0,-34),2,1.6,(1,.985,.965),90)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(co); s.camera=co; c.type='ORTHO'; c.ortho_scale=1.; co.location=(0,-3,0); co.rotation_euler=(math.radians(90),0,0)
render_tm(out,W,W,S,exposure=1.25,alpha=True)
