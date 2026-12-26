/**
 * deepseek-cost — a status-bar chip with the current session's DeepSeek spend and the account balance.
 *
 * Sits next to the built-in "Cache hit rate" chip. The spend is priced from the session's own
 * stored token totals (input misses / output / cache reads), so it covers the whole session even
 * after Hermes rebuilds the agent runtime — and, with it, the live counters — when the prompt cache
 * is re-warmed. The live UsageStats stay as the fallback when no stored row answers yet.
 * The price list is the official DeepSeek one in yuan —
 * and only while the session actually runs on DeepSeek: on any other model (anyModel, MiMo,
 * Haiku, …) the price is hidden and only the balance stays.
 * The balance comes from a small Python backend (plugins/deepseek-cost/dashboard) that calls
 * api.deepseek.com/user/balance, so the API key never reaches the renderer.
 *
 * Strings follow the app language (Settings → Language): English and Russian bundles below.
 * The file loads without a build step: only jsx() from react/jsx-runtime.
 */

import { cn, host, Tip, useI18n, usePluginI18n, useQuery, useValue } from '@hermes/plugin-sdk'
import { jsx } from 'react/jsx-runtime'

const ID = 'deepseek-cost'

// Default roubles-per-unit rates for the optional rouble figure. The live values come from the
// plugin's own settings (`hermes plugins config deepseek-cost`, or Settings ▸ Plugins in the app)
// and arrive with the balance payload; these apply only when a setting is empty or the backend is down.
const RUB_PER_CNY = rate(`13,3657`)
const RUB_PER_USD = rate(`88,87`)

/** Parse a rate from a string: comma and dot are equivalent. Junk → 0 (the ₽ figure is dropped). */
function rate(text) {
  const value = Number(String(text).replace(',', '.'))
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Prices per 1M tokens — cache hit / cache miss / output — in the currency the page quotes them:
 * yuan for a CNY-billed account, dollars for a USD-billed one. Off-peak is exactly half of peak.
 * The page prints both columns; no exchange rate is involved between them.
 */
const FLASH = {
  cny: { off: { cache: 0.02, hitMiss: 1, out: 4 }, peak: { cache: 0.04, hitMiss: 2, out: 8 } },
  usd: { off: { cache: 0.003, hitMiss: 0.15, out: 0.6 }, peak: { cache: 0.006, hitMiss: 0.3, out: 1.2 } }
}
const PRO = {
  cny: { off: { cache: 0.15, hitMiss: 4.4, out: 13.2 }, peak: { cache: 0.29, hitMiss: 8.8, out: 26.4 } },
  usd: { off: { cache: 0.022, hitMiss: 0.66, out: 1.98 }, peak: { cache: 0.044, hitMiss: 1.32, out: 3.96 } }
}

/** Below this, in the wallet's own currency, the chip turns amber. */
const AMBER_FLOOR = { cny: 30, usd: 5 }

/**
 * Peak hours per the official price page: 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday
 * (PRC holidays are not modelled). Computed in UTC so the rule never depends on the machine's
 * time zone: 01–04 and 06–10 UTC = 08:00–11:00 and 13:00–17:00 at UTC+7.
 * Everything else, and the whole weekend, is off-peak at half price.
 */
const PEAK_UTC_WINDOWS = [
  [1 * 60, 4 * 60],
  [6 * 60, 10 * 60]
]

/** The tariff window at a given moment: peak only on DeepSeek's weekdays, weekends are off-peak. */
function slotAt(when) {
  const now = when
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes()
  // Beijing (UTC+8) is DeepSeek's own calendar — weekdays and holidays are counted there.
  const cnDay = new Date(now.getTime() + 8 * 3600 * 1000).getUTCDay()
  // The machine's own calendar is used for the "weekend" caption only; the price does not depend on it.
  const localDay = now.getDay()
  const cnWeekend = cnDay === 0 || cnDay === 6
  const weekend = localDay === 0 || localDay === 6
  const peak = !cnWeekend && PEAK_UTC_WINDOWS.some(([from, to]) => utcMinutes >= from && utcMinutes < to)
  return { peak, weekend }
}

/** The tariff window right now. */
function slot() {
  return slotAt(new Date())
}

/** Price row for the session model; null — not a DeepSeek model, so no spend is reported. */
function tariff(model, currency) {
  const slug = String(model || '').toLowerCase()
  if (!slug.includes('deepseek')) {
    return null
  }
  const table = (/pro/.test(slug) ? PRO : FLASH)[currency === 'usd' ? 'usd' : 'cny']
  const { peak, weekend } = slot()
  return { ...(peak ? table.peak : table.off), peak, weekend }
}

/** Fixed decimals with the locale's separator: fmt(1.039, 3, ',') → `1,039`. */
function fmt(value, digits, sep) {
  return Number(value).toFixed(digits).replace('.', sep)
}

/** A usable positive number from an unknown value, else null. */
function positive(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

/**
 * Session spend in yuan. `input` counts misses only (Hermes leaves cache reads out of it),
 * so hits are reconstructed from the share: cached = input · pct / (100 − pct).
 */
function sessionSpend(usage, price) {
  const pct = Math.min(99.9, Math.max(0, Number(usage?.cache_hit_pct ?? 0)))
  const missed = Number(usage?.input ?? 0) || 0
  const cached = pct > 0 ? (missed * pct) / (100 - pct) : 0
  const out = Number(usage?.output ?? 0) || 0
  const amount = (missed * price.hitMiss + cached * price.cache + out * price.out) / 1e6
  return { amount, cached, missed, out, pct }
}

/**
 * Session spend from exact token totals, in the price table's currency: `cached` is read, not
 * reconstructed, so the older percentage route is only needed for the live-usage fallback.
 */
function totalsSpend(totals, price) {
  const missed = Number(totals?.input ?? 0) || 0
  const cached = Number(totals?.cached ?? 0) || 0
  const out = Number(totals?.output ?? 0) || 0
  const amount = (missed * price.hitMiss + cached * price.cache + out * price.out) / 1e6
  return { amount, cached, missed, out }
}

/**
 * Locale bundles. `en` is the fallback, so it must cover every key the chip asks for.
 * A value may be a string or a formatter that receives the `t(key, ...args)` arguments.
 */
const MESSAGES = {
  en: {
    toggle: 'DeepSeek spend',
    session: n => `session ${n}`,
    notDeepSeek: 'session is not DeepSeek',
    peak: 'peak',
    offpeak: 'off-peak',
    weekend: 'weekend',
    balance: n => `balance ${n}`,
    balancePlain: 'balance —',
    balanceError: e => `balance — (${e})`,
    yuan: n => `¥${n}`,
    dollar: n => `$${n}`,
    rub: n => `≈ ${n}₽`
  },
  ru: {
    toggle: 'Расход DeepSeek',
    session: n => `сессия ${n}`,
    notDeepSeek: 'сессия — не DeepSeek',
    peak: 'пик',
    offpeak: 'непик',
    weekend: 'выходные',
    balance: n => `баланс ${n}`,
    balancePlain: 'баланс —',
    balanceError: e => `баланс — (${e})`,
    yuan: n => `¥${n}`,
    dollar: n => `$${n}`,
    rub: n => `≈ ${n}₽`
  }
}

function Detail({ rest }) {
  const t = usePluginI18n(ID)
  const { locale } = useI18n()
  // Comma for the Russian interface, a dot elsewhere — the number format follows the app language.
  const isRu = String(locale || '').toLowerCase().startsWith('ru')
  const sep = isRu ? ',' : '.'

  const usage = useValue(host.state.focusedUsage)
  const sessionId = useValue(host.state.focusedSessionId)
  const appModel = useValue(host.state.model)

  const { data } = useQuery({
    queryKey: [ID, 'balance'],
    queryFn: async () => {
      try {
        const res = await rest('/balance')
        return res && typeof res === 'object' ? res : { ok: false, error: 'empty' }
      } catch (err) {
        return { ok: false, error: 'backend' }
      }
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false
  })

  // DeepSeek answers in the wallet's own currency: `cny`, or `usd` with no `cny`. Everything is
  // shown in that currency — the price list has both columns, so there is no conversion between
  // them. With no answer yet, yuan is assumed: that is the price list the chip was built on.
  const cnyWallet = data?.ok && data.cny != null ? Number(data.cny) : null
  const usdWallet = data?.ok && cnyWallet == null && data.usd != null ? Number(data.usd) : null
  const wallet = usdWallet != null ? 'usd' : 'cny'
  const money = wallet === 'usd' ? t('dollar', '') : t('yuan', '')
  const balance = cnyWallet ?? usdWallet

  // The stored row answers across runtime rebuilds; the live counters restart at zero on a cache
  // re-warm, so they are the fallback, not the source of truth.
  const { data: totals } = useQuery({
    queryKey: [ID, 'spend', sessionId],
    queryFn: async () => {
      if (!sessionId) return null
      try {
        const res = await rest(`/spend?session=${encodeURIComponent(sessionId)}`)
        return res?.ok && Number(res.input) + Number(res.output) + Number(res.cached) > 0 ? res : null
      } catch {
        return null
      }
    },
    enabled: Boolean(sessionId),
    refetchInterval: 20_000,
    staleTime: 10_000,
    retry: false,
    refetchOnWindowFocus: false
  })

  const model = totals?.model || usage?.model || appModel || ''
  const price = tariff(model, wallet)
  const spend = price
    ? totals
      ? totalsSpend(totals, price)
      : sessionSpend(usage, price)
    : null

  // Settings win over the constants: the backend reads them and ships them with the balance.
  const rates = data?.rates || {}
  // Spend keeps three decimals (it really moves by the thousandth); the balance keeps the two
  // the vendor itself reports — a third one would always be a zero.
  const spendText = price ? money + fmt(spend.amount, 3, sep) : null
  const balanceText = balance == null ? null : money + fmt(balance, 2, sep)
  const chipLabel = spendText ? `≈${spendText}` : '≈—'

  const window = price ? t(price.peak ? 'peak' : price.weekend ? 'weekend' : 'offpeak') : ''
  // The rouble figure is opt-in (a setting, off by default) and sits next to the balance only.
  const rubRate = positive(wallet === 'usd' ? rates.rub_per_usd : rates.rub_per_cny)
    ?? (wallet === 'usd' ? RUB_PER_USD : RUB_PER_CNY)
  const converted = rates.to_rub === true && balance != null && rubRate > 0
    ? t('rub', fmt(balance * rubRate, 0, sep))
    : ''
  // «сессия ≈¥0,797 • непик • баланс ¥39,76 ≈ 540₽» — one line, nothing else.
  const tip = [
    price ? `${t('session', chipLabel)} • ${window}` : t('notDeepSeek'),
    balance == null
      ? data?.error
        ? t('balanceError', data.error)
        : t('balancePlain')
      : [t('balance', balanceText), converted].filter(Boolean).join(' ')
  ].join(' • ')

  return jsx(Tip, {
    label: tip,
    children: jsx('span', {
      className: cn(
        'inline-flex h-full cursor-default items-center gap-1 px-1.5 tabular-nums text-[0.6875rem]',
        'text-(--ui-text-tertiary)',
        balance != null && balance < AMBER_FLOOR[wallet] ? 'text-amber-600 dark:text-amber-400' : ''
      ),
      children: chipLabel
    })
  })
}

export default {
  id: ID,
  name: 'DeepSeek cost',
  register(ctx) {
    ctx.i18n.register(MESSAGES)

    // DATA element rather than render: only elements carrying a `toggleLabel` reach the
    // "Show in status bar" menu. The chip's own Tip lives inside the component, so the
    // tooltip is recomputed on every render.
    const registerChip = () =>
      ctx.registerMany([
        {
          id: 'deepseek-cost',
          area: 'statusBar.right',
          order: 120,
          data: {
            id: 'deepseek-cost',
            label: jsx(Detail, { rest: ctx.rest }),
            toggleLabel: ctx.i18n.t('toggle'),
            variant: 'text'
          }
        }
      ])

    // The menu label is a plain string read at registration time, so a language switch
    // republishes the element to keep the menu entry in the new language.
    let disposeChip = registerChip()
    ctx.i18n.onLocaleChange(() => {
      disposeChip()
      disposeChip = registerChip()
    })
  }
}
