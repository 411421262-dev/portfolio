import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
a=sys.argv[sys.argv.index('--')+1:]; W,H,S=int(a[0]),int(a[1]),int(a[2]); out=a[3]; random.seed(3)
s=reset(); world((.985,.992,1),.62); room(14)
# ceiling drop hides the strip; fluted oak below; a bench at the foot
ms=[oak('s%d'%i,'Z',dark='#b78f66',mid='#cfa97f',light='#e0c19b',seed=i*2.3,scale=.8) for i in range(7)]
x=-3.2; i=0
while x<3.2: box('sl',x,x+.040,-.085,-.045,-1.6,1.18,ms[random.randrange(7)],.004); x+=.058
box('back',-3.3,3.3,-.045,-.01,-1.6,1.18,simple('bk','#8a6848',.8,.1),0)
box('cove',-5,5,-.42,-.30,1.02,2.6,plaster(),.002); box('bench',-3.4,3.4,-.62,-.085,-.86,-.80,oak('bench','X',dark='#b78f66',mid='#cfa97f',light='#e0c19b',seed=21),.003)
area('cove_led',(0,-.20,1.16),(0,0,0),6.4,.03,(1,.80,.56),24,160); area('bench_led',(0,-.16,-.875),(0,0,0),6.4,.02,(1,.76,.48),6,150)
area('day',(-3.2,-3.8,1.8),(64,0,-40),2.4,2.4,(1,.985,.965),60)
z=-.80
for k,(col,w,d,t,r) in enumerate([('#ece6da',.30,.22,.030,4),('#8a6443',.27,.20,.022,-5),('#f4f0e8',.24,.18,.026,9)]):
    e=bpy.data.objects.new('bk',None); bpy.context.collection.objects.link(e); cov=simple('cov%d'%k,col,.85,.1); pg=simple('pg%d'%k,'#f7f2e8',.9,.05)
    for q in (box('c1',-w/2,w/2,-d/2,d/2,0,.003,cov,.001),box('c2',-w/2,w/2,-d/2,d/2,t-.003,t,cov,.001),box('sp',-w/2,w/2,-d/2,-d/2+.003,0,t,cov,.001),box('p',-w/2+.005,w/2-.005,-d/2+.002,d/2-.005,.003,t-.003,pg,0)): q.parent=e
    e.location=(.62,-.35,z); e.rotation_euler=(0,0,math.radians(r)); z+=t
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(co); s.camera=co; c.sensor_width=36; c.lens=44; co.location=(0,-5,0); co.rotation_euler=(math.radians(90),0,0); c.shift_y=.0
render_tm(out,W,H,S,exposure=1.35)
