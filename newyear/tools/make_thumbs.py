#!/usr/bin/env python3
"""Миниатюры для коллажа: photos/thumb/<имя>.webp. Запускать после добавления или замены фото."""
import json
from pathlib import Path
from PIL import Image, ImageOps

photos = Path(__file__).resolve().parents[1] / 'photos'
thumbs = photos / 'thumb'
thumbs.mkdir(exist_ok=True)
made = 0
for name in json.loads((photos / 'manifest.json').read_text(encoding='utf-8')):
    src = photos / name
    dst = thumbs / (src.stem + '.webp')
    if not src.is_file():
        print('нет файла:', name)
        continue
    if dst.is_file() and dst.stat().st_mtime >= src.stat().st_mtime:
        continue
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    if im.width > 800:
        im = im.resize((800, round(im.height * 800 / im.width)), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=75, method=6)
    made += 1
print('создано миниатюр:', made)
