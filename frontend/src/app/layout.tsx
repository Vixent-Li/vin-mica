import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import MicroInteractions from '@/components/MicroInteractions'
import QueryProvider from '@/components/QueryProvider'
import { ToastProvider } from '@/components/Toast'
import { I18nProvider } from '@/lib/i18n'
import '@/styles/pack.css'
import '@/styles/theme.css'
import '@/styles/globals.css'

export const metadata: Metadata = {
  title: 'VIN-Mica · 便签与明日计划', // i18n-exempt 构建期元数据
  description: '一款本地优先的便签与明日计划应用，轻量、离线、可自定义。', // i18n-exempt 构建期元数据
}

/**
 * 主题引导脚本：首帧渲染前恢复上次主题（模式 + 配色，localStorage 缓存）。
 * 避免刷新后闪白/闪色；运行时再由 get_themes/get_settings 校准。
 */
const THEME_BOOTSTRAP = `(function(){try{var r=window.localStorage.getItem('vin-mica-theme-profile');if(!r)return;var p=JSON.parse(r),e=document.documentElement;if(p.mode)e.setAttribute('data-theme',p.mode);if(p.paletteId)e.setAttribute('data-palette',p.paletteId);var v=p.vars||{};for(var k in v){e.style.setProperty(k,v[k]);}}catch(x){}})();`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" data-style="vin-mica-glass" data-theme="light" suppressHydrationWarning>
      <body className="font-sans text-ink antialiased">
        {/* 核心字体：Google 原生切片 woff2 全量离线（315 片，零外链，见 docs/universal-standards.md §1） */}
        <link rel="stylesheet" href="/fonts/fonts.css" precedence="vinlab-fonts" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <MicroInteractions />
        <QueryProvider>
          <I18nProvider>
            <ToastProvider>{children}</ToastProvider>
          </I18nProvider>
        </QueryProvider>
      </body>
    </html>
  )
}
