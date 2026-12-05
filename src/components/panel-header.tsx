import { type ReactNode, useState } from 'react'

import { i18n } from '#i18n'
import {
  Add,
  Document,
  Icon,
  type LimeIcon,
  RecentlyViewed,
  Settings,
} from '@/components/lime/icon'
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from '@/components/lime/ui/sheet'
import { Toolbar, ToolbarButton } from '@/components/lime/ui/toolbar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/lime/ui/tooltip'

export type PanelSheet = 'history' | 'documents' | 'settings'

function ToolbarIconButton({
  icon,
  label,
  onClick,
}: {
  icon: LimeIcon
  label: string
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ToolbarButton aria-label={label} className="px-0" onClick={onClick}>
            <Icon icon={icon} />
          </ToolbarButton>
        }
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

/** Only sheets given content get a button; Settings is given once connected. */
export function PanelHeader({
  title,
  description,
  onNewChat,
  sheet,
  onSheetChange,
  history,
  documents,
  settings,
}: {
  title: string
  description?: string
  /** Given when the history, and its New chat button, are in a sheet. */
  onNewChat?: () => void
  sheet: PanelSheet | null
  onSheetChange: (sheet: PanelSheet | null) => void
  history?: ReactNode
  documents?: ReactNode
  settings?: ReactNode
}) {
  const sheets = {
    history: { title: i18n.t('history.title'), icon: RecentlyViewed, content: history },
    documents: { title: i18n.t('documents.title'), icon: Document, content: documents },
    settings: { title: i18n.t('settings.title'), icon: Settings, content: settings },
  }
  const available = (Object.keys(sheets) as PanelSheet[]).filter((name) => sheets[name].content)
  // The sheet keeps its content while it closes.
  const [shown, setShown] = useState<PanelSheet>('settings')
  if (sheet && sheet !== shown) setShown(sheet)
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base leading-tight font-semibold">{title}</h1>
        {description && <p className="truncate text-sm text-fg-2">{description}</p>}
      </div>
      {(onNewChat || available.length > 0) && (
        <Toolbar aria-label={i18n.t('toolbar.label')}>
          {onNewChat && (
            <ToolbarIconButton icon={Add} label={i18n.t('chat.newChat')} onClick={onNewChat} />
          )}
          {available.map((name) => (
            <ToolbarIconButton
              key={name}
              icon={sheets[name].icon}
              label={sheets[name].title}
              onClick={() => onSheetChange(name)}
            />
          ))}
        </Toolbar>
      )}
      <Sheet
        open={sheet !== null}
        onOpenChange={(open) => {
          if (!open) onSheetChange(null)
        }}
      >
        <SheetContent>
          <SheetHeader closeLabel={i18n.t('common.close')}>
            <SheetTitle>{sheets[shown].title}</SheetTitle>
          </SheetHeader>
          <SheetBody className="pb-6">{sheets[shown].content}</SheetBody>
        </SheetContent>
      </Sheet>
    </header>
  )
}
