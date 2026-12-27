import { getCurrentWindow } from '@tauri-apps/api/window'

import {
  getCoreStartupError,
  takeServiceFallbackNotice,
  takeServiceOwnerNotice,
  takeServiceRepairNotice,
} from '@/services/cmds'
import { hideNotice, showNotice } from '@/services/notice-service'

type NavigateFunction = (path: string, options?: any) => void
type TranslateFunction = (
  key: string,
  options?: Record<string, unknown>,
) => string

const AUTO_SWITCH_REASON_I18N: Record<string, string> = {
  kept_already_best: 'proxies.page.autoSwitch.reasons.already_best',
  kept_below_threshold: 'proxies.page.autoSwitch.reasons.below_threshold',
  skipped_no_valid_measurements:
    'proxies.page.autoSwitch.reasons.no_valid_measurements',
  skipped_direct_mode: 'proxies.page.autoSwitch.reasons.direct_mode',
  skipped_target_unavailable:
    'proxies.page.autoSwitch.reasons.target_unavailable',
  skipped_no_resolvable_nodes:
    'proxies.page.autoSwitch.reasons.no_resolvable_nodes',
  direct_mode: 'proxies.page.autoSwitch.reasons.direct_mode',
  target_unavailable: 'proxies.page.autoSwitch.reasons.target_unavailable',
  no_resolvable_nodes: 'proxies.page.autoSwitch.reasons.no_resolvable_nodes',
  failed_switch: 'proxies.page.autoSwitch.reasons.failed_switch',
  failed_measure: 'proxies.page.autoSwitch.reasons.failed_measure',
}

const resolveAutoSwitchReason = (
  reasonCode: string | undefined,
  t: TranslateFunction,
): string => {
  const unknown = t('proxies.page.autoSwitch.reasons.unknown')
  if (!reasonCode) return unknown

  const mapped = AUTO_SWITCH_REASON_I18N[reasonCode]
  if (mapped) return t(mapped)

  const stripped = reasonCode.replace(/^(kept|skipped|failed)_/, '')
  const candidate = `proxies.page.autoSwitch.reasons.${stripped}`
  const translated = t(candidate)
  if (translated !== candidate) return translated

  return unknown
}

const autoSwitchNoticeParams = (
  payload: Record<string, unknown>,
  t: TranslateFunction,
) => {
  const reasonCode =
    typeof payload.reason_code === 'string' ? payload.reason_code : undefined
  return {
    ...payload,
    reason: resolveAutoSwitchReason(reasonCode, t),
  }
}

let shownStartupError: string | null = null
let startupErrorReads = 0
let settledStartupErrorRead = 0
let shownOwnerNotice: number | null = null

export const forgetShownStartupError = () => {
  shownStartupError = null
  settledStartupErrorRead = ++startupErrorReads
}

export const handleNoticeMessage = (
  status: string,
  msg: string,
  t: TranslateFunction,
  navigate: NavigateFunction,
) => {
  const handlers: Record<string, () => void> = {
    'import_sub_url::ok': () => {
      // 空 msg 传入，我们不希望导致 后端-前端-后端 死循环，这里只做提醒。
      // 未来细分事件通知时，可以考虑传入订阅 ID 或其他标识符
      // navigate("/profile", { state: { current: msg } });
      navigate('/profile')
      showNotice.success(
        'shared.feedback.notifications.importSubscriptionSuccess',
      )
    },
    'import_sub_url::error': () => {
      navigate('/profile')
      showNotice.error(msg)
    },
    'set_config::error': () => showNotice.error(msg),
    'core_start::error': () => {
      const read = ++startupErrorReads
      void getCoreStartupError()
        .then(async (failure) => {
          if (read < settledStartupErrorRead) return
          settledStartupErrorRead = read
          if (!failure) {
            shownStartupError = null
            return
          }
          const window = getCurrentWindow()
          const [visible, minimized] = await Promise.all([
            window.isVisible(),
            window.isMinimized(),
          ])
          const shown = `${failure.kind}:${failure.detail}`
          if (
            read === settledStartupErrorRead &&
            visible &&
            !minimized &&
            shownStartupError !== shown
          ) {
            shownStartupError = shown
            showNotice.error(
              failure.kind === 'serviceCoreStopped'
                ? 'settings.feedback.errors.clash.serviceCoreStopped'
                : 'settings.feedback.errors.clash.startFailed',
              failure.detail,
            )
          }
        })
        .catch((error) => {
          console.error('Failed to read the pending core startup error', error)
        })
    },
    'service_core::app_data_not_owned': () => {
      void takeServiceOwnerNotice()
        .then((command) => {
          if (command) {
            if (shownOwnerNotice !== null) hideNotice(shownOwnerNotice)
            shownOwnerNotice = showNotice.warning(
              'settings.feedback.notifications.clashService.appDataNotOwned',
              { command },
              0,
            )
          }
        })
        .catch((error) => {
          console.error(
            'Failed to read the pending service owner notice',
            error,
          )
        })
    },
    'service_core::repair_required': () => {
      void takeServiceRepairNotice()
        .then((required) => {
          if (required) {
            showNotice.warning(
              'layout.components.serviceMigration.unavailableMessage',
              0,
            )
          }
        })
        .catch((error) => {
          console.error(
            'Failed to read the pending service repair notice',
            error,
          )
        })
    },
    'service_core::sidecar_fallback': () => {
      void takeServiceFallbackNotice()
        .then((required) => {
          if (required) {
            showNotice.warning(
              'settings.feedback.notifications.clashService.sidecarFallback',
              0,
            )
          }
        })
        .catch((error) => {
          console.error(
            'Failed to read the pending Sidecar fallback notice',
            error,
          )
        })
    },
    'tun_mode::auto_disabled': () =>
      showNotice.info(
        'settings.sections.system.notifications.tunMode.autoDisabled',
      ),
    'tun_mode::auto_disable_failed': () =>
      showNotice.error(
        'settings.sections.system.notifications.tunMode.autoDisableFailed',
      ),
    'app_restart::core_stop_failed': () =>
      showNotice.error(
        'layout.feedback.errors.restartCoreStopFailed',
        msg || undefined,
      ),
    'app_quit::core_stop_failed': () =>
      showNotice.error(
        'layout.feedback.errors.quitCoreStopFailed',
        msg || undefined,
      ),
    update_with_clash_proxy: () =>
      showNotice.success(
        'settings.feedback.notifications.updater.withClashProxySuccess',
        msg,
      ),
    update_failed_even_with_clash: () =>
      showNotice.error(
        'settings.feedback.notifications.updater.withClashProxyFailed',
        msg,
      ),
    'reactivate_profiles::error': () => showNotice.error(msg),
    update_failed: () => showNotice.error(msg),
    'config_validate::boot_error': () =>
      showNotice.error('shared.feedback.validation.config.bootFailed', msg),
    'config_validate::core_change': () =>
      showNotice.error(
        'shared.feedback.validation.config.coreChangeFailed',
        msg,
      ),
    'config_validate::error': () =>
      showNotice.error('shared.feedback.validation.config.failed', msg),
    'config_validate::process_terminated': () =>
      showNotice.error('shared.feedback.validation.config.processTerminated'),
    'config_validate::stdout_error': () =>
      showNotice.error('shared.feedback.validation.config.failed', msg),
    'config_validate::script_error': () =>
      showNotice.error('shared.feedback.validation.script.fileError', msg),
    'config_validate::script_syntax_error': () =>
      showNotice.error('shared.feedback.validation.script.syntaxError', msg),
    'config_validate::script_missing_main': () =>
      showNotice.error('shared.feedback.validation.script.missingMain', msg),
    'config_validate::file_not_found': () =>
      showNotice.error('shared.feedback.validation.script.fileNotFound', msg),
    'config_validate::yaml_syntax_error': () =>
      showNotice.error('shared.feedback.validation.yaml.syntaxError', msg),
    'config_validate::yaml_read_error': () =>
      showNotice.error('shared.feedback.validation.yaml.readError', msg),
    'config_validate::yaml_mapping_error': () =>
      showNotice.error('shared.feedback.validation.yaml.mappingError', msg),
    'config_validate::yaml_key_error': () =>
      showNotice.error('shared.feedback.validation.yaml.keyError', msg),
    'config_validate::yaml_error': () =>
      showNotice.error('shared.feedback.validation.yaml.generalError', msg),
    'config_validate::merge_syntax_error': () =>
      showNotice.error('shared.feedback.validation.merge.syntaxError', msg),
    'config_validate::merge_mapping_error': () =>
      showNotice.error('shared.feedback.validation.merge.mappingError', msg),
    'config_validate::merge_key_error': () =>
      showNotice.error('shared.feedback.validation.merge.keyError', msg),
    'config_validate::merge_error': () =>
      showNotice.error('shared.feedback.validation.merge.generalError', msg),
    'config_core::change_success': () =>
      showNotice.success(
        'settings.feedback.notifications.clash.changeSuccess',
        msg,
      ),
    'config_core::change_error': () =>
      showNotice.error(
        'settings.feedback.notifications.clash.changeFailed',
        msg,
      ),
    'mixed_port::fallback': () => {
      const [oldPort, newPort] = msg.split(',')
      showNotice.info('settings.modals.clashPort.messages.automaticFallback', {
        oldPort,
        newPort,
      })
    },
    'mixed_port::fallback_error': () =>
      showNotice.error(
        'settings.modals.clashPort.messages.automaticFallbackFailed',
        { error: msg },
      ),
    'auto_switch::switched': () => {
      try {
        const payload = JSON.parse(msg) as {
          group?: string
          from?: string
          to?: string
          delay?: number
        }
        showNotice.info('proxies.page.autoSwitch.switched', payload)
        if (
          typeof window !== 'undefined' &&
          window.localStorage.getItem(
            'clash-verge-auto-switch-system-notify',
          ) === '1' &&
          'Notification' in window &&
          Notification.permission !== 'denied'
        ) {
          const body = `${payload.from ?? '—'} → ${payload.to ?? '—'}${
            payload.delay !== undefined ? ` (${payload.delay}ms)` : ''
          }`
          const title = t('proxies.page.autoSwitch.title')
          if (Notification.permission === 'granted') {
            new Notification(title, { body })
          } else {
            void Notification.requestPermission().then((permission) => {
              if (permission === 'granted') new Notification(title, { body })
            })
          }
        }
      } catch {
        showNotice.info('proxies.page.autoSwitch.switched')
      }
    },
    // Kept runs are intentionally silent; the panel and activity history show them.
    'auto_switch::skipped': () => {
      try {
        const payload = JSON.parse(msg) as { reason_code?: string }
        const actionable = new Set([
          'direct_mode',
          'target_unavailable',
          'no_resolvable_nodes',
          'skipped_direct_mode',
          'skipped_target_unavailable',
          'skipped_no_resolvable_nodes',
        ])
        if (actionable.has(payload.reason_code ?? '')) {
          showNotice.info(
            'proxies.page.autoSwitch.skipped',
            autoSwitchNoticeParams(payload, t),
          )
        }
      } catch {
        // Routine skipped runs do not need a toast.
      }
    },
    'auto_switch::failed': () => {
      try {
        const payload = JSON.parse(msg) as Record<string, unknown>
        showNotice.error(
          'proxies.page.autoSwitch.failed',
          autoSwitchNoticeParams(payload, t),
        )
      } catch {
        showNotice.error('proxies.page.autoSwitch.failed')
      }
    },
  }

  const handler = handlers[status]
  if (handler) {
    handler()
  } else {
    console.warn(`未处理的通知状态: ${status}`)
  }
}
