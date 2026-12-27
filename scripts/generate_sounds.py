#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""VIN-Mica Phase 8 闹钟体系：离线生成 3 款舒缓闹铃音效（无损 WAV）。

听感目标：「舒缓但能提醒到人」——多泛音加法合成 + 各泛音独立衰减 + 微调制，
避免纯正弦的廉价感；不做低频轰鸣、不刺耳；起止均加防爆音淡入/淡出。

约束：Python 3.10+，仅标准库（math/struct/wave/random/array；os 仅用于建目录）。
幂等：随机全部使用固定种子，重复运行产出逐字节一致。
"""
import array
import math
import os
import random
import struct
import wave

SR = 44100                      # 采样率
CHANNELS = 1                    # 单声道
SAMPLE_WIDTH = 2                # 16-bit
PEAK = 0.5                      # 归一化峰值（约 -6 dBFS）
OUT_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend", "assets", "sounds"
)


# ---------------------------------------------------------------- 基础工具
def smoothstep(x):
    """平滑 S 曲线（0→1），用于慢起音，避免起音棱角。"""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    return x * x * (3.0 - 2.0 * x)


def apply_fades(samples, fade_in_s, fade_out_s):
    """整体升余弦淡入/淡出，防止起止瞬间爆音（click）。"""
    n = len(samples)
    n_in = max(1, int(fade_in_s * SR))
    n_out = max(1, int(fade_out_s * SR))
    for i in range(min(n_in, n)):
        samples[i] *= 0.5 - 0.5 * math.cos(math.pi * i / n_in)
    for i in range(min(n_out, n)):
        samples[n - 1 - i] *= 0.5 - 0.5 * math.cos(math.pi * i / n_out)
    return samples


def normalize(samples, peak=PEAK):
    """整体归一化到目标峰值（约 -6 dBFS）。"""
    cur = max(abs(s) for s in samples) if samples else 0.0
    if cur <= 0.0:
        return samples
    gain = peak / cur
    for i in range(len(samples)):
        samples[i] *= gain
    return samples


def lowpass(samples, cutoff_hz):
    """一阶低通：柔化噪声瞬态（木槌/毡槌触感），去掉毛刺。"""
    a = math.exp(-2.0 * math.pi * cutoff_hz / SR)
    y = 0.0
    for i in range(len(samples)):
        y = (1.0 - a) * samples[i] + a * y
        samples[i] = y
    return samples


def noise_burst(dur_s, decay_s, seed):
    """固定种子的短噪声爆发（敲击触感用），指数衰减。"""
    rnd = random.Random(seed)
    n = int(dur_s * SR)
    out = [0.0] * n
    for i in range(n):
        out[i] = rnd.uniform(-1.0, 1.0) * math.exp(-(i / SR) / decay_s)
    return out


def mix_into(dest, src, offset_s, gain=1.0):
    """把音符缓冲按秒偏移叠加到总缓冲（支持轻微交叠）。"""
    off = int(offset_s * SR)
    for i, s in enumerate(src):
        j = off + i
        if 0 <= j < len(dest):
            dest[j] += s * gain


def write_wav(path, samples):
    """把 [-1,1] 浮点样本写成 44100Hz / 16-bit / 单声道 WAV（幂等覆盖）。"""
    # Windows x86-64 为小端序，与 WAV 字节序一致，无需 byteswap
    ints = array.array(
        "h", (max(-32767, min(32767, int(round(s * 32767.0)))) for s in samples)
    )
    with wave.open(path, "wb") as w:
        w.setnchannels(CHANNELS)
        w.setsampwidth(SAMPLE_WIDTH)
        w.setframerate(SR)
        w.writeframes(ints.tobytes())


# ------------------------------------------------------------ 加法合成核心
def synth_note(freq, dur_s, partials, attack_s, decay_s,
               tremolo_hz=0.0, tremolo_depth=0.0):
    """合成单个音符：多泛音加法 + 独立指数衰减 + 可选慢颤音。

    partials: [(频率倍率, 相对幅度, 衰减时间倍率), ...]
    高泛音衰减更快 → 「泛音随时间依次消散」的自然层次感。
    """
    n = int(dur_s * SR)
    buf = [0.0] * n
    for ratio, amp, dec_mul in partials:
        tau = decay_s * dec_mul
        w = 2.0 * math.pi * freq * ratio / SR
        for i in range(n):
            buf[i] += amp * math.exp(-(i / SR) / tau) * math.sin(w * i)
    n_att = max(1, int(attack_s * SR))
    for i in range(n):
        if i < n_att:                       # 慢起音：平滑爬升
            buf[i] *= smoothstep(i / n_att)
        if tremolo_hz > 0.0:                # 极缓颤音：振幅调制
            buf[i] *= 1.0 + tremolo_depth * math.sin(
                2.0 * math.pi * tremolo_hz * (i / SR)
            )
    return buf


# ------------------------------------------------------------- 1 晨间颂钵
def make_morning_bowl():
    """晨间颂钵 ~4s：196Hz 基频 + 非谐波泛音，慢起音 + 长衰减 + 极缓颤音。"""
    dur = 4.0
    # (倍率, 幅度, 衰减倍率)：2.7x/5.4x 非谐波泛音是颂钵金属味的关键
    partials = [
        (1.0, 1.00, 1.00),   # 基频 196Hz，最持久
        (2.7, 0.42, 0.62),   # 非谐波泛音，先于基频消散
        (5.4, 0.20, 0.38),
        (8.1, 0.09, 0.22),
    ]
    buf = synth_note(196.0, dur, partials,
                     attack_s=0.12, decay_s=1.9,      # 120ms 慢起音
                     tremolo_hz=0.7, tremolo_depth=0.12)  # 0.7Hz 极缓颤音
    # 毡槌轻触感：极短低通噪声，柔到几乎只剩"垫"的一层
    mallet = lowpass(noise_burst(0.05, 0.012, seed=101), 1200.0)
    mix_into(buf, mallet, 0.0, gain=0.06)
    return normalize(apply_fades(buf, 0.05, 0.40))


# ------------------------------------------------------------- 2 柔音木琴
def make_soft_marimba():
    """柔音木琴 ~2.5s：C5→E5→G5 轻柔上行动机，快起音 + 指数衰减 + 木质触感。"""
    dur = 2.5
    buf = [0.0] * int(dur * SR)
    notes = [(523.25, 0.00), (659.25, 0.80), (783.99, 1.60)]  # C5/E5/G5
    partials = [
        (1.0, 1.00, 1.00),   # 主音
        (4.0, 0.28, 0.42),   # 木琴典型 4x 泛音
        (10.0, 0.10, 0.20),  # 10x 泛音，快速消失
    ]
    for k, (freq, offset) in enumerate(notes):
        note = synth_note(freq, 1.35, partials,
                          attack_s=0.015, decay_s=0.55)   # 15ms 快起音
        mix_into(buf, note, offset, gain=0.95)
        # 木槌触感：短噪声瞬态，低通后混入，制造"木质"而非纯电子感
        wood = lowpass(noise_burst(0.06, 0.014, seed=201 + k), 2200.0)
        mix_into(buf, wood, offset, gain=0.10)
    return normalize(apply_fades(buf, 0.03, 0.35))       # 整体包络柔和


# ------------------------------------------------------------- 3 轻柔风铃
def make_gentle_chimes():
    """轻柔风铃 ~4s：6 个高频钟声，固定种子随机触发/失谐，长衰减交叠。"""
    dur = 4.0
    buf = [0.0] * int(dur * SR)
    rnd = random.Random(20260607)                 # 固定种子 → 幂等
    pool = [1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0, 3135.96]  # 1.2k~3.2k
    freqs = rnd.sample(pool, 6)
    triggers = sorted(rnd.uniform(0.08, 2.10) for _ in range(6))
    partials = [
        (1.0, 1.00, 1.00),   # 钟声基音
        (2.74, 0.42, 0.58),  # 非谐波泛音，长衰减
        (5.20, 0.15, 0.32),
    ]
    for freq, offset in zip(freqs, triggers):
        detuned = freq * (1.0 + rnd.uniform(-0.006, 0.006))  # 轻微失谐
        decay = rnd.uniform(1.05, 1.65)                      # 各自长衰减
        chime = synth_note(detuned, 2.4, partials,
                           attack_s=0.008, decay_s=decay)
        mix_into(buf, chime, offset, gain=rnd.uniform(0.55, 1.0))
    return normalize(apply_fades(buf, 0.20, 0.50))   # 200ms 淡入 / 500ms 淡出


# ------------------------------------------------------------------ 主流程
def verify(path):
    """wave 读回自检：采样率 / 时长 / 峰值 / 字节数。"""
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        n = w.getnframes()
        width = w.getsampwidth()
        ch = w.getnchannels()
        vals = struct.unpack("<%dh" % n, w.readframes(n))
    peak = max(abs(v) for v in vals) / 32767.0
    return sr, ch, width, n / sr, peak, os.path.getsize(path)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    jobs = [
        ("morning-bowl.wav", make_morning_bowl),
        ("soft-marimba.wav", make_soft_marimba),
        ("gentle-chimes.wav", make_gentle_chimes),
    ]
    print("VIN-Mica 离线闹铃音效（44100Hz / 16-bit / 单声道）")
    for name, builder in jobs:
        path = os.path.join(OUT_DIR, name)
        write_wav(path, builder())
        sr, ch, width, dur, peak, size = verify(path)
        dbfs = 20.0 * math.log10(peak) if peak > 0 else float("-inf")
        print(f"  {name}")
        print(f"    路径   : {path}")
        print(f"    校验   : {sr}Hz / {width * 8}bit / {ch}ch / {dur:.3f}s")
        print(f"    峰值   : {peak:.4f} ({dbfs:.1f} dBFS)   字节: {size}")


if __name__ == "__main__":
    main()
