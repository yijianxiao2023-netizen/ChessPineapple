# Training the square classifier

The extension's piece recognizer (`../model/`) is a small CNN trained only on synthetic boards. You don't need this folder to use the extension. It's here so you can retrain or improve the model.

## Setup

```bash
pip install torch numpy pillow
mkdir -p work && cd work
# piece sets and board textures from Lichess
git clone --depth 1 --filter=blob:none --sparse https://github.com/lichess-org/lila.git
cd lila && git sparse-checkout set public/piece public/images/board && cd ..
# render the SVG pieces to 128px PNGs (needs rsvg-convert from librsvg)
for d in lila/public/piece/*; do n=$(basename $d)
  case $n in disguised|mono|letter|kiwen-suwi) continue;; esac
  mkdir -p pieces/$n
  for f in $d/*; do b=$(basename ${f%.*})
    case $f in *.svg) rsvg-convert -w 128 -h 128 -a $f -o pieces/$n/$b.png;;
      *) python3 -c "from PIL import Image;Image.open('$f').convert('RGBA').resize((128,128)).save('pieces/$n/$b.png')";; esac
  done
done
cd ..
```

## Train and export

```bash
python3 synth.py                      # writes a few sample boards to work/ to eyeball
python3 train.py                      # trains with 3 piece sets held out, prints held-out accuracy
EP=12 NB=7000 python3 train.py final  # trains on every set -> work/model_final.pt
python3 export.py work/model_final.pt ../model
```

`export.py` folds the batch-norm layers into the convolutions and writes `weights.bin` (float32) and `meta.json`, which `src/classifier.js` runs directly.

Ideas for improving it: add more piece sets (for example, screenshots of the sets used on other sites), photos of real boards, or a bigger network. With 3 unusual piece sets held out (`staunty`, `pixel`, `fresca`), the current setup reaches about 97–98% tile accuracy on sets it has never seen. On sets it was trained on, it's above 99.8%.
