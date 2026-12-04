import type { ComponentProps } from 'react'
import { defaultRehypePlugins, Streamdown } from 'streamdown'

import { i18n } from '#i18n'
import { cn } from '@/lib/utils'

type Pluggable = NonNullable<ComponentProps<typeof Streamdown>['rehypePlugins']>[number]

const { raw: _raw, harden: hardenEntry, ...others } = defaultRehypePlugins
const [harden] = hardenEntry as [Pluggable, unknown]

/**
 * Raw HTML is dropped, images are blocked, and links keep only safe protocols (web, mail; never `javascript:`, `data:`
 * or `file:`) and ask before opening: the model may write what a web page told it to, and an image would send data
 * to any address on its own. A blocked link or image leaves its text.
 */
const rehypePlugins: Pluggable[] = [
  ...Object.values(others),
  [
    harden,
    {
      allowedImagePrefixes: [],
      allowDataImages: false,
      allowedLinkPrefixes: ['*'],
      linkBlockPolicy: 'text-only',
      imageBlockPolicy: 'text-only',
    },
  ] as Pluggable,
]

function translations() {
  return {
    close: i18n.t('markdown.close'),
    copied: i18n.t('markdown.copied'),
    copyLink: i18n.t('markdown.copyLink'),
    externalLinkWarning: i18n.t('markdown.externalLinkWarning'),
    openExternalLink: i18n.t('markdown.openExternalLink'),
    openLink: i18n.t('markdown.openLink'),
    imageNotAvailable: i18n.t('markdown.imageNotAvailable'),
  }
}

/** Markdown from the model, rendered as it streams. */
export function Markdown({ className, ...props }: ComponentProps<typeof Streamdown>) {
  return (
    <Streamdown
      className={cn('size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0', className)}
      controls={false}
      rehypePlugins={rehypePlugins}
      skipHtml
      translations={translations()}
      {...props}
    />
  )
}
