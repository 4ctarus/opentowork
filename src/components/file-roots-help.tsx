import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { fileRootsCommand } from '@/lib/browse/file-roots'

/** How to let browse upload the files of the workspace's applications folder. */
export function FileRootsHelp({
  directory,
  retry = false,
}: {
  directory: string
  /** After a refused upload: says to ask the agent again. */
  retry?: boolean
}) {
  const { shell, command } = fileRootsCommand(directory)
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-2">
      <p className="wrap-break-word">
        {shell === 'powershell'
          ? i18n.t('browser.fileRoots.powershell')
          : i18n.t('browser.fileRoots.posix')}
      </p>
      <Command>{command}</Command>
      {retry && <p>{i18n.t('browser.fileRoots.retry')}</p>}
    </div>
  )
}
