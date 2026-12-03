import bpy, sys, json, math, bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
SRC,BAT,OUTBLEND,OUTGLB,OUTJSON=a
S=3.6
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
root=bpy.data.objects['Sketchfab_model']; root.scale=root.scale*S; root.location=(-4.44*S,-2.48*S,0)
bpy.context.view_layer.update()
sc=bpy.context.scene
# --- table centres (Object_64 holds all 5 cafeteria tables)
tab=bpy.data.objects['Object_64']
guess={'TL':(-0.79,-6.19),'TR':(2.47,-6.3),'BL':(-0.79,-2.93),'BR':(2.47,-2.93),'C':(0.86,-4.73)}
acc={k:[Vector(),0] for k in guess}
for v in tab.data.vertices:
    w=tab.matrix_world@v.co; x,z=w.x,-w.y
    k=min(guess,key=lambda k:(guess[k][0]-x)**2+(guess[k][1]-z)**2)
    acc[k][0]+=Vector((x,z,0)); acc[k][1]+=1
cent={k:(round(s.x/n,3),round(s.y/n,3)) for k,(s,n) in acc.items()}
print('CENT',cent)
# --- remove the 4 corner tables (everything above the floor near them)
R=1.15
for o in [o for o in bpy.data.objects if o.type=='MESH']:
    mw=o.matrix_world
    bm=bmesh.new(); bm.from_mesh(o.data)
    kill=[]
    for v in bm.verts:
        w=mw@v.co
        if w.z>0.03 and any((w.x-cent[k][0])**2+(-w.y-cent[k][1])**2<R*R for k in ('TL','TR','BL','BR')): kill.append(v)
    if kill:
        print('DEL',o.name,len(kill),'of',len(bm.verts))
        bmesh.ops.delete(bm,geom=kill,context='VERTS'); bm.to_mesh(o.data)
    bm.free()
bpy.context.view_layer.update()
# --- ground rays (before desks)
dg=bpy.context.evaluated_depsgraph_get()
W=72; h=[None]*W*W
for r in range(W):
  for c in range(W):
    wx=(c+0.5)*0.45-16.2; wz=(r+0.5)*0.45-16.2
    ok=True; zs=[]
    for dx in (-0.1,0,0.1):
      for dz in (-0.1,0,0.1):
        hit,loc,nrm,_,_,_=sc.ray_cast(dg,Vector((wx+dx,-(wz+dz),30)),Vector((0,0,-1)))
        if not hit or not (-0.12<=loc.z<=0.12) or nrm.z<0.9: ok=False; break
        zs.append(loc.z)
      if not ok: break
    if ok: h[r*W+c]=round(sum(zs)/len(zs),3)
# --- desks: chair canvas y mod 25 must be >= 20
seats=[]
for k in ('TL','TR','BL','BR'):
    x,z=cent[k]; cz=z-0.32
    cy=cz/0.018+900; base=math.floor(cy/25)*25
    cands=[base-25+22,base+22,base+47]; cy=min(cands,key=lambda v:abs(v-cy))
    cz=round((cy-900)*0.018,4); seats.append((round(x,3),cz))
print('SEATS',seats)
with bpy.data.libraries.load(BAT,link=False) as (src,dst):
    dst.objects=[n for n in src.objects if n.startswith('bc_set_')]
recol={'bc_wood':(0.72,0.76,0.8),'bc_gold':(0.2,0.62,0.68),'bc_gold.001':(0.2,0.62,0.68),'bc_velvet':(0.18,0.2,0.24)}
done=set()
for o in dst.objects:
    sc.collection.objects.link(o)
    for m in o.data.materials:
        if m and m.name in recol and m.name not in done:
            b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            b.inputs['Base Color'].default_value=(*recol[m.name],1)
            try: b.inputs['Emission Strength'].default_value=0.0
            except: pass
            done.add(m.name)
for i,(x,cz) in enumerate(seats):
    for part,dz in (('chair',0),('desk',0.32)):
        o=bpy.data.objects[f'bc_set_{i}_{part}']; o.name=f'au_set_{i}_{part}'
        o.location=(x,-(cz+dz),0); bpy.context.view_layer.update()
        mnz=min((o.matrix_world@Vector(c)).z for c in o.bound_box); o.location.z-=mnz
# --- grid: keep the main area, block desk tops (not chairs)
def cell(x,z): return int((z+16.2)/0.45)*W+int((x+16.2)/0.45)
for x,cz in seats:
    for r in range(W):
      for c in range(W):
        wx=(c+0.5)*0.45-16.2; wz=(r+0.5)*0.45-16.2
        if abs(wx-x)<0.45 and cz+0.12<wz<cz+0.62: h[r*W+c]=None
    assert h[cell(x,cz)] is not None, ('chair not walkable',x,cz)
ids=[-1]*W*W; comps=[]
for s in range(W*W):
    if h[s] is None or ids[s]>=0: continue
    st=[s]; ids[s]=len(comps); cells=[]
    while st:
        i=st.pop(); cells.append(i); c,r=i%W,i//W
        for dc,dr in ((1,0),(-1,0),(0,1),(0,-1)):
            nc,nr=c+dc,r+dr
            if 0<=nc<W and 0<=nr<W:
                j=nr*W+nc
                if h[j] is not None and ids[j]<0: ids[j]=len(comps); st.append(j)
    comps.append(cells)
comps.sort(key=len,reverse=True); main=set(comps[0])
print('AREAS',[len(c) for c in comps[:6]])
for x,cz in seats: assert cell(x,cz) in main
H=[h[i] if i in main else None for i in range(W*W)]; K=[3 if i in main else 0 for i in range(W*W)]
json.dump({'cols':W,'rows':W,'h':H,'k':K},open(OUTJSON,'w'),separators=(',',':'))
json.dump(sorted(main),open(OUTJSON+'.main','w'))
bpy.ops.wm.save_as_mainfile(filepath=OUTBLEND)
bpy.ops.export_scene.gltf(filepath=OUTGLB,export_format='GLB',export_draco_mesh_compression_enable=True,export_image_format='WEBP',export_apply=True,export_cameras=False,export_lights=False)
