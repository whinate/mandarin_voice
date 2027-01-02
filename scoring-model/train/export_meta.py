import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]
import sys, json, glob, shutil; 
from scorer import Scorer
import onnxruntime as ort
d = glob.glob('/tmp/dl/kws/sherpa*')[0]; head = sys.argv[1]; out = sys.argv[2]
sc = Scorer(d, head_path=head); am = sc.am
assert sc.inis == sc.head.inis and sc.fins == sc.head.fins
tag = "epoch-12-avg-2-chunk-16-left-64"
for n in ("encoder", "decoder"): shutil.copy(f"{d}/{n}-{tag}.onnx", f"{out}/{n}.onnx")
import onnx
from onnx import helper, TensorProto
j = onnx.load(f"{d}/joiner-{tag}.onnx"); old = j.graph.output[0].name
j.graph.node.append(helper.make_node("LogSoftmax", [old], ["logp"], axis=-1))
del j.graph.output[:]; j.graph.output.append(helper.make_tensor_value_info("logp", TensorProto.FLOAT, ["N", am.V]))
onnx.checker.check_model(j); onnx.save(j, f"{out}/joiner.onnx")
shutil.copy(head, f"{out}/head.onnx")
outs = [o.name for o in am.enc.get_outputs()]
states = []
for i, o in zip(am.state_in, outs[1:]):
    states.append(dict(name=i.name, new_name=o, shape=[1 if isinstance(s, str) else s for s in i.shape], dtype="int64" if "int64" in i.type else "float32"))
meta = dict(version="0.2", files=dict(encoder="encoder.onnx", decoder="decoder.onnx", joiner="joiner.onnx", head="head.onnx"),
            tokens=am.tokens[:am.V], T=am.T, shift=am.shift, enc_out=outs[0], enc_states=states, inis=sc.inis, fins=sc.fins,
            cands=[[sc.inis.index(c[0]), sc.fins.index(c[1]), c[2], c[3][0], (c[3][1] if len(c[3]) > 1 else -1)] for c in sc.cands])
json.dump(meta, open(f"{out}/meta.json", "w"), ensure_ascii=False)
print("ok", len(meta["cands"]), len(meta["tokens"]))
