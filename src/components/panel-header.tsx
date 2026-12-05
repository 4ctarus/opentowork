import { type ReactNode, useState } from 'react'

import { i18n } from '#i18n'
import {
  ArrowLeft,
  Document,
  Icon,
  type LimeIcon,
  RecentlyViewed,
  Settings,
} from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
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
  back,
  sheet,
  onSheetChange,
  history,
  documents,
  settings,
}: {
  title: string
  description?: string
  back?: { label: string; onClick: () => void }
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
      {back && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="-ms-2"
                aria-label={back.label}
                onClick={back.onClick}
              >
                <Icon icon={ArrowLeft} />
              </Button>
            }
          />
          <TooltipContent side="bottom">{back.label}</TooltipContent>
        </Tooltip>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base leading-tight font-semibold">{title}</h1>
        {description && <p className="truncate text-sm text-fg-2">{description}</p>}
      </div>
      {available.length > 0 && (
        <Toolbar aria-label={i18n.t('toolbar.label')}>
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
