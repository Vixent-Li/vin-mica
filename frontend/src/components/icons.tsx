/** 本地内联 SVG 图标（零 CDN、零图标库，元指令 4.1）。 */

interface IconProps {
  size?: number
  className?: string
}

function strokeProps(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  }
}

export function IconSun({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
    </svg>
  )
}

export function IconMoon({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.2 8.2 0 1 0 20 14.5Z" />
    </svg>
  )
}

export function IconPin({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M9 3.5h6l-.8 5.2 3.3 3.3H6.5l3.3-3.3L9 3.5Z" />
      <path d="M12 12v8.5" />
    </svg>
  )
}

export function IconMinus({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M6 12h12" />
    </svg>
  )
}

export function IconChevronLeft({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M14.5 6 8.5 12l6 6" />
    </svg>
  )
}

export function IconChevronRight({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M9.5 6l6 6-6 6" />
    </svg>
  )
}

export function IconChevronsLeft({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M11 6.5 5.5 12l5.5 5.5M18.5 6.5 13 12l5.5 5.5" />
    </svg>
  )
}

export function IconChevronsRight({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M13 6.5 18.5 12 13 17.5M5.5 6.5 11 12l-5.5 5.5" />
    </svg>
  )
}

export function IconClock({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

export function IconPlus({ size = 15, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M12 6v12M6 12h12" />
    </svg>
  )
}

export function IconTrash({ size = 15, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M4.5 7h15M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" />
    </svg>
  )
}

export function IconExport({ size = 15, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M12 4v10M8 10.5l4 4 4-4M5 18.5h14" />
    </svg>
  )
}

export function IconExit({ size = 15, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M14 6V4.5H5.5v15H14V18M10 12h9.5M16.5 9l3 3-3 3" />
    </svg>
  )
}

export function IconSettings({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6M17.9 17.9l-1.6-1.6M7.7 7.7 6.1 6.1" />
    </svg>
  )
}

export function IconLayoutSingle({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <rect x="4.5" y="5" width="15" height="5" rx="1.6" />
      <rect x="4.5" y="13" width="15" height="5" rx="1.6" />
    </svg>
  )
}

export function IconLayoutDual({ size = 18, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <rect x="4" y="5" width="7" height="13" rx="1.6" />
      <rect x="13" y="5" width="7" height="13" rx="1.6" />
    </svg>
  )
}

export function IconMinimize({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M6 12h12" />
    </svg>
  )
}

export function IconMaximize({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <rect x="6" y="6" width="12" height="12" rx="1.8" />
    </svg>
  )
}

export function IconRestore({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <rect x="6.5" y="9" width="8.5" height="8.5" rx="1.6" />
      <path d="M9.5 6.5h8.5v8.5" />
    </svg>
  )
}

export function IconClose({ size = 16, className }: IconProps) {
  return (
    <svg {...strokeProps(size, className)}>
      <path d="M7 7l10 10M17 7 7 17" />
    </svg>
  )
}
