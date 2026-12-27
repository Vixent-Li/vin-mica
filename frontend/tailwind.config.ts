import type { Config } from 'tailwindcss'

/**
 * Bento 禅意 Mono · 设计令牌契约
 * 颜色全部映射到 CSS 变量（见 src/styles/globals.css 的双主题色板），
 * 由子任务（元指令 2）扩展完整色板与微交互缓动样式表。
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--color-bg)',
        surface: {
          DEFAULT: 'var(--color-surface)',
          2: 'var(--color-surface-2)',
        },
        ink: {
          DEFAULT: 'var(--color-ink)',
          soft: 'var(--color-ink-soft)',
        },
        line: 'var(--color-line)',
        accent: {
          DEFAULT: 'var(--color-accent)',
          soft: 'var(--color-accent-soft)',
        },
        danger: 'var(--color-danger)',
        ok: 'var(--color-ok)',
        warn: 'var(--color-warn)',
        stop: 'var(--color-stop)',
        error: 'var(--color-error)',
        scrim: 'var(--color-scrim)',
      },
      borderRadius: {
        // 元指令 4.2：柔和圆角 14px~18px，胶囊角标
        bento: 'var(--radius-bento)',
        chip: 'var(--radius-chip)',
      },
      transitionTimingFunction: {
        soft: 'var(--ease-soft)',
        jelly: 'var(--ease-jelly)',
        bounce: 'var(--ease-bounce)',
      },
      transitionDuration: {
        soft: 'var(--duration-soft)',
      },
      fontFamily: {
        sans: ['"Noto Sans SC"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Roboto Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      screens: {
        // 非对称双栏 Bento 工作台断点（宽屏 / 标准视图自适应，贴纸模式单列）
        wide: '900px',
      },
      spacing: {
        // 间距标尺 4/8/12/16/24/32px：rem × --space-scale（叠加字号缩放与密度三档）
        0.5: 'calc(0.125rem * var(--space-scale, 1))',
        1: 'calc(0.25rem * var(--space-scale, 1))',
        1.5: 'calc(0.375rem * var(--space-scale, 1))',
        2: 'calc(0.5rem * var(--space-scale, 1))',
        2.5: 'calc(0.625rem * var(--space-scale, 1))',
        3: 'calc(0.75rem * var(--space-scale, 1))',
        3.5: 'calc(0.875rem * var(--space-scale, 1))',
        4: 'calc(1rem * var(--space-scale, 1))',
        5: 'calc(1.25rem * var(--space-scale, 1))',
        6: 'calc(1.5rem * var(--space-scale, 1))',
        8: 'calc(2rem * var(--space-scale, 1))',
        10: 'calc(2.5rem * var(--space-scale, 1))',
        12: 'calc(3rem * var(--space-scale, 1))',
      },
      fontSize: {
        // 5 级字阶（px 为 fontScale=1 时基准；叠加 --font-scale 全局缩放；L1 地板 ≥15px）
        t1: ['2.625rem', { lineHeight: '1.08' }], // 42px 主视觉日期大字 / Bold 700
        t2: ['1.375rem', { lineHeight: '1.3' }], // 22px 品牌标识 / 重点项目标题 / Bold 700
        t3: ['1.125rem', { lineHeight: '1.45' }], // 18px 常规项目卡片标题 / SemiBold 600
        t4: ['1rem', { lineHeight: '1.65' }], // 16px 子步骤/输入/备注正文
        t5: ['0.9375rem', { lineHeight: '1.45' }], // 15px 分类胶囊/辅助角标（L1 字号地板，2026-12-27 升格）
      },
    },
  },
  plugins: [],
}

export default config
