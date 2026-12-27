import { ref } from 'vue'

import i18n from '@/services/i18n'

/** Bumps on every i18next `languageChanged` so Vue computeds/templates re-run `t()`. */
export const vueI18nLocaleVersion = ref(0)

let subscribed = false

const bumpVueI18nLocale = () => {
  vueI18nLocaleVersion.value += 1
}

const ensureVueI18nSubscription = () => {
  if (subscribed) return
  subscribed = true
  bumpVueI18nLocale()
  i18n.on('languageChanged', bumpVueI18nLocale)
}

export type VueTranslateOptions = Record<string, unknown>

/** Reactive `t()` for Vue SFCs: reads {@link vueI18nLocaleVersion} so computeds invalidate on language change. */
export function createVueT() {
  ensureVueI18nSubscription()

  const t = (key: string, options?: VueTranslateOptions) => {
    void vueI18nLocaleVersion.value
    return i18n.t(key as never, options) as string
  }

  return t
}
