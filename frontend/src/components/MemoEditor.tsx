'use client'

/** 自由灵感与细节备注：多行自适应，停顿 300ms 自动静默保存。 */
import { useEffect, useRef, useState } from 'react'

import { useI18n } from '@/lib/i18n'

const AUTOSAVE_DELAY = 300
const SAVED_HINT_MS = 1500

interface MemoEditorProps {
  value: string
  onSave: (value: string) => void | Promise<void>
}

export default function MemoEditor({ value, onSave }: MemoEditorProps) {
  const { t } = useI18n()
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const latest = useRef(value)
  const timer = useRef<number | null>(null)
  const hintTimer = useRef<number | null>(null)

  useEffect(() => {
    latest.current = value
    setText(value)
  }, [value])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
      if (hintTimer.current) window.clearTimeout(hintTimer.current)
    },
    [],
  )

  const schedule = (next: string) => {
    setText(next)
    latest.current = next
    setSaved(false)
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void Promise.resolve(onSave(latest.current)).then(() => {
        setSaved(true)
        if (hintTimer.current) window.clearTimeout(hintTimer.current)
        hintTimer.current = window.setTimeout(() => setSaved(false), SAVED_HINT_MS)
      })
    }, AUTOSAVE_DELAY)
  }

  return (
    <div className="memo-quote py-2">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">MEMO</div>
        <div
          className={`text-t5 font-semibold text-accent transition-opacity duration-soft ease-soft ${
            saved ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {t('memo.saved')}
        </div>
      </div>

      <textarea
        ref={textareaRef}
        value={text}
        onChange={(event) => schedule(event.target.value)}
        rows={2}
        placeholder={t('memo.placeholder')}
        className="w-full resize-none bg-transparent px-1 py-1 text-t4 font-normal leading-6 text-ink outline-hidden placeholder:text-ink-soft"
      />
    </div>
  )
}
