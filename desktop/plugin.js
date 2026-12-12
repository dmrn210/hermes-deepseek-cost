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

// Default exchange rates. The live values come from the plugin's own settings
// (`hermes plugins config deepseek-cost`, or Settings ▸ Plugins in the app) and arrive with the
// balance payload; these are only what applies when the settings are empty or the backend is down.
const RUB_PER_CNY = rate(`13,3657`)
const USD_PER_CNY = rate(`0,1504`)

/** Parse the rate from a string: comma and dot are equivalent. Junk → 0 (the ₽ estimate is dropped). */
function rate(text) {
  const value = Number(String(text).replace(',', '.'))
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Prices, ¥ per 1M tokens: cache hit / cache miss / output.
 * The official page quotes $0.006 / $0.30 / $1.20 at peak and half of that off-peak;
 * in yuan at the page's internal rate (÷6.67) that is 0.04 / 2 / 8 and 0.02 / 1 / 4.
 * v4-pro uses the same numbers times roughly 4.4.
 */
const FLASH = { off: { cache: 0.02, hitMiss: 1, out: 4 }, peak: { cache: 0.04, hitMiss: 2, out: 8 } }
const PRO = { off: { cache: 0.15, hitMiss: 4.4, out: 13.2 }, peak: { cache: 0.29, hitMiss: 8.8, out: 26.4 } }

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

/**
 * Has the session lived through a tariff change? A session priced with one rate is exact only while
 * no boundary fell inside it, so this walks the boundaries themselves instead of comparing the two
 * ends: peak→off-peak→peak is a real double crossing, and both ends would look identical.
 */
function spanning(startedAt) {
  const started = Number(startedAt) * 1000
  if (!Number.isFinite(started) || started <= 0) {
    return false
  }
  const now = Date.now()
  if (now - started > 20 * 3600 * 1000) {
    return true
  }
  // UTC minutes that can change the window: the four peak edges and Beijing midnight (weekend).
  const edges = [...PEAK_UTC_WINDOWS.flat(), 16 * 60]
  const firstDay = new Date(Date.UTC(new Date(started).getUTCFullYear(), new Date(started).getUTCMonth(), new Date(started).getUTCDate()))
  for (let day = firstDay.getTime(); day <= now; day += 86400 * 1000) {
    for (const edge of edges) {
      const at = day + edge * 60 * 1000
      if (at <= started || at > now) {
        continue
      }
      const before = slotAt(new Date(at - 1000))
      const after = slotAt(new Date(at))
      if (before.peak !== after.peak || before.weekend !== after.weekend) {
        return true
      }
    }
  }
  return false
}

/** Price row for the session model; null — not a DeepSeek model, so no spend is reported. */
function tariff(model) {
  const slug = String(model || '').toLowerCase()
  if (!slug.includes('deepseek')) {
    return null
  }
  const table = /pro/.test(slug) ? PRO : FLASH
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
  const cny = (missed * price.hitMiss + cached * price.cache + out * price.out) / 1e6
  return { cny, cached, missed, out, pct }
}

/**
 * Session spend in yuan from exact token totals: `cached` is read, not reconstructed, so the older
 * percentage route is only needed for the live-usage fallback.
 */
function totalsSpend(totals, price) {
  const missed = Number(totals?.input ?? 0) || 0
  const cached = Number(totals?.cached ?? 0) || 0
  const out = Number(totals?.output ?? 0) || 0
  const cny = (missed * price.hitMiss + cached * price.cache + out * price.out) / 1e6
  return { cny, cached, missed, out }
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
    approx: 'priced at the current rate',
    balance: n => `balance ${n}`,
    balancePlain: 'balance —',
    balanceError: e => `balance — (${e})`,
    yuan: n => `¥${n}`,
    convert: n => `≈ $${n}`
  },
  ru: {
    toggle: 'Расход DeepSeek',
    session: n => `сессия ${n}`,
    notDeepSeek: 'сессия — не DeepSeek',
    peak: 'пик',
    offpeak: 'непик',
    weekend: 'выходные',
    approx: 'по текущему окну',
    balance: n => `баланс ${n}`,
    balancePlain: 'баланс —',
    balanceError: e => `баланс — (${e})`,
    yuan: n => `¥${n}`,
    convert: n => `≈ ${n}₽`
  }
}

function Detail({ rest }) {
  const t = usePluginI18n(ID)
  const { locale } = useI18n()
  // Russian is the one language where the rouble is the natural yardstick: it gets a comma
  // separator, whole roubles and RUB_PER_CNY; everybody else gets dollars and a dot.
  const isRu = String(locale || '').toLowerCase().startsWith('ru')
  const sep = isRu ? ',' : '.'

  const usage = useValue(host.state.focusedUsage)
  const sessionId = useValue(host.state.focusedSessionId)
  const appModel = useValue(host.state.model)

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
  const price = tariff(model)
  const spend = price
    ? totals
      ? totalsSpend(totals, price)
      : sessionSpend(usage, price)
    : null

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

  const balance = data?.ok && data.cny != null ? Number(data.cny) : null
  // Settings win over the constants: the backend reads them and ships them with the balance.
  const rates = data?.rates || {}
  const localRate = positive(isRu ? rates.rub : rates.usd) ?? (isRu ? RUB_PER_CNY : USD_PER_CNY)
  // Spend keeps three decimals (it really moves by the thousandth); the balance keeps the two
  // the vendor itself reports — a third one would always be a zero.
  const spendText = price ? t('yuan', fmt(spend.cny, 3, sep)) : null
  const balanceText = balance == null ? null : t('yuan', fmt(balance, 2, sep))
  const chipLabel = spendText ? `≈${spendText}` : '≈—'

  const window = price ? t(price.peak ? 'peak' : price.weekend ? 'weekend' : 'offpeak') : ''
  // A session that crossed a tariff boundary is priced with one rate: say so, do not fake exactness.
  const approximate = price && spanning(totals?.started_at)
  const converted = balance != null && localRate > 0
    ? t('convert', fmt(balance * localRate, isRu ? 0 : 2, sep))
    : ''
  // «сессия ≈¥0,797 • непик • баланс ¥39,76 ≈ 530₽» — one line, nothing else.
  const tip = [
    price
      ? [t('session', chipLabel), window, approximate ? t('approx') : ''].filter(Boolean).join(' • ')
      : t('notDeepSeek'),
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
        balance != null && balance < 5 ? 'text-amber-600 dark:text-amber-400' : ''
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
