import { useEffect, useRef, type CSSProperties } from 'react'
import {
  createApp,
  type App,
  type Component,
  type ComponentPublicInstance,
} from 'vue'

import i18n from '@/services/i18n'
import {
  setupElementPlus,
  updateElementPlusLocale,
} from '@/vue/plugins/element-plus'

type VueIslandProps = {
  component: Component
  /** Props forwarded to the Vue root component. */
  props?: Record<string, unknown>
  className?: string
  style?: CSSProperties
}

/**
 * Mounts a Vue 3 component inside React. Used for gradual migration:
 * React owns the shell/router; new pages can be Vue SFCs.
 */
export function VueIsland({
  component,
  props,
  className,
  style,
}: VueIslandProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<App<Element> | null>(null)
  const instanceRef = useRef<ComponentPublicInstance | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props

  useEffect(() => {
    const el = hostRef.current
    if (!el) return

    const app = createApp(component, propsRef.current ?? {})
    setupElementPlus(app, i18n.language)
    instanceRef.current = app.mount(el) as ComponentPublicInstance
    appRef.current = app

    const onLanguageChanged = (language: string) => {
      updateElementPlusLocale(app, language)
    }
    i18n.on('languageChanged', onLanguageChanged)

    return () => {
      i18n.off('languageChanged', onLanguageChanged)
      app.unmount()
      appRef.current = null
      instanceRef.current = null
      el.replaceChildren()
    }
  }, [component])

  useEffect(() => {
    const instance = instanceRef.current as
      | (ComponentPublicInstance & Record<string, unknown>)
      | null
    if (!instance || !props) return
    for (const [key, value] of Object.entries(props)) {
      instance[key] = value
    }
  }, [props])

  return <div ref={hostRef} className={className} style={style} />
}
