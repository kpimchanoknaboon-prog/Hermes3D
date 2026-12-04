import bpy, sys, json, math, bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]
SRC,OUTBLEND,OUTGLB,OUTJSON=a
S=3.6
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
root=bpy.data.objects['Sketchfab_model']; root.scale=root.scale*S; root.location=(-4.44*S,-2.48*S,0)
bpy.context.view_layer.update()
sc=bpy.context.scene
# --- ground rays (before desks)
dg=bpy.context.evaluated_depsgraph_get()
W=72; h=[None]*W*W
for r in range(W):
  for c in range(W):
    wx=(c+0.5)*0.45-16.2; wz=(r+0.5)*0.45-16.2
    ok=True; zs=[]
    for dx in (-0.06,0,0.06):
      for dz in (-0.06,0,0.06):
        hit,loc,nrm,_,_,_=sc.ray_cast(dg,Vector((wx+dx,-(wz+dz),30)),Vector((0,0,-1)))
        if not hit or not (-0.4<=loc.z<=0.12) or nrm.z<0.9: ok=False; break
        zs.append(loc.z)
      if not ok: break
    # floor (0) and the sunken insets (to -0.36, e.g. Weapons); walls 0.58, vents -0.48 stay out
    if ok: h[r*W+c]=round(max(zs),3)
# --- agent seats in front of the map's own computers (AO, 3 Dec 2026):
# canvas y mod 25 must be >= 20, so z is nudged to the nearest such value.
RAW=[(3.82,0.95),(4.50,0.95),(5.18,0.95),(13.6,-0.8),(-7.5,-1.3)]
seats=[]
for x,z in RAW:
    cy=z/0.018+900; best=None
    for base in range(int(cy//25)*25-50,int(cy//25)*25+75,25):
        for v in (base+20.5,base+24.5):
            pass
        v=min(max(cy,base+20.5),base+24.5)
        if best is None or abs(v-cy)<abs(best-cy): best=v
    seats.append((x,round((best-900)*0.018,4)))
print('SEATS',seats)
# --- grid: keep the main area, block desk tops (not chairs)
def cell(x,z): return int((z+16.2)/0.45)*W+int((x+16.2)/0.45)
for x,cz in seats:
    print('SEAT',x,cz,'walkable',h[cell(x,cz)] is not None)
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
for x,cz in seats: print("IN MAIN",x,cz,cell(x,cz) in main)
H=[h[i] if i in main else None for i in range(W*W)]; K=[3 if i in main else 0 for i in range(W*W)]
json.dump({'cols':W,'rows':W,'h':H,'k':K},open(OUTJSON,'w'),separators=(',',':'))
json.dump(sorted(main),open(OUTJSON+'.main','w'))
bpy.ops.wm.save_as_mainfile(filepath=OUTBLEND)
bpy.ops.export_scene.gltf(filepath=OUTGLB,export_format='GLB',export_draco_mesh_compression_enable=True,export_image_format='WEBP',export_apply=True,export_cameras=False,export_lights=False)
