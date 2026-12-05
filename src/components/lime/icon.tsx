import type { CarbonIconType } from '@carbon/icons-react'

import { cn } from './lib/utils'

// The Carbon icons the panel uses. Add one here before using it.
export {
  Add,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Checkmark,
  CheckmarkFilled,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDash,
  Close,
  Cursor_1,
  Document,
  DocumentImport,
  Download,
  Edit,
  ErrorFilled,
  Globe,
  Help,
  Idea,
  Information,
  Keyboard,
  Locked,
  MagicWand,
  Misuse,
  Move,
  Popup,
  RecentlyViewed,
  Renew,
  Settings,
  TaskView,
  Time,
  Upload,
  Warning,
  WarningFilled,
} from '@carbon/icons-react'

export type LimeIcon = CarbonIconType

type IconProps = Omit<React.ComponentProps<CarbonIconType>, 'size'> & {
  icon: LimeIcon
  size?: 12 | 16 | 20 | 24 | 32
  label?: string
}

export function Icon({ icon: Glyph, size = 16, label, className, ...props }: IconProps) {
  return (
    <Glyph
      size={size}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      className={cn('shrink-0', className)}
      {...props}
    />
  )
}
