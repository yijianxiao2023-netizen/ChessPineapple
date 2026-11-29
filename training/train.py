import sys, os, time, random, json
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F
from multiprocessing import Pool
import synth

torch.set_num_threads(2)


def gen(args):
    seed, n, names = args
    random.seed(seed)
    np.random.seed(seed)
    s = synth.load_sets(names)
    t = synth.load_textures()
    return synth.make_batch(s, t, n)


def build(nboards, names, seed0):
    chunks = [(seed0 + i, 100, names) for i in range(nboards // 100)]
    with Pool(2) as p:
        res = p.map(gen, chunks)
    return np.concatenate([r[0] for r in res]), np.concatenate([r[1] for r in res])


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.c1 = nn.Conv2d(3, 16, 3, padding=1)
        self.b1 = nn.BatchNorm2d(16)
        self.c2 = nn.Conv2d(16, 32, 3, padding=1)
        self.b2 = nn.BatchNorm2d(32)
        self.c3 = nn.Conv2d(32, 64, 3, padding=1)
        self.b3 = nn.BatchNorm2d(64)
        self.f1 = nn.Linear(64 * 16, 128)
        self.f2 = nn.Linear(128, 13)
        self.drop = nn.Dropout(0.3)

    def forward(self, x):
        x = F.max_pool2d(F.relu(self.b1(self.c1(x))), 2)
        x = F.max_pool2d(F.relu(self.b2(self.c2(x))), 2)
        x = F.max_pool2d(F.relu(self.b3(self.c3(x))), 2)
        x = x.flatten(1)
        x = self.drop(F.relu(self.f1(x)))
        return self.f2(x)


def to_t(X):
    return torch.from_numpy(X).permute(0, 3, 1, 2).float().div(255).sub(0.5)


if __name__ == '__main__':
    import glob, os
    all_sets = [os.path.basename(d) for d in glob.glob(synth.ROOT + '/pieces/*')]
    train_sets = [s for s in all_sets if s not in synth.VAL_SETS]
    final = len(sys.argv) > 1 and sys.argv[1] == 'final'
    if final:
        train_sets = all_sets
    t0 = time.time()
    Xtr, Ytr = build(int(os.environ.get('NB', 6000)), train_sets, 1000)
    Xva, Yva = build(400, sorted(synth.VAL_SETS), 99000)
    print('data', Xtr.shape, Xva.shape, f'{time.time()-t0:.0f}s', np.bincount(Ytr), flush=True)
    net = Net()
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    EP = int(os.environ.get('EP', 8))
    bs = 256
    steps = EP * (len(Xtr) // bs)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps)
    Xv = to_t(Xva)
    Yv = torch.from_numpy(Yva)
    for ep in range(EP):
        net.train()
        perm = np.random.permutation(len(Xtr))
        tl = 0
        for i in range(len(Xtr) // bs):
            idx = perm[i * bs:(i + 1) * bs]
            x = to_t(Xtr[idx])
            y = torch.from_numpy(Ytr[idx])
            loss = F.cross_entropy(net(x), y, label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        net.eval()
        with torch.no_grad():
            pred = torch.cat([net(Xv[i:i + 2048]).argmax(1) for i in range(0, len(Xv), 2048)])
        acc = (pred == Yv).float().mean().item()
        bacc = (pred.view(-1, 64) == Yv.view(-1, 64)).all(1).float().mean().item()
        print(f'ep{ep} loss {tl/(len(Xtr)//bs):.4f} val tile {acc:.4f} board {bacc:.3f} {time.time()-t0:.0f}s', flush=True)
    torch.save(net.state_dict(), os.path.join(synth.ROOT, 'model_final.pt' if final else 'model.pt'))
