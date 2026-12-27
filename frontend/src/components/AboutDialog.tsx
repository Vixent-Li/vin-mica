'use client'

/**
 * 关于窗口（docs/about-template.md，2026-12-28 家族模板）。
 * 字段顺序、开发者信息、家族落款按模板执行；文案走 t()，品牌名/协议名除外。
 */
import { useI18n } from '@/lib/i18n'
import Logo from './Logo'

interface AboutDialogProps {
  onClose: () => void
}

export const APP_VERSION = 'Beta 0.1.1' // i18n-exempt 版本号（与 manifest 数字版本 0.1.0 同步）

function InfoRow(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-4">
      <dt className="w-[88px] shrink-0 text-t5 text-ink-soft">{props.label}</dt>
      <dd className={`m-0 min-w-0 flex-1 text-t5 text-ink ${props.mono ? 'font-mono' : ''}`}>{props.value}</dd>
    </div>
  )
}

export default function AboutDialog({ onClose }: AboutDialogProps) {
  const { t } = useI18n()

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-scrim backdrop-blur-[10px]" onClick={onClose} />
      <div
        className="glass-surface glass-edge-liquid fixed left-1/2 top-1/2 z-[71] flex w-[min(460px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-bento border border-line p-6 shadow-[var(--shadow-soft)]"
        role="dialog"
        aria-modal="true"
        aria-label={t('about.title')}
      >
        {/* 品牌行 */}
        <div className="flex flex-col gap-2">
          <Logo size="lg" badge={null} />
          <p className="text-t5 text-ink-soft">{t('about.tagline')}</p>
        </div>

        <div className="border-t border-line" />

        {/* 信息表 */}
        <dl className="m-0 flex flex-col gap-2.5">
          <InfoRow label={t('about.version')} value={APP_VERSION} mono />
          <InfoRow label={t('about.copyright')} value="© 2026 VINLAB" mono />
          <InfoRow label={t('about.developer')} value="VINLAB" />
          <InfoRow label={t('about.github')} value="github.com/Vixent-Li" mono />
          <InfoRow label={t('about.email')} value="vinerjason@qq.com" mono />
          <InfoRow label={t('about.license')} value="MIT License" mono />
          <InfoRow label={t('about.thanks')} value="Python · PyWebView · FastAPI · Noto Sans SC · Roboto Mono" />
          <InfoRow label={t('about.dataSafety')} value={t('about.dataSafetyValue')} />
        </dl>

        <div className="border-t border-line" />

        {/* 家族落款 + 关闭 */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-t5 text-faint">{t('about.builtOn')}</p>
          <button type="button" className="chip-btn px-3.5 py-[7px] text-t5 font-semibold" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
    </>
  )
}
