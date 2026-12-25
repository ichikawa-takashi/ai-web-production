#!/bin/bash
# =========================================================
# 画像シーケンス（sequence.html のかわっち）のコマを作る
#
#   tools/seq-build.sh <動きの名前> <元ファイル> [bust]
#     動きの名前：clips.json の名前（かわっち wave など / いっちー icchy_… / 2人 duo_…。seq-chara.js の表の clip）
#     bust：胸から上の画像の仮コマ。持ち上げずに、下を支点に揺れる（画面の下からのぞく出し方用）
#     元ファイル：
#       動画（.mp4 / .mov / .webm）… AIで作った動画。緑の背景（#00FF00）を抜いて、36コマに分ける
#       画像（.png）              … 仮のコマ。承認済みの PNG を、少し弾ませて36コマ作る（動画が届くまでのつなぎ）
#
#   できるもの：assets/img/seq/<名前>.webp（6×6 に並べた1枚の画像）と、assets/img/seq/clips.json の項目
#   必要なもの：ffmpeg・ffprobe・ImageMagick（magick）・cwebp
# =========================================================
set -euo pipefail
NAME="$1"; SRC="$2"; MODE="${3:-}"
FRAMES=36; COLS=6; H=320
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/assets/img/seq"; mkdir -p "$OUT"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT

case "${SRC##*.}" in
  mp4|mov|webm|MP4|MOV)
    # 1) 動画全体から均等に36コマ取り出し、緑を抜く（despill で縁の緑かぶりも消す）
    DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC")
    FPS=$(python3 -I -c "print($FRAMES / $DUR)")
    ffmpeg -v error -i "$SRC" -vf "fps=$FPS,chromakey=0x00FF00:0.13:0.06,despill=type=green,format=rgba" \
      -frames:v $FRAMES "$WORK/raw_%03d.png"
    # 2) 全コマで共通の範囲に切り詰める（キャラクターが動いても位置がずれないように）。余白を 4% 残す
    BOX=$(for f in "$WORK"/raw_*.png; do magick "$f" -channel A -threshold 8% +channel -format '%@\n' info:; done | python3 -I -c "
import sys, re
x0 = y0 = 10**9; x1 = y1 = 0
for l in sys.stdin:
    m = re.match(r'(\d+)x(\d+)\+(\d+)\+(\d+)', l.strip())
    if not m: continue
    w, h, x, y = map(int, m.groups())
    x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x + w), max(y1, y + h)
pw, ph = int((x1 - x0) * .04), int((y1 - y0) * .04)
print(f'{x1 - x0 + pw * 2}x{y1 - y0 + ph}+{max(0, x0 - pw)}+{max(0, y0 - ph)}')")
    for f in "$WORK"/raw_*.png; do
      magick "$f" -crop "$BOX" +repage -resize "x$H" "$WORK/f_$(basename "$f" | sed 's/raw_//')"
    done
    ;;
  png|PNG)
    # 仮のコマ：下を支点に、少し伸び縮みしながら弾む
    W=$(magick identify -format '%[fx:round(w/h*'$H'*0.9)]' "$SRC")
    magick "$SRC" -resize "x$((H * 88 / 100))" -background none -gravity south -extent "${W}x${H}" "$WORK/base.png"
    for i in $(seq 0 $((FRAMES - 1))); do
      ARGS=$(python3 -I -c "
import math
p = $i / $FRAMES * math.pi * 2
if '$MODE' == 'bust':
    up = 0
    sx = 1 + math.cos(p * 2) * .008
    sy = 1 + math.sin(p * 2) * .015
    a = math.sin(p) * 1.8
else:
    up = abs(math.sin(p)) * $H * .06
    sx = 1 + math.cos(p * 2) * .025
    sy = 1 - math.cos(p * 2) * .03
    a = math.sin(p) * 2.5
print(f'{$W / 2},{$H} {sx:.4f},{sy:.4f} {a:.3f} {$W / 2},{$H - up:.2f}')")
      magick "$WORK/base.png" -virtual-pixel transparent -distort SRT "$ARGS" "$WORK/f_$(printf %03d $((i + 1))).png"
    done
    ;;
  *) echo "動画（mp4/mov/webm）か PNG を指定してください"; exit 1 ;;
esac

# 3) 6×6 に並べて1枚にする
magick montage "$WORK"/f_*.png -tile ${COLS}x -geometry +0+0 -background none "$WORK/sheet.png" 2>/dev/null
cwebp -quiet -q 80 -alpha_q 85 -m 6 "$WORK/sheet.png" -o "$OUT/$NAME.webp"
read CW CH < <(magick identify -format '%w %h\n' "$WORK/f_001.png")
KIND=$([[ "${SRC##*.}" =~ ^(png|PNG)$ ]] && echo placeholder || echo video)
# 足元の下に残る透明な余白（コマの高さに対する割合）。再生側でこの分だけ下げて、足を基準の位置に合わせる
FOOT=$(for f in "$WORK"/f_*.png; do magick "$f" -channel A -threshold 8% +channel -format '%@\n' info:; done | python3 -I -c "
import sys, re
b = 0
for l in sys.stdin:
    m = re.match(r'(\d+)x(\d+)\+(\d+)\+(\d+)', l.strip())
    if m: b = max(b, int(m.group(2)) + int(m.group(4)))
print(round(($CH - b) / $CH, 4))")

# 4) clips.json を更新
python3 -I - "$OUT/clips.json" "$NAME" "$CW" "$CH" "$KIND" "$FRAMES" "$COLS" "$FOOT" <<'EOF'
import json, sys, os
path, name, cw, ch, kind, frames, cols, foot = sys.argv[1:]
data = json.load(open(path)) if os.path.exists(path) else {}
data[name] = {"file": f"assets/img/seq/{name}.webp", "frames": int(frames), "cols": int(cols), "cw": int(cw), "ch": int(ch), "foot": float(foot), "kind": kind}
json.dump(dict(sorted(data.items())), open(path, "w"), ensure_ascii=False, indent=2)
EOF
echo "${NAME}: ${CW}x${CH} × ${FRAMES} コマ（${KIND}） → assets/img/seq/${NAME}.webp $(du -h "$OUT/$NAME.webp" | cut -f1)"
