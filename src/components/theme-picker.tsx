import { useId } from 'react'

import { i18n } from '#i18n'
import { Radio, RadioGroup } from '@/components/lime/ui/radio'
import { type ThemeChoice, themeItem } from '@/lib/theme'
import { useStorageItem } from '@/lib/use-storage-item'

const CHOICES: ThemeChoice[] = ['system', 'light', 'dark']

export function ThemePicker() {
  const id = useId()
  const theme = useStorageItem(themeItem)
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-base font-semibold">
        {i18n.t('theme.title')}
      </h2>
      {theme && (
        <RadioGroup
          value={theme}
          onValueChange={(value) => void themeItem.setValue(value as ThemeChoice)}
          aria-labelledby={id}
        >
          {CHOICES.map((choice) => (
            <label key={choice} className="flex items-center gap-3 text-sm">
              <Radio value={choice} />
              {i18n.t(`theme.choices.${choice}`)}
            </label>
          ))}
        </RadioGroup>
      )}
    </section>
  )
}
