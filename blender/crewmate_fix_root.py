"""Post-fix for crewmate.glb (run after crewmate_build.py).

The pack's rigs carry a -90 degree X turn and a 13-unit offset on their
_rootJoint_* bone that the walk clip never cancels in three.js, so the
crewmate lies on its back. Set that bone (node + every clip channel) to
identity: upright at rest and in every clip.
"""
import json, struct, sys

path = sys.argv[1]
data = bytearray(open(path, "rb").read())
json_len = struct.unpack_from("<I", data, 12)[0]
doc = json.loads(data[20:20 + json_len])
bin_start = 20 + json_len + 8
node_ids = [i for i, n in enumerate(doc["nodes"]) if n.get("name", "").startswith("_rootJoint")]
for i in node_ids:
    doc["nodes"][i].pop("translation", None)
    doc["nodes"][i].pop("rotation", None)
identity = {"translation": (0.0, 0.0, 0.0), "rotation": (0.0, 0.0, 0.0, 1.0), "scale": (1.0, 1.0, 1.0)}
for anim in doc.get("animations", []):
    for ch in anim["channels"]:
        if ch["target"].get("node") in node_ids:
            acc = doc["accessors"][anim["samplers"][ch["sampler"]]["output"]]
            view = doc["bufferViews"][acc["bufferView"]]
            assert acc["componentType"] == 5126
            values = identity[ch["target"]["path"]]
            off = bin_start + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = view.get("byteStride", 4 * len(values))
            for k in range(acc["count"]):
                struct.pack_into("<%df" % len(values), data, off + k * stride, *values)
            acc.pop("min", None); acc.pop("max", None)
new_json = json.dumps(doc, separators=(",", ":")).encode()
new_json += b" " * ((4 - len(new_json) % 4) % 4)
out = data[:12] + struct.pack("<I", len(new_json)) + b"JSON" + new_json + data[20 + json_len:]
struct.pack_into("<I", out, 8, len(out))
open(path, "wb").write(out)
print("fixed nodes", node_ids)
