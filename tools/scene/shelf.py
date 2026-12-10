import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
a=sys.argv[sys.argv.index('--')+1:]; W,H,S=int(a[0]),int(a[1]),int(a[2]); out=a[3]; LIT=float(a[4]) if len(a)>4 else 1.
s=reset(); world((1,1,1),1.0); room(14); ledge(13,depth=.20,thick=.044,gap=.03)
L=12.6
area('led_down',(0,-.06,-.050),(0,0,0),L,.012,WARM,9.5*LIT+1e-6,150)
area('led_up',(0,-.014,-.015),(180,0,0),L,.012,WARM,5.6*LIT+1e-6,170)
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(co); s.camera=co
c.lens=108; c.sensor_width=36; d=8.4; hgt=1.05; span=d*36/108; co.location=(0,-d,hgt); co.rotation_euler=(math.radians(90),0,0)
# ledge top edge sits 69% down the tile
c.shift_y=((.69-.5)*H/W) - hgt/span
render_tm(out,W,H,S,exposure=1.18)
