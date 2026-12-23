#!/usr/bin/env python3
"""生成 deepsleep 的内置表情图（256x256 透明 PNG）。

用法：python3 make_emoji.py [输出目录]
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else "/home/dsh/.dsh-qqbot/media/emoji"
BLUE = (120, 195, 255, 255)
BLUE_DARK = (39, 101, 150, 255)
BLUE_LIGHT = (225, 245, 255, 255)
BLUSH = (255, 160, 190, 150)
EYE = (20, 40, 60, 255)
WHITE = (255, 255, 255, 255)

try:
    FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 72)
except OSError:
    FONT = ImageFont.load_default()


def base():
    img = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # 尾巴
    d.polygon([(178, 128), (240, 74), (226, 128), (240, 182)], fill=BLUE_DARK)
    # 身体
    d.ellipse((18, 62, 210, 214), fill=BLUE, outline=BLUE_DARK, width=4)
    # 肚子
    d.ellipse((40, 138, 182, 206), fill=BLUE_LIGHT)
    return img, d


def eyes(d, style):
    if style == "sleepy":
        d.arc((70, 104, 102, 132), 10, 175, fill=EYE, width=4)
        d.arc((126, 104, 158, 132), 10, 175, fill=EYE, width=4)
        return
    if style == "speechless":
        d.line((74, 124, 100, 124), fill=EYE, width=5)
        d.line((128, 124, 154, 124), fill=EYE, width=5)
        return
    if style == "cry":
        d.arc((72, 108, 102, 132), 190, 350, fill=EYE, width=4)
        d.arc((128, 108, 158, 132), 190, 350, fill=EYE, width=4)
        d.line((82, 132, 82, 176), fill=(90, 170, 240, 240), width=5)
        d.line((148, 132, 148, 176), fill=(90, 170, 240, 240), width=5)
        return
    if style == "love":
        for cx, cy in ((86, 120), (142, 120)):
            d.ellipse((cx - 11, cy - 8, cx, cy + 7), fill=(255, 90, 130, 255))
            d.ellipse((cx, cy - 8, cx + 11, cy + 7), fill=(255, 90, 130, 255))
            d.polygon([(cx - 12, cy + 3), (cx + 12, cy + 3), (cx, cy + 19)], fill=(255, 90, 130, 255))
        return
    # 默认圆眼
    for cx in (86, 142):
        d.ellipse((cx - 14, 106, cx + 14, 134), fill=WHITE, outline=EYE, width=3)
        d.ellipse((cx - 6, 113, cx + 6, 127), fill=EYE)


def mouth(d, style):
    if style == "happy":
        d.arc((86, 132, 142, 174), 20, 160, fill=EYE, width=5)
    elif style == "angry":
        d.arc((88, 154, 140, 188), 200, 340, fill=EYE, width=5)
    elif style == "sleepy":
        d.ellipse((106, 152, 122, 172), fill=EYE)
    elif style == "confused":
        d.line((100, 160, 130, 160), fill=EYE, width=4)
    elif style == "speechless":
        d.line((98, 162, 132, 162), fill=EYE, width=4)
    elif style == "cry":
        d.arc((94, 160, 136, 190), 200, 340, fill=EYE, width=5)
    elif style == "ok":
        d.arc((86, 140, 142, 180), 20, 160, fill=EYE, width=5)
    elif style == "love":
        d.arc((86, 136, 142, 176), 20, 160, fill=EYE, width=5)
    else:
        d.arc((90, 140, 138, 174), 20, 160, fill=EYE, width=4)


def extras(d, style):
    if style == "angry":
        d.line((68, 92, 102, 104), fill=EYE, width=6)
        d.line((160, 92, 126, 104), fill=EYE, width=6)
        d.line((190, 60, 206, 44), fill=(255, 120, 120, 255), width=5)
        d.line((202, 68, 218, 52), fill=(255, 120, 120, 255), width=5)
    elif style == "happy":
        d.ellipse((54, 138, 76, 152), fill=BLUSH)
        d.ellipse((152, 138, 174, 152), fill=BLUSH)
    elif style == "sleepy":
        d.text((196, 20), "Z", font=FONT, fill=BLUE_DARK)
    elif style == "confused":
        d.text((196, 12), "?", font=FONT, fill=BLUE_DARK)
    elif style == "speechless":
        d.arc((184, 60, 224, 120), 200, 120, fill=(150, 200, 240, 240), width=5)
    elif style == "cry":
        d.ellipse((54, 140, 76, 154), fill=BLUSH)
        d.ellipse((152, 140, 174, 154), fill=BLUSH)
    elif style == "ok":
        d.line((196, 80, 212, 102), fill=(70, 180, 110, 255), width=7)
        d.line((212, 102, 242, 62), fill=(70, 180, 110, 255), width=7)
    elif style == "love":
        d.text((208, 18), "\u2665", font=FONT, fill=(255, 90, 130, 255))


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in ("happy", "angry", "sleepy", "confused", "speechless", "cry", "ok", "love"):
        img, d = base()
        eyes(d, name)
        mouth(d, name)
        extras(d, name)
        img.save(os.path.join(OUT, f"{name}.png"))
    print(f"generated {len(os.listdir(OUT))} stickers -> {OUT}")


if __name__ == "__main__":
    main()
