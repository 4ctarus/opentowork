import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { Notice } from '@/components/notice'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ChatModels, ModelInfo, ModelRef } from '@/lib/opencode/client'
import { sameModel } from '@/lib/opencode/client'
import { mainModelItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

/** Select values are strings: "<providerID>/<model id>". A provider ID never contains "/", a model ID may. */
const DEFAULT_VALUE = 'default'

function modelKey(model: Pick<ModelRef, 'providerID' | 'id'>): string {
  return `${model.providerID}/${model.id}`
}

function groupByProvider(models: ModelInfo[]): Map<string, ModelInfo[]> {
  const groups = new Map<string, ModelInfo[]>()
  for (const model of models)
    groups.set(model.providerID, [...(groups.get(model.providerID) ?? []), model])
  return groups
}

export function ModelPicker({ data, onRetry }: { data: ChatModels; onRetry: () => void }) {
  const chosen = useStorageItem(mainModelItem)
  const { models, defaultModel } = data

  if (models.length === 0) {
    return (
      <Notice>
        <p>{i18n.t('models.none')}</p>
        <Command>opencode auth</Command>
        <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
          {i18n.t('connected.retry')}
        </Button>
      </Notice>
    )
  }

  const defaultInfo = defaultModel
    ? models.find((model) => sameModel(model, defaultModel))
    : undefined
  const defaultLabel = defaultInfo
    ? i18n.t('models.default', [defaultInfo.name])
    : i18n.t('models.defaultUnavailable')
  // A stored choice the providers no longer offer falls back to opencode's default.
  const current =
    chosen && models.some((model) => sameModel(model, chosen)) ? modelKey(chosen) : DEFAULT_VALUE
  const labels: Record<string, string> = { [DEFAULT_VALUE]: defaultLabel }
  for (const model of models) labels[modelKey(model)] = model.name

  function choose(value: string | null) {
    const model =
      value === null || value === DEFAULT_VALUE
        ? undefined
        : models.find((m) => modelKey(m) === value)
    void mainModelItem.setValue(model ? { providerID: model.providerID, id: model.id } : null)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="main-model">{i18n.t('models.label')}</Label>
      <Select items={labels} value={chosen === undefined ? null : current} onValueChange={choose}>
        <SelectTrigger id="main-model" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value={DEFAULT_VALUE}>{defaultLabel}</SelectItem>
          </SelectGroup>
          {[...groupByProvider(models)].map(([providerID, providerModels]) => (
            <SelectGroup key={providerID}>
              <SelectLabel>{providerID}</SelectLabel>
              {providerModels.map((model) => (
                <SelectItem key={modelKey(model)} value={modelKey(model)}>
                  {model.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{i18n.t('models.hint')}</p>
    </div>
  )
}
