import bpy, math, random, sys, os
from mathutils import Vector
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX','CUDA'):
        try: p.compute_device_type=t; p.get_devices(); break
        except Exception: pass
    for d in p.devices: d.use = d.type!='CPU'
    s.cycles.device='GPU'; s.cycles.use_denoising=True; s.cycles.denoiser='OPENIMAGEDENOISE'
    s.cycles.max_bounces=10; s.cycles.diffuse_bounces=6; s.cycles.sample_clamp_indirect=4
    s.view_settings.view_transform='Standard'; s.view_settings.look='None'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True
    return s
def world(col,st):
    b=bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value=(*col,1); b.inputs[1].default_value=st
def lin(h):
    h=h.lstrip('#'); v=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in v)
def mat(name): m=bpy.data.materials.new(name); m.use_nodes=True; return m,m.node_tree.nodes,m.node_tree.links
def simple(name,col,rough=.6,spec=.3):
    m,n,l=mat(name); b=n['Principled BSDF']; b.inputs['Base Color'].default_value=(*lin(col),1); b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=spec; return m
def plaster(col='#f1efeb',bump=.06):
    m,n,l=mat('plaster'); b=n['Principled BSDF']; b.inputs['Base Color'].default_value=(*lin(col),1); b.inputs['Roughness'].default_value=.95; b.inputs['Specular IOR Level'].default_value=.1
    tc=n.new('ShaderNodeTexCoord'); a=n.new('ShaderNodeTexNoise'); a.inputs['Scale'].default_value=9; a.inputs['Detail'].default_value=10; a.inputs['Roughness'].default_value=.62
    bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.02
    l.new(tc.outputs['Object'],a.inputs['Vector']); l.new(a.outputs['Fac'],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal']); return m
def oak(name='oak',axis='X',dark='#a9794c',mid='#c99c6c',light='#dcb68a',seed=0.,scale=1.):
    """straight-grained white oak: slow growth bands + cathedral distortion + fine pores"""
    m,n,l=mat(name); b=n['Principled BSDF']; b.inputs['Roughness'].default_value=.5; b.inputs['Specular IOR Level'].default_value=.28
    tc=n.new('ShaderNodeTexCoord')
    def mapped(sx,sy,off):
        mp=n.new('ShaderNodeMapping'); s={'X':(sx,sy,sy),'Z':(sy,sy,sx),'Y':(sy,sx,sy)}[axis]
        mp.inputs['Scale'].default_value=tuple(v*scale for v in s); mp.inputs['Location'].default_value=(seed+off,seed*1.7+off,seed*.6); l.new(tc.outputs['Object'],mp.inputs['Vector']); return mp
    def noise(mp,sc,det,rough,dist=0):
        t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=sc; t.inputs['Detail'].default_value=det; t.inputs['Roughness'].default_value=rough; t.inputs['Distortion'].default_value=dist; l.new(mp.outputs[0],t.inputs['Vector']); return t
    broad=noise(mapped(.35,7,3.1),1.6,4,.5,.4); fine=noise(mapped(.9,62,8.4),2.2,7,.62,.15); pore=noise(mapped(5,260,1.3),2.4,3,.6)
    r=n.new('ShaderNodeValToRGB'); e=r.color_ramp.elements; e[0].position=.28; e[0].color=(*lin(dark),1); e[1].position=.74; e[1].color=(*lin(light),1); x=e.new(.5); x.color=(*lin(mid),1)
    mx=n.new('ShaderNodeMix'); mx.data_type='FLOAT'; mx.inputs[0].default_value=.52; l.new(broad.outputs['Fac'],mx.inputs[2]); l.new(fine.outputs['Fac'],mx.inputs[3]); l.new(mx.outputs[0],r.inputs['Fac'])
    pr=n.new('ShaderNodeValToRGB'); pe=pr.color_ramp.elements; pe[0].position=.30; pe[0].color=(.52,.42,.34,1); pe[1].position=.43; pe[1].color=(1,1,1,1); l.new(pore.outputs['Fac'],pr.inputs['Fac'])
    mu=n.new('ShaderNodeMix'); mu.data_type='RGBA'; mu.blend_type='MULTIPLY'; mu.inputs[0].default_value=.55; l.new(r.outputs[0],mu.inputs[6]); l.new(pr.outputs[0],mu.inputs[7]); l.new(mu.outputs[2],b.inputs['Base Color'])
    bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.12; bp.inputs['Distance'].default_value=.002; l.new(fine.outputs['Fac'],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal']); return m
def box(name,x0,x1,y0,y1,z0,z1,m,bevel=.0015):
    bpy.ops.mesh.primitive_cube_add(size=1,location=((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); o=bpy.context.object; o.name=name; o.scale=(x1-x0,y1-y0,z1-z0)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel: v=o.modifiers.new('b','BEVEL'); v.width=bevel; v.segments=3
    o.data.materials.append(m); return o
def area(name,loc,rot,sx,sy,col,watt,spread=180):
    d=bpy.data.lights.new(name,'AREA'); d.shape='RECTANGLE'; d.size=sx; d.size_y=sy; d.color=col; d.energy=watt; d.spread=math.radians(spread)
    o=bpy.data.objects.new(name,d); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=tuple(math.radians(a) for a in rot); o.visible_camera=False; return o
WARM=(1.0,.69,.36)
def room(width=9):
    bpy.ops.mesh.primitive_plane_add(size=1,location=(0,0,0),rotation=(math.radians(90),0,0)); w=bpy.context.object; w.scale=(width,8,1); bpy.ops.object.transform_apply(location=False,rotation=True,scale=True); w.data.materials.append(plaster()); return w
def ledge(width=8.5,depth=.17,thick=.036,gap=.02,seed=2.):
    return box('ledge',-width/2,width/2,-gap-depth,-gap,-thick,0,oak('ledgeoak','X',seed=seed),.002)
def render(path,w,h,samples):
    s=bpy.context.scene; s.render.resolution_x=w; s.render.resolution_y=h; s.cycles.samples=samples; s.render.filepath=path; s.render.image_settings.file_format='PNG'; bpy.ops.render.render(write_still=True)
import numpy as np
def tonemap(rgb,exposure=1.,knee=.80,desat=.55):
    """hue-preserving shoulder: the glow keeps its colour temperature instead of clipping to yellow"""
    x=np.maximum(rgb*exposure,0); m=x.max(-1,keepdims=True)+1e-6
    k=knee; mm=np.where(m<k,m,k+(1-k)*(1-np.exp(-(m-k)/(1-k))))
    y=x*(mm/m); over=np.clip((m-1.0)/3.2,0,1)**.8; y=y+(mm-y)*over*desat
    return np.where(y<=.0031308,y*12.92,1.055*np.clip(y,1e-6,None)**(1/2.4)-.055)
def render_tm(path,w,h,samples,exposure=1.,alpha=False,**kw):
    s=bpy.context.scene; s.render.resolution_x=w; s.render.resolution_y=h; s.cycles.samples=samples
    s.render.image_settings.file_format='OPEN_EXR'; s.render.image_settings.color_depth='32'; s.render.image_settings.color_mode='RGBA' if alpha else 'RGB'; s.render.film_transparent=alpha
    tmp=path.rsplit('.',1)[0]+'.exr'; s.render.filepath=tmp; bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(tmp); im.colorspace_settings.name='Non-Color'; a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)[::-1]; np.save(path.rsplit('.',1)[0]+'.npy',a)
    rgb=a[...,:3]
    if alpha: rgb=rgb/np.maximum(a[...,3:],1e-4)
    out=tonemap(rgb,exposure,**kw); rng=np.random.default_rng(1); out=out*255+rng.uniform(-.5,.5,out.shape)   # dither: no banding in the gradients
    o=np.empty((h,w,4),np.float32); o[...,:3]=np.clip(np.round(out),0,255)/255; o[...,3]=a[...,3] if alpha else 1
    r=bpy.data.images.new('o',w,h,alpha=True); r.colorspace_settings.name='Non-Color' if False else 'sRGB'; r.pixels.foreach_set(o[::-1].ravel()); r.filepath_raw=path; r.file_format='PNG'; r.save()
