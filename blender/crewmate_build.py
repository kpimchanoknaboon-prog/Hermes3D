import bpy, sys, math
from mathutils import Vector
src,out=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene; sc.frame_set(0)
keep=bpy.data.objects['WalkingCharacter.002_46']
mw=keep.matrix_world.copy(); keep.parent=None; keep.matrix_world=mw
keepset={keep,*keep.children_recursive}
for o in list(bpy.data.objects):
    if o not in keepset: bpy.data.objects.remove(o)
arm=next(o for o in keepset if o.type=='ARMATURE')
body=bpy.data.objects['Object_71']; visor=bpy.data.objects['Object_72']
body.data.materials[0].name='crew_body'; visor.data.materials[0].name='crew_visor'
b=next(n for n in body.data.materials[0].node_tree.nodes if n.type=='BSDF_PRINCIPLED')
b.inputs['Base Color'].default_value=(0.8,0.8,0.8,1)
walk=arm.animation_data.action; walk.name='walk'
def bounds():
    dg=bpy.context.evaluated_depsgraph_get(); pts=[]
    for o in (body,visor):
        e=o.evaluated_get(dg); m=e.to_mesh(); pts+=[e.matrix_world@v.co for v in m.vertices]; e.to_mesh_clear()
    mn=Vector([min(p[i] for p in pts) for i in range(3)]); mx=Vector([max(p[i] for p in pts) for i in range(3)]); return mn,mx

# Bones the shared clip has no curves for: key them at rest, or the glTF
# exporter writes their broken bind transform into the walk clip.
arm.animation_data.action=walk
for pb in arm.pose.bones:
    if pb.name in ('_rootJoint_39','GLTF_created_0_rootJoint'):
        pb.location=(0,0,0); pb.rotation_quaternion=(1,0,0,0); pb.scale=(1,1,1)
        for f in (0,40):
            for p in ('location','rotation_quaternion','scale'): pb.keyframe_insert(p,frame=f)
sc.frame_set(0)
poses={pb.name:(pb.location.copy(),pb.rotation_quaternion.copy(),pb.scale.copy()) for pb in arm.pose.bones}
idle=bpy.data.actions.new('idle')
arm.animation_data.action=idle
for f in (0,24):
    for pb in arm.pose.bones:
        l,r,s_=poses[pb.name]; pb.location=l; pb.rotation_quaternion=r; pb.scale=s_
        for p in ('location','rotation_quaternion','scale'): pb.keyframe_insert(p,frame=f)
arm.animation_data.action=None
for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
for a in (walk,idle):
    a.use_fake_user=True
    t=arm.animation_data.nla_tracks.new(); t.name=a.name; st=t.strips.new(a.name,0,a)
    try: st.action_slot=a.slots[0]
    except Exception as e: print('slot',e)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_animation_mode='NLA_TRACKS')
