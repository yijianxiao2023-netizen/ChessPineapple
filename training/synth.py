import glob, os, random, io
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.environ.get('CP_WORK', os.path.dirname(os.path.abspath(__file__)) + '/work')
CLASSES = ['.', 'P', 'N', 'B', 'R', 'Q', 'K', 'p', 'n', 'b', 'r', 'q', 'k']
CODE = {'P': 'wP', 'N': 'wN', 'B': 'wB', 'R': 'wR', 'Q': 'wQ', 'K': 'wK',
        'p': 'bP', 'n': 'bN', 'b': 'bB', 'r': 'bR', 'q': 'bQ', 'k': 'bK'}
TILE = 32
VAL_SETS = {'staunty', 'pixel', 'fresca'}


def load_sets(names=None):
    sets = {}
    for d in sorted(glob.glob(ROOT + '/pieces/*')):
        n = os.path.basename(d)
        if names is not None and n not in names:
            continue
        s = {}
        for c, f in CODE.items():
            im = Image.open(f'{d}/{f}.png').convert('RGBA')
            canvas = Image.new('RGBA', (128, 128), (0, 0, 0, 0))
            im.thumbnail((128, 128))
            canvas.paste(im, ((128 - im.width) // 2, (128 - im.height) // 2), im)
            s[c] = canvas
        sets[n] = s
    return sets


def load_textures():
    tex = []
    for f in glob.glob(ROOT + '/lila/public/images/board/*'):
        if 'thumbnail' in f or '.orig.' in f or 'horsey.' in os.path.basename(f) and f.count('.') > 1:
            continue
        try:
            im = Image.open(f).convert('RGB')
        except Exception:
            continue
        if im.width < 200:
            continue
        tex.append(im)
    return tex


def rand_color(lo, hi):
    return tuple(random.randint(lo, hi) for _ in range(3))


def theme_colors():
    r = random.random()
    if r < 0.15:
        return (240, 217, 181), (181, 136, 99)
    if r < 0.3:
        return (235, 236, 208), (115, 149, 82)
    if r < 0.4:
        return (222, 227, 230), (140, 162, 173)
    light = rand_color(170, 255)
    dark = tuple(max(0, int(c * random.uniform(0.35, 0.8)) + random.randint(-30, 30)) for c in light)
    dark = tuple(min(255, max(0, c)) for c in dark)
    return light, dark


def hatch(size, ink, paper):
    im = Image.new('RGB', (size, size), paper)
    d = ImageDraw.Draw(im)
    step = random.randint(3, 6)
    w = random.randint(1, 2)
    for i in range(-size, size * 2, step):
        d.line([(i, 0), (i - size, size)], fill=ink, width=w)
    return im


def random_position():
    board = [['.'] * 8 for _ in range(8)]
    density = random.uniform(0.15, 0.75)
    pool = [c for c in CLASSES[1:]]
    for r in range(8):
        for f in range(8):
            if random.random() < density:
                board[r][f] = random.choice(pool)
    return board


def render_board(sets, textures, board=None, px=None):
    if board is None:
        board = random_position()
    if px is None:
        px = random.choice([256, 320, 384, 480, 512, 640])
    sq = px / 8
    style = random.random()
    if style < 0.35 and textures:
        t = random.choice(textures).resize((px, px))
        base = t
    elif style < 0.5:
        paper = rand_color(225, 255)
        ink = rand_color(0, 60)
        base = Image.new('RGB', (px, px), paper)
        h = hatch(px, ink, paper) if random.random() < 0.7 else Image.new('RGB', (px, px), rand_color(120, 190))
        for r in range(8):
            for f in range(8):
                if (r + f) % 2 == 1:
                    box = (round(f * sq), round(r * sq), round((f + 1) * sq), round((r + 1) * sq))
                    base.paste(h.crop(box), box)
    else:
        light, dark = theme_colors()
        base = Image.new('RGB', (px, px), light)
        d = ImageDraw.Draw(base)
        for r in range(8):
            for f in range(8):
                if (r + f) % 2 == 1:
                    d.rectangle([round(f * sq), round(r * sq), round((f + 1) * sq) - 1, round((r + 1) * sq) - 1], fill=dark)
    if random.random() < 0.15:
        noise = np.random.normal(0, random.uniform(3, 12), (px, px, 3))
        base = Image.fromarray(np.clip(np.asarray(base, dtype=np.float32) + noise, 0, 255).astype(np.uint8))
    over = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    od = ImageDraw.Draw(over)
    for _ in range(random.choice([0, 0, 1, 2, 2, 3])):
        r, f = random.randrange(8), random.randrange(8)
        col = random.choice([(255, 255, 0), (155, 199, 0), (20, 85, 30), (255, 0, 0), (100, 150, 255), (255, 170, 0)])
        a = random.randint(60, 140)
        if random.random() < 0.8:
            od.rectangle([f * sq, r * sq, (f + 1) * sq - 1, (r + 1) * sq - 1], fill=col + (a,))
        else:
            od.ellipse([f * sq + 2, r * sq + 2, (f + 1) * sq - 3, (r + 1) * sq - 3], outline=col + (a + 60,), width=max(2, int(sq / 12)))
    base = Image.alpha_composite(base.convert('RGBA'), over)
    pset = sets[random.choice(list(sets))]
    scale = random.uniform(0.78, 1.0)
    ps = max(4, int(sq * scale))
    cache = {}
    for r in range(8):
        for f in range(8):
            c = board[r][f]
            if c == '.':
                continue
            if c not in cache:
                cache[c] = pset[c].resize((ps, ps), Image.LANCZOS)
            im = cache[c]
            ox = f * sq + (sq - ps) / 2 + random.uniform(-0.03, 0.03) * sq
            oy = r * sq + (sq - ps) / 2 + random.uniform(-0.03, 0.03) * sq
            base.alpha_composite(im, (int(round(ox)), int(round(oy))))
    over = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    od = ImageDraw.Draw(over)
    for _ in range(random.choice([0, 0, 0, 1, 2])):
        r, f = random.randrange(8), random.randrange(8)
        col = random.choice([(80, 80, 80), (20, 85, 30), (0, 0, 0)])
        rad = sq * random.uniform(0.12, 0.2)
        cx, cy = (f + 0.5) * sq, (r + 0.5) * sq
        if board[r][f] == '.':
            od.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col + (random.randint(60, 130),))
    if random.random() < 0.2:
        r1, f1, r2, f2 = [random.randrange(8) for _ in range(4)]
        col = random.choice([(21, 120, 27), (255, 170, 0), (136, 32, 32), (0, 48, 136)])
        od.line([((f1 + .5) * sq, (r1 + .5) * sq), ((f2 + .5) * sq, (r2 + .5) * sq)], fill=col + (random.randint(120, 200),), width=max(3, int(sq / 6)))
    base = Image.alpha_composite(base, over)
    if random.random() < 0.4:
        d = ImageDraw.Draw(base)
        fs = max(8, int(sq / 4.5))
        try:
            font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', fs)
        except Exception:
            font = ImageFont.load_default()
        col = rand_color(0, 255) + (255,)
        for i in range(8):
            d.text((i * sq + sq - fs * 0.8, px - fs * 1.2), 'abcdefgh'[i], fill=col, font=font)
            d.text((2, i * sq + 1), str(8 - i), fill=col, font=font)
    return base.convert('RGB'), board


def degrade(img):
    if random.random() < 0.3:
        img = img.filter(ImageFilter.GaussianBlur(random.uniform(0.3, 1.2)))
    if random.random() < 0.4:
        buf = io.BytesIO()
        img.save(buf, 'JPEG', quality=random.randint(30, 90))
        img = Image.open(io.BytesIO(buf.getvalue())).convert('RGB')
    if random.random() < 0.2:
        a = np.asarray(img, dtype=np.float32)
        a = a * random.uniform(0.75, 1.2) + random.uniform(-25, 25)
        img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    return img


def slice_board(img, jitter=0.0):
    px = img.width
    j = jitter * px / 8
    x0, y0 = random.uniform(-j, j), random.uniform(-j, j)
    x1, y1 = px + random.uniform(-j, j), px + random.uniform(-j, j)
    if random.random() < 0.3:
        im = img.transform((TILE * 8, TILE * 8), Image.EXTENT, (x0, y0, x1, y1), Image.BILINEAR)
    else:
        m = int(j) + 2
        padded = Image.new('RGB', (px + 2 * m, px + 2 * m), rand_color(0, 255))
        padded.paste(img, (m, m))
        im = padded.resize((TILE * 8, TILE * 8), random.choice([Image.BILINEAR, Image.LANCZOS, Image.BOX, Image.BICUBIC]), box=(x0 + m, y0 + m, x1 + m, y1 + m))
    a = np.asarray(im, dtype=np.uint8)
    return a.reshape(8, TILE, 8, TILE, 3).transpose(0, 2, 1, 3, 4).reshape(64, TILE, TILE, 3)


def make_batch(sets, textures, nboards):
    X, Y = [], []
    for _ in range(nboards):
        img, board = render_board(sets, textures)
        img = degrade(img)
        tiles = slice_board(img, jitter=random.uniform(0, 0.12))
        X.append(tiles)
        Y.extend(CLASSES.index(board[r][f]) for r in range(8) for f in range(8))
    return np.concatenate(X), np.array(Y, dtype=np.int64)


if __name__ == '__main__':
    sets = load_sets()
    tex = load_textures()
    print(len(sets), 'sets', len(tex), 'textures')
    for i in range(6):
        img, _ = render_board(sets, tex)
        degrade(img).save(f'{ROOT}/sample{i}.png')
