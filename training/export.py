import json, sys
import numpy as np
import torch
from train import Net

src = sys.argv[1]
out = sys.argv[2]
net = Net()
net.load_state_dict(torch.load(src))
net.eval()
chunks, layers = [], []
off = 0


def add(arr):
    global off
    a = np.ascontiguousarray(arr, dtype=np.float32).ravel()
    chunks.append(a)
    r = [off, a.size]
    off += a.size
    return r


for c, b in [(net.c1, net.b1), (net.c2, net.b2), (net.c3, net.b3)]:
    w = c.weight.detach().numpy()
    bias = c.bias.detach().numpy()
    g = b.weight.detach().numpy()
    beta = b.bias.detach().numpy()
    mu = b.running_mean.numpy()
    var = b.running_var.numpy()
    k = g / np.sqrt(var + b.eps)
    wf = w * k[:, None, None, None]
    bf = (bias - mu) * k + beta
    layers.append({'type': 'conv', 'in': w.shape[1], 'out': w.shape[0], 'w': add(wf), 'b': add(bf)})
    layers.append({'type': 'pool'})
layers.append({'type': 'dense', 'in': net.f1.in_features, 'out': net.f1.out_features, 'relu': True,
               'w': add(net.f1.weight.detach().numpy()), 'b': add(net.f1.bias.detach().numpy())})
layers.append({'type': 'dense', 'in': net.f2.in_features, 'out': net.f2.out_features,
               'w': add(net.f2.weight.detach().numpy()), 'b': add(net.f2.bias.detach().numpy())})
np.concatenate(chunks).astype('<f4').tofile(f'{out}/weights.bin')
json.dump({'version': 1, 'tile': 32, 'classes': ['.', 'P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k'],
           'input': 'RGB/255-0.5, CHW', 'layers': layers}, open(f'{out}/meta.json', 'w'), indent=1)

print('params', off)
