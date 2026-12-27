#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""VIN-Mica 图标生成脚本 —— 方向 A「层叠云母石 Mica Strata」（只依赖 Pillow + 标准库）。

流程：1024×1024 超采样分层绘制 → LANCZOS 降采样到 512 主图 → 派生小尺寸 PNG / ICO。
幂等：重复运行直接覆盖旧产物。

设计落位：
  * 4 片半透明圆角「云母薄片」自下而上错位堆叠（平移 2%~5%、旋转 1°~3°）；
  * 片间缝隙与右下斜切缺口透出 #6C8CFF → #35E0C8 对角渐变（品牌流光基因）；
  * 叠片外轮廓经 squircle 裁切（圆角 ≈ 边长 22%），缝隙负空间隐约成几何「V」；
  * 每片 1~2px 冷白亮边高光 + 内部低透明渐变 + 片间轻微投影分层；
  * 单片厚度 13.7%（≥ 画布 10%），16×16 退化后仍读作「层叠石片」；全图无任何文字。

产出（desktop/assets/，品牌更名 VIN-Mica 后 ICO 用 vin-mica 前缀）：
  logo_dark_512.png  logo_light_512.png  vin-mica.ico  vin-mica-light.ico
  tray_icon.png      tray_icon_light.png
另产出 docs/assets/banner.png（1280×640 GitHub 仓库横幅）；
脚本顺带清理旧名产物 notey.ico / notey_light.ico。
"""

from pathlib import Path
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps

# ---------- 全局参数（1024 超采样坐标系） ----------
SUP = 1024                              # 超采样画布边长
MAIN = 512                              # 主图边长
TRAY = 256                              # 托盘图边长
BASE_R = 0.22                           # 底座圆角（边长 22%）
STACK = (144, 202, 882, 822)            # 叠片包围盒：左、上、右、下（垂直居中）
STACK_R = 136                           # 叠片外轮廓圆角（≈ 边长 22%）
FLAKE_T = 122                           # 单片厚度 11.9%（≥ 画布 10% 硬性要求）
FLAKE_GAP = 44                          # 片间缝隙（渐变流光透出，小尺寸仍成条带）
FLAKE_R = 34                            # 薄片自身圆角
FLAKE_W = (672, 708, 708, 672)          # 各片宽度：中宽两窄，整体外轮廓近 squircle
FLAKE_DX = (-22, 16, -14, 20)           # 各片水平错位（相邻差 2%~5%）
FLAKE_ROT = (-1.2, 1.0, -1.4, 1.2)      # 各片微旋转（相邻差 1°~3°）
FLAKE_CUT = (64, 52, 42, 32)            # 右下斜切腿长，自下而上递减 → 斜边走势隐成 V

GRAD_FROM = (0x6C, 0x8C, 0xFF)          # 品牌渐变起点：靛蓝
GRAD_TO = (0x35, 0xE0, 0xC8)            # 品牌渐变终点：青碧
EDGE_RGB = (228, 238, 255)              # 亮边高光：冷白

OUT_DIR = Path(__file__).resolve().parent.parent / "backend" / "assets"
DOCS_DIR = Path(__file__).resolve().parent.parent / "docs" / "assets"   # 横幅输出目录
BANNER = (1280, 640)                # GitHub 仓库横幅尺寸
ICO_SIZES = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]

# 双主题：仅换配色，构图完全一致
THEMES = {
    # 深底款：深靛蓝玻璃底 + 亮色云母片（暗色模式 / 任务栏）
    "dark": dict(base_top=(0x1B, 0x24, 0x40), base_bottom=(0x0D, 0x0F, 0x14),
                 base_glow=54, rim=(226, 238, 255), rim_alpha=0.30,
                 flake_top=(0x50, 0x60, 0xA4), flake_bottom=(0x2C, 0x37, 0x66),
                 flake_alpha=0.93, edge_alpha=0.62, glow_gain=1.00,
                 shadow=(5, 9, 20), shadow_alpha=0.42),
    # 浅底款：云母浅灰底 + 深色叠片 + 同款渐变缝隙
    "light": dict(base_top=(0xF5, 0xF7, 0xFB), base_bottom=(0xE0, 0xE6, 0xF1),
                  base_glow=72, rim=(0x9A, 0xA7, 0xC2), rim_alpha=0.55,
                  flake_top=(0x3C, 0x49, 0x76), flake_bottom=(0x1E, 0x27, 0x45),
                  flake_alpha=1.00, edge_alpha=0.66, glow_gain=0.92,
                  shadow=(0x2A, 0x35, 0x5C), shadow_alpha=0.28),
}


# ---------- 渐变工具 ----------
def make_ramps(size):
    """生成竖向与对角灰阶斜坡（0~255 的 L 图）；size 可为边长或 (宽, 高)。"""
    box = (size, size) if isinstance(size, int) else tuple(size)
    src = Image.linear_gradient("L")                                # 竖向 0→255
    v = src.resize(box, Image.LANCZOS)
    h = src.transpose(Image.Transpose.TRANSPOSE).resize(box, Image.LANCZOS)
    d = ImageChops.add(v.point(lambda t: t // 2), h.point(lambda t: t // 2))
    return v, ImageOps.autocontrast(d)


def colorize(ramp, c0, c1):
    """灰阶斜坡 → 两端色映射的 RGBA 渐变。"""
    return ImageOps.colorize(ramp, c0, c1).convert("RGBA")


def rounded_mask(size, box, radius, blur=0.9):
    """圆角矩形 L 蒙版；轻微模糊柔化 PIL 绘制的锯齿，保证边缘干净。"""
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(blur))


# ---------- 叠片几何 ----------
def flake_masks(size):
    """4 片薄片蒙版：圆角条 + 右下斜切 + 微旋转 + squircle 外轮廓裁切。"""
    sq = rounded_mask(size, STACK, STACK_R)                 # 整体外轮廓：squircle
    masks = []
    for k in range(4):
        y1 = STACK[3] - k * (FLAKE_T + FLAKE_GAP)           # 该片底边（自下而上）
        y0 = y1 - FLAKE_T
        cx = size / 2 + FLAKE_DX[k]                         # 水平错位
        x0, x1 = cx - FLAKE_W[k] / 2, cx + FLAKE_W[k] / 2
        mask = rounded_mask(size, (x0, y0, x1, y1), FLAKE_R, blur=0.0)
        # 右下角斜切缺口：腿长自下而上递减，多片斜边对齐 → 负空间隐成 V
        cut = FLAKE_CUT[k]
        ImageDraw.Draw(mask).polygon(
            [(x1 - cut, y1 + 4), (x1 + 4, y1 - cut), (x1 + 4, y1 + 4)], fill=0)
        mask = mask.filter(ImageFilter.GaussianBlur(0.8))    # 柔化切口与圆角
        mask = mask.rotate(FLAKE_ROT[k], resample=Image.BICUBIC,
                           center=(cx, (y0 + y1) / 2))       # 1°~3° 微旋转
        masks.append(ImageChops.multiply(mask, sq))          # 外轮廓收敛为 squircle
    return sq, masks


def v_glow_mask(size):
    """几何 V 形辉光带：两臂自左右上角收拢于底部缝隙中点，隐约贯穿叠片负空间。"""
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    top_l, top_r, tip = (232, 206), (792, 206), (512, 678)
    draw.line([top_l, tip], fill=255, width=76)
    draw.line([top_r, tip], fill=255, width=76)
    for p in (top_l, top_r, tip):                            # 圆头收口
        draw.ellipse([p[0] - 38, p[1] - 38, p[0] + 38, p[1] + 38], fill=255)
    return mask.filter(ImageFilter.GaussianBlur(16))


def glow_layer(size, d_ramp, sq, masks, theme):
    """发光缝隙层：对角品牌渐变，缝隙最亮（负空间读作 V）、片内微透、外围柔光。"""
    union = masks[0]
    for m in masks[1:]:
        union = ImageChops.lighter(union, m)
    gaps = ImageChops.subtract(sq, union)                    # 叠片内负空间：缝隙/缺口
    vband = v_glow_mask(size)
    halo = union.filter(ImageFilter.GaussianBlur(int(size * 0.026)))

    # 缝隙亮度沿 V 带增强，使负空间隐约成几何 V
    alpha = ImageChops.add(gaps.point(lambda v: int(v * 0.38)),
                           ImageChops.multiply(gaps, vband).point(lambda v: int(v * 0.85)))
    alpha = ImageChops.add(alpha, union.point(lambda v: int(v * 0.26)))   # 片内透出
    alpha = ImageChops.add(alpha, halo.point(lambda v: int(v * 0.12)))    # 边缘辉光
    alpha = ImageChops.add(alpha, vband.point(lambda v: int(v * 0.10)))   # V 带微光
    alpha = alpha.point(lambda v: int(v * theme["glow_gain"]))

    glow = colorize(d_ramp, GRAD_FROM, GRAD_TO)
    glow.putalpha(alpha)
    return glow


def flake_shadow(size, mask, theme):
    """片间轻微投影分层：向下偏移 + 柔化，极低透明度。"""
    shifted = Image.new("L", (size, size), 0)
    shifted.paste(mask, (0, int(size * 0.014)))
    shadow = shifted.filter(ImageFilter.GaussianBlur(size * 0.016))
    layer = Image.new("RGBA", (size, size), theme["shadow"] + (0,))
    layer.putalpha(shadow.point(lambda v: int(v * theme["shadow_alpha"])))
    return layer


def flake_body(size, mask, v_ramp, edge_ramp, theme):
    """单片云母玻璃：内部低透明渐变 + 1~2px 冷白亮边（上缘更亮）。"""
    fill = colorize(v_ramp, theme["flake_top"], theme["flake_bottom"])
    body = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    body.paste(fill, (0, 0), mask.point(lambda v: int(v * theme["flake_alpha"])))

    edge = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(5)))   # ≈2px 轮廓
    edge_a = ImageChops.multiply(edge, edge_ramp)               # 上亮下暗的高光衰减
    edge_a = edge_a.point(lambda v: int(v * theme["edge_alpha"]))
    shine = Image.new("RGBA", (size, size), EDGE_RGB + (0,))
    shine.putalpha(edge_a)
    body.alpha_composite(shine)
    return body


def draw_stack(size, v_ramp, d_ramp, theme):
    """叠片主体（透明底）：辉光缝隙 + 4 片薄片自下而上分层合成。"""
    sq, masks = flake_masks(size)
    edge_ramp = v_ramp.point(lambda v: int(255 - 122 * v / 255))   # 顶部亮边更强
    stack = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    stack.alpha_composite(glow_layer(size, d_ramp, sq, masks, theme))
    for mask in masks:                                             # 底片在下，逐层上叠
        stack.alpha_composite(flake_shadow(size, mask, theme))
        stack.alpha_composite(flake_body(size, mask, v_ramp, edge_ramp, theme))
    return stack


# ---------- 底座 ----------
def draw_base(size, v_ramp, theme):
    """squircle 玻璃底座：竖向渐变 + 左上柔光 + 内侧细亮边。"""
    mask = rounded_mask(size, (0, 0, size - 1, size - 1), int(size * BASE_R))
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    base.paste(colorize(v_ramp, theme["base_top"], theme["base_bottom"]), (0, 0), mask)

    glow = Image.new("L", (size, size), 0)                         # 左上角冷白柔光
    ImageDraw.Draw(glow).ellipse([int(size * 0.02), int(size * 0.02),
                                  int(size * 0.66), int(size * 0.58)],
                                 fill=theme["base_glow"])
    glow = ImageChops.multiply(glow.filter(ImageFilter.GaussianBlur(size * 0.11)), mask)
    soft = Image.new("RGBA", (size, size), (214, 228, 255, 0))
    soft.putalpha(glow)
    base.alpha_composite(soft)

    edge = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(5)))
    rim = Image.new("RGBA", (size, size), theme["rim"] + (0,))
    rim.putalpha(edge.point(lambda v: int(v * theme["rim_alpha"])))
    base.alpha_composite(rim)
    return base


def build(size, theme_name):
    """合成单主题，返回（带底座全图, 透明底叠片）两张 RGBA。"""
    theme = THEMES[theme_name]
    v_ramp, d_ramp = make_ramps(size)
    stack = draw_stack(size, v_ramp, d_ramp, theme)
    full = draw_base(size, v_ramp, theme)
    full.alpha_composite(stack)
    return full, stack


# ---------- GitHub 仓库横幅 ----------
def load_font(size, bold=True):
    """按优先级加载字体：Segoe UI（Bold）→ Arial（Bold）→ Liberation Sans Bold → 内置默认。"""
    names = (("segoeuib.ttf", "arialbd.ttf", "LiberationSans-Bold.ttf")
             if bold else ("segoeui.ttf", "arial.ttf", "LiberationSans-Regular.ttf"))
    for name in names:
        try:
            return ImageFont.truetype(str(Path("C:/Windows/Fonts") / name), size)
        except OSError:
            continue
    for name in names:                                  # 不带路径再试一次（走系统字体搜索）
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def tracked_width(text, font, tracking):
    """逐字母测量总宽（含手动字距），用于排版对齐与安全边距自检。"""
    return sum(font.getlength(ch) for ch in text) + tracking * max(0, len(text) - 1)


def draw_tracked(draw, x, y, text, font, fill, tracking):
    """逐字母绘制并手动拉开字距（anchor=lm 保证各行中线一致）。"""
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill, anchor="lm")
        x += font.getlength(ch) + tracking


def draw_banner(logo):
    """1280×640 横幅：暗夜玻璃对角渐变底 + 流光带 + 细噪点 + 微暗角 + Logo/字标排版。"""
    w, h = BANNER
    _, d_ramp = make_ramps(BANNER)
    banner = colorize(d_ramp, (0x0B, 0x10, 0x20), (0x0D, 0x0F, 0x14))   # 对角暗夜玻璃底

    # 靛蓝 → 青碧流光带：斜贯画面、极低透明度
    band = Image.new("L", (w, h), 0)
    ImageDraw.Draw(band).line([(-60, h * 0.88), (w + 60, h * 0.16)],
                              fill=255, width=int(h * 0.40))
    band = band.filter(ImageFilter.GaussianBlur(88))
    flow = colorize(d_ramp, GRAD_FROM, GRAD_TO)
    flow.putalpha(band.point(lambda v: int(v * 0.13)))
    banner.alpha_composite(flow)

    # 细噪点质感（半分辨率噪点贴图，极低透明度；固定种子保证重复运行产物一致）
    rnd = random.Random(2024)
    noise = Image.new("L", (w // 2, h // 2))
    noise.putdata([rnd.randint(0, 255) for _ in range(noise.width * noise.height)])
    noise = noise.resize((w, h), Image.NEAREST)
    grain = Image.merge("RGBA", (noise, noise, noise, Image.new("L", (w, h), 13)))
    banner.alpha_composite(grain)

    # 四角微暗角（径向渐变中心亮、边缘暗）
    vign = Image.radial_gradient("L").resize((w, h), Image.LANCZOS)
    dark = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dark.putalpha(vign.point(lambda v: int(v * 0.42)))
    banner.alpha_composite(dark)

    # 排版：字标 + 副标题逐字母拉开字距，Logo 与文字整组居中偏左
    title_font, sub_font = load_font(82), load_font(27, bold=False)
    title, sub = "VIN-Mica", "Local-first translucent glass planner for Windows"
    t_track, s_track = 8, 2
    text_w = max(tracked_width(title, title_font, t_track),
                 tracked_width(sub, sub_font, s_track))
    gap, tile_size = 76, 240
    lx = int(max(64, (w - (tile_size + gap + text_w)) // 2))   # 不越过 64px 安全边距
    tx = lx + tile_size + gap

    # 主体：方向 A 层叠云母石 Logo（复用渲染产物）+ 轻投影抬起
    tile = logo.resize((tile_size, tile_size), Image.LANCZOS)
    ly = (h - tile_size) // 2
    shadow_mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        [lx + 12, ly + 20, lx + 252, ly + 260], radius=int(240 * BASE_R), fill=72)
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    shadow.putalpha(shadow_mask.filter(ImageFilter.GaussianBlur(28)))
    banner.alpha_composite(shadow)
    banner.alpha_composite(tile, (lx, ly))

    draw = ImageDraw.Draw(banner)
    draw_tracked(draw, tx, h * 0.447, title, title_font, (0xF8, 0xFA, 0xFC), t_track)
    draw_tracked(draw, tx, h * 0.581, sub, sub_font, (0xAE, 0xB9, 0xC8), s_track)
    return banner
def downscale(im, size):
    """逐级减半 + LANCZOS 降采样，保住细缝隙条带，避免超比例缩混叠。"""
    while im.width >= size * 4:                 # 每次只缩一半，薄条带不被抹平
        im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    return im.resize((size, size), Image.LANCZOS)


def export(dark_full, light_full, dark_stack, light_stack, out_dir):
    """降采样导出资产（幂等覆盖），清理旧名产物，并打印路径/像素/字节/ICO 尺寸清单。"""
    out_dir.mkdir(parents=True, exist_ok=True)
    for stale in ("notey.ico", "notey_light.ico"):      # 品牌更名：清理旧名产物
        old = out_dir / stale
        if old.exists():
            old.unlink()
            print(f"DEL  {old}")
    pngs = [
        ("logo_dark_512.png", downscale(dark_full, MAIN)),
        ("logo_light_512.png", downscale(light_full, MAIN)),
        ("tray_icon.png", downscale(dark_stack, TRAY)),
        ("tray_icon_light.png", downscale(light_stack, TRAY)),
    ]
    for name, im in pngs:
        path = out_dir / name
        im.save(path, format="PNG")
        print(f"PNG  {path}  {im.size[0]}x{im.size[1]}  {path.stat().st_size} B")

    # ICO：预生成各尺寸帧（同款降采样链）经 append_images 传入，16px 也干净
    for name, im in (("vin-mica.ico", pngs[0][1]), ("vin-mica-light.ico", pngs[1][1])):
        frames = [downscale(im, s[0]) for s in ICO_SIZES]
        path = out_dir / name
        im.save(path, format="ICO", sizes=ICO_SIZES, append_images=frames)
        with Image.open(path) as ico:
            sizes = sorted(ico.ico.sizes())
        print(f"ICO  {path}  {path.stat().st_size} B  sizes={sizes}")


def main():
    """主流程：双主题超采样合成 → PNG / ICO / 横幅 导出。"""
    dark_full, dark_stack = build(SUP, "dark")
    light_full, light_stack = build(SUP, "light")
    export(dark_full, light_full, dark_stack, light_stack, OUT_DIR)

    banner = draw_banner(downscale(dark_full, MAIN))    # 横幅复用深底款 Logo
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    path = DOCS_DIR / "banner.png"
    banner.save(path, format="PNG")
    print(f"PNG  {path}  {banner.size[0]}x{banner.size[1]}  {path.stat().st_size} B")


if __name__ == "__main__":
    main()
