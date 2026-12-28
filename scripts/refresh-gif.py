"""README용 자동 새로고침 GIF를 만든다: store/images/refresh.gif

사용법 (Pillow 필요: pip install pillow)
    node scripts/store-shots.js --frames <빈 폴더>
    python scripts/refresh-gif.py <그 폴더>

store-shots.js가 찍은 프레임(000.png부터, 간격 FRAME_MS)을 차례로 묶는다.
"""
import sys
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'store/images/refresh.gif'
FRAME_MS = 50  # store-shots.js의 FRAME_MS와 같다

frames = [Image.open(p).convert('RGB') for p in sorted(Path(sys.argv[1]).glob('*.png'))]
if not frames:
    sys.exit('프레임이 없습니다. store-shots.js --frames를 먼저 실행하세요.')

# 색이 프레임마다 달라 깜박이지 않게, 글과 경계선이 모두 보이는 마지막 프레임의 색을 함께 쓴다.
# 한 칸은 Pillow가 바뀌지 않은 픽셀을 투명하게 적는 데 쓰도록 비워 둔다.
# 넓은 면의 색(흰 배경 등)이 달라 보이지 않게, 많이 쓰인 색부터 그대로 넣고 나머지만 줄인다.
# Pillow는 색을 4단위로 뭉쳐서 찾으므로, 이미 넣은 색과 거의 같은 색은 빼야 흰색이 옆의 회색으로 바뀌지 않는다.
last = frames[-1]
common = [c for _, c in sorted(last.getcolors(1 << 24), reverse=True)[:256]]
rest = last.quantize(255, method=Image.Quantize.MEDIANCUT, kmeans=3).getpalette()
rest = [tuple(rest[i:i + 3]) for i in range(0, len(rest), 3)]
colors = []
for c in common + rest:
    if len(colors) < 255 and all(max(abs(a - b) for a, b in zip(c, k)) >= 8 for k in colors):
        colors.append(c)
palette = Image.new('P', (1, 1))
palette.putpalette([v for c in colors for v in c])
frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
frames[0].save(OUT, save_all=True, append_images=frames[1:], duration=FRAME_MS, loop=0, optimize=False, disposal=1)
print(f'{OUT.name}: {len(frames)}프레임, {len(frames) * FRAME_MS / 1000}초, {OUT.stat().st_size / 1024:.0f}KB')
