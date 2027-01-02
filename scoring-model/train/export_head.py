import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]
import sys, json, torch, onnx; 
from train_head import Head
ck = torch.load(sys.argv[1]); m = Head(); m.load_state_dict(ck['state']); m.eval()
x = torch.randn(2, 12, 336); mk = torch.ones(2, 12)
torch.onnx.export(m, (x, mk), sys.argv[2], input_names=['x', 'm'], output_names=['ini', 'fin', 'tone'], dynamic_axes={'x': {0: 'B', 1: 'L'}, 'm': {0: 'B', 1: 'L'}}, opset_version=17, dynamo=False)
mo = onnx.load(sys.argv[2]); p = mo.metadata_props.add(); p.key = 'labels'; p.value = json.dumps(dict(inis=ck['inis'], fins=ck['fins'])); onnx.save(mo, sys.argv[2])
print('exported', sys.argv[2])
