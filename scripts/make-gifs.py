"""README용 GIF를 만든다: store/images/<이름>.gif

사용법 (Pillow 필요: pip install pillow)
    node scripts/store-shots.js --frames <빈 폴더> [이름…]
    python scripts/make-gifs.py <그 폴더>

store-shots.js가 <그 폴더>/<이름>/에 찍은 프레임(000.png부터, 간격 FRAME_MS)을 차례로 묶는다.
"""
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'store/images'
FRAME_MS = 50  # store-shots.js의 FRAME_MS와 같다


def shared_palette(frames):
    """모든 프레임이 함께 쓸 색 255개. 색이 프레임마다 다르면 깜박인다.

    한 칸은 Pillow가 바뀌지 않은 픽셀을 투명하게 적는 데 쓰도록 비워 둔다.
    넓은 면의 색(흰 배경 등)이 달라 보이지 않게, 많이 쓰인 색부터 그대로 넣고 나머지만 줄인다.
    Pillow는 색을 4단위로 뭉쳐서 찾으므로, 이미 넣은 색과 거의 같은 색은 빼야 흰색이 옆의 회색으로 바뀌지 않는다.
    """
    # 메뉴처럼 중간에만 나오는 색도 들어가게 서로 다른 프레임을 고루 고른다.
    distinct = [f for i, f in enumerate(frames) if i == 0 or f.tobytes() != frames[i - 1].tobytes()]
    picked = distinct[::max(1, len(distinct) // 16)] + [frames[-1]]
    counts = Counter()
    sheet = Image.new('RGB', (picked[0].width, picked[0].height * len(picked)))
    for i, f in enumerate(picked):
        counts.update({c: n for n, c in f.getcolors(1 << 24)})
        sheet.paste(f, (0, f.height * i))
    common = [c for c, _ in counts.most_common(256)]
    rest = sheet.quantize(255, method=Image.Quantize.MEDIANCUT, kmeans=3).getpalette()
    rest = [tuple(rest[i:i + 3]) for i in range(0, len(rest), 3)]
    colors = []
    for c in common + rest:
        if len(colors) < 255 and all(max(abs(a - b) for a, b in zip(c, k)) >= 8 for k in colors):
            colors.append(c)
    palette = Image.new('P', (1, 1))
    palette.putpalette([v for c in colors for v in c])
    return palette


folders = sorted(p for p in Path(sys.argv[1]).iterdir() if p.is_dir())
if not folders:
    sys.exit('프레임이 없습니다. store-shots.js --frames를 먼저 실행하세요.')
for folder in folders:
    frames = [Image.open(p).convert('RGB') for p in sorted(folder.glob('*.png'))]
    palette = shared_palette(frames)
    frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    out = OUT / f'{folder.name}.gif'
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=FRAME_MS, loop=0, optimize=False, disposal=1)
    print(f'{out.name}: {len(frames)}프레임, {len(frames) * FRAME_MS / 1000}초, {out.stat().st_size / 1024:.0f}KB')
