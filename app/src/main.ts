// HeadsUp Trader — Even Hub app for G2 glasses (576x288 monochrome).
// Track 02 Crypto & DeFi (+ 01 Messaging & News): live Hyperliquid TESTNET
// prices + Telegram crypto digest on the glasses, one-tap confirm to place a
// $10 TESTNET-sized trade. Executor Hyperliquid testnet beneran (EIP-712,
// fase 2) dengan fallback paper kalau saldo testnet 0 — mode tampil di DONE.
// NO real funds, NO mainnet, NO financial advice, NO API keys in the app.

import {
  waitForEvenAppBridge,
  TextContainerProperty,
  CreateStartUpPageContainer,
  TextContainerUpgrade,
  OsEventTypeList,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'

// ---------- types ----------
interface Price {
  coin: string
  markPx: number
  prevDayPx: number
  chg24: number
}
interface NewsItem {
  channel: string
  text: string
  asset: string | null  // BTC/ETH/SOL/null for trade linkage
}
interface Position {
  coin: string
  side: string
  sizeUsd: number
  entryPx: number
  markPx: number
  pnl: number
}
interface Portfolio {
  valueUsd: number
  realizedPnl: number
  unrealizedPnl: number
  positions: Position[]
}
interface ApiState {
  prices: Price[]
  pricesStale: boolean
  news: NewsItem[]
  newsStale: boolean
  portfolio: Portfolio | null
  tradeSizeUsd: number
}

type Screen = 'HOME' | 'NEWS' | 'TRADE' | 'DONE'

// Trade options cycled by TAP on the TRADE screen; 2xTAP confirms.
const TRADE_OPTIONS: Array<{ coin: string; side: 'LONG' | 'SHORT' }> = [
  { coin: 'BTC', side: 'LONG' },
  { coin: 'BTC', side: 'SHORT' },
  { coin: 'ETH', side: 'LONG' },
  { coin: 'ETH', side: 'SHORT' },
  { coin: 'SOL', side: 'LONG' },
  { coin: 'SOL', side: 'SHORT' },
]

// ---------- formatting (glanceable: short lines, few words) ----------
function fmtUsd(n: number, decimals = 2): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}
function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) {
      if (cur) lines.push(cur)
      cur = w
    } else {
      cur = (cur + ' ' + w).trim()
    }
  }
  if (cur) lines.push(cur)
  return lines
}

// ---------- app state ----------
let screen: Screen = 'HOME'
let state: ApiState | null = null
let stateError = ''
let tradeIdx = 0
let doneText = ''
let tradeBusy = false
let newsRotationIdx = 0
let newsRotationTimer: ReturnType<typeof setInterval> | null = null

async function fetchState(): Promise<void> {
  try {
    const r = await fetch('/api/state')
    if (!r.ok) throw new Error(`state HTTP ${r.status}`)
    state = (await r.json()) as ApiState
    stateError = ''
    // Restart news rotation when new data arrives
    startNewsRotation()
  } catch (e) {
    stateError = String(e).slice(0, 60)
  }
  render()
}

function priceOf(coin: string): Price | undefined {
  return state?.prices.find((p) => p.coin === coin)
}

// Find trade option index for a given coin (prefer LONG)
function findTradeIdxForCoin(coin: string): number {
  const idx = TRADE_OPTIONS.findIndex(o => o.coin === coin && o.side === 'LONG')
  return idx >= 0 ? idx : TRADE_OPTIONS.findIndex(o => o.coin === coin)
}

// Start news auto-rotation (15s per item). The timer is created once;
// fetchState must NOT reset the index, or rotation never advances
// (fetch runs every 15s too — a reset there would pin item 0 forever).
function startNewsRotation(): void {
  if (newsRotationTimer) return
  if (!state?.news?.length) return
  newsRotationTimer = setInterval(() => {
    if (screen === 'NEWS' && state?.news?.length) {
      newsRotationIdx = (newsRotationIdx + 1) % state.news.length
      render()
    }
  }, 15000)
}

function render(): void {
  const lines: string[] = []
  if (screen === 'HOME') {
    lines.push('HEADSUP TRADER *TESTNET*')
    if (!state) {
      lines.push(stateError ? `loading... ${stateError}` : 'loading live prices...')
    } else {
      for (const p of state.prices) {
        const price = p.coin === 'BTC' ? fmtUsd(p.markPx, 0) : fmtUsd(p.markPx, 2)
        lines.push(`${p.coin} $${price}`)
      }
      if (state.pricesStale) lines.push('(prices stale)')
      const pf = state.portfolio
      if (pf) {
        const total = pf.realizedPnl + pf.unrealizedPnl
        lines.push(`PAPER $${fmtUsd(pf.valueUsd)} PnL ${total >= 0 ? '+' : ''}$${fmtUsd(total)}`)
      }
    }
    lines.push('TAP news - 2xTAP exit')
  } else if (screen === 'NEWS') {
    lines.push('NEWS - TELEGRAM')
    if (!state || !state.news.length) {
      lines.push(stateError ? `loading... ${stateError}` : 'loading digest...')
    } else {
      const n = state.news[newsRotationIdx % state.news.length]
      const tag = n.channel === 'CoinTelegraph' ? 'CT' : 'BA'
      const assetTag = n.asset ? `[${n.asset}] ` : ''
      // One line ~44 chars
      const line = `${tag}: ${assetTag}${n.text}`
      lines.push(...wrap(line, 44).slice(0, 1))
      if (state.newsStale) lines.push('(digest stale)')
    }
    lines.push('TAP trade - 2xTAP home')
  } else if (screen === 'TRADE') {
    const opt = TRADE_OPTIONS[tradeIdx]
    const p = priceOf(opt.coin)
    const pos = state?.portfolio?.positions.find((x) => x.coin === opt.coin)
    lines.push(`TRADE (TESTNET $${state?.tradeSizeUsd ?? 10})`)
    lines.push(`${opt.side} ${opt.coin} @ $${p ? fmtUsd(p.markPx, opt.coin === 'BTC' ? 0 : 2) : '...'}`)
    if (pos) {
      lines.push(`Pos ${pos.side} $${fmtUsd(pos.sizeUsd)} PnL ${pos.pnl >= 0 ? '+' : ''}$${fmtUsd(pos.pnl)}`)
    } else {
      lines.push('No open position')
    }
    lines.push(tradeBusy ? 'sending...' : 'TAP next - 2xTAP CONFIRM')
  } else {
    lines.push(...doneText.split('\n'))
    lines.push('TAP home')
  }
  const content = lines.slice(0, 10).join('\n')
  void bridge.textContainerUpgrade(
    new TextContainerUpgrade({ containerID: 1, containerName: 'main', content }),
  )
}

async function confirmTrade(): Promise<void> {
  if (tradeBusy) return
  const opt = TRADE_OPTIONS[tradeIdx]
  tradeBusy = true
  render()
  try {
    const r = await fetch('/api/trade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coin: opt.coin, side: opt.side }),
    })
    const d = (await r.json()) as { ok: boolean; trade?: { fillPx: number }; error?: string; mode?: string }
    if (!r.ok || !d.ok || !d.trade) throw new Error(d.error || `trade HTTP ${r.status}`)
    const modeLabel = d.mode === 'live-testnet' ? 'LIVE TESTNET' : 'PAPER'
    doneText = [
      `FILLED ${opt.side} ${opt.coin} $10`,
      `@ $${fmtUsd(d.trade.fillPx, opt.coin === 'BTC' ? 0 : 2)}`,
      `${modeLabel} - no real funds`,
    ].join('\n')
  } catch (e) {
    doneText = [`TRADE FAILED`, String(e).slice(0, 60), 'price feed down - try again'].join('\n')
  }
  tradeBusy = false
  screen = 'DONE'
  render()
}

// ---------- event routing (same envelope rules as the official template) ----------
// Taps/double-taps/lifecycle arrive in `event.sysEvent`; scrolls in `textEvent`.
// CLICK_EVENT is 0 and protobuf omits zero-value fields, so a tap arrives with
// `eventType` undefined — resolve the default INSIDE the envelope check.
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

function onTap(): void {
  if (screen === 'HOME') {
    screen = 'NEWS'
    newsRotationIdx = 0 // reset to first item on entry
  } else if (screen === 'NEWS') {
    // LINKAGE: TAP on NEWS -> open TRADE for that asset
    if (state?.news?.length) {
      const n = state.news[newsRotationIdx % state.news.length]
      if (n.asset) {
        tradeIdx = findTradeIdxForCoin(n.asset)
      } else {
        tradeIdx = 0 // default to BTC LONG
      }
    }
    screen = 'TRADE'
  } else if (screen === 'TRADE') {
    tradeIdx = (tradeIdx + 1) % TRADE_OPTIONS.length
  } else {
    screen = 'HOME'
  }
  render()
}

function onDoubleTap(): void {
  if (screen === 'HOME') {
    void bridge.shutDownPageContainer(1) // required exit dialog on root page
    return
  }
  if (screen === 'NEWS') {
    screen = 'HOME'
    render()
    return
  }
  if (screen === 'TRADE') {
    void confirmTrade()
    return
  }
  screen = 'HOME'
  render()
}

function handleEvent(event: EvenHubEvent): void {
  const sysType = eventTypeOf(event.sysEvent)
  const textType = eventTypeOf(event.textEvent)
  if (sysType === OsEventTypeList.DOUBLE_CLICK_EVENT || textType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    onDoubleTap()
    return
  }
  if (sysType === OsEventTypeList.CLICK_EVENT || textType === OsEventTypeList.CLICK_EVENT) {
    onTap()
  }
}

// ---------- bridge: real SDK, with a DOM mock fallback for plain browsers ----------
// In the simulator / on G2 the real bridge resolves immediately. In a plain
// browser (no bridge) we fall back to a mock that renders the same text into
// the page and maps DOM clicks to tap events, so the flow stays testable.
function createMockBridge(): EvenAppBridge {
  const host = document.getElementById('app')
  let handler: ((e: EvenHubEvent) => void) | null = null
  const pre = document.createElement('pre')
  pre.style.cssText =
    'text-align:left;white-space:pre-wrap;font:20px/1.5 monospace;color:#8affc1;background:#06130a;padding:16px;border:1px solid #1d5c33;max-width:576px;margin:0 auto'
  const note = document.createElement('div')
  note.textContent = 'BROWSER PREVIEW (no glasses bridge) — click = TAP, double-click = 2xTAP'
  note.style.cssText = 'text-align:center;color:#888;font-size:12px;margin:8px'
  const fakeEvent = (t: OsEventTypeList): EvenHubEvent =>
    ({ sysEvent: { eventType: t } }) as unknown as EvenHubEvent
  const mock = {
    createStartUpPageContainer: async () => {
      if (host) {
        host.innerHTML = ''
        host.style.flexDirection = 'column'
        host.appendChild(note)
        host.appendChild(pre)
      }
      return 0
    },
    textContainerUpgrade: async (c: { content?: string }) => {
      pre.textContent = c.content ?? ''
      return true
    },
    onEvenHubEvent: (cb: (e: EvenHubEvent) => void) => {
      handler = cb
      return () => {
        handler = null
      }
    },
    shutDownPageContainer: async () => {
      pre.textContent = 'EXIT (preview) — reload to restart'
      return true
    },
  }
  document.addEventListener('click', () => handler?.(fakeEvent(OsEventTypeList.CLICK_EVENT)))
  document.addEventListener('dblclick', () => handler?.(fakeEvent(OsEventTypeList.DOUBLE_CLICK_EVENT)))
  return mock as unknown as EvenAppBridge
}

async function getBridge(): Promise<EvenAppBridge> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
  // waitForEvenAppBridge() may REJECT (not just hang) with no bridge present —
  // a rejection must fall through to the mock, not kill the module.
  const real = await Promise.race([waitForEvenAppBridge(), timeout]).catch(() => null)
  if (real) return real
  console.warn('No Even bridge found — using browser preview mock')
  return createMockBridge()
}

async function startApp(b: EvenAppBridge): Promise<boolean> {
  const result = await b.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1,
      textObject: [
        new TextContainerProperty({
          xPosition: 0,
          yPosition: 0,
          width: 576,
          height: 288,
          borderWidth: 0,
          borderColor: 5,
          paddingLength: 4,
          containerID: 1,
          containerName: 'main',
          content: 'HEADSUP TRADER\nloading live prices...',
          isEventCapture: 1,
        }),
      ],
    }),
  )
  console.log('Page created:', result === 0 ? 'success' : `failed (${result})`)
  if (result !== 0) return false
  b.onEvenHubEvent(handleEvent)
  await fetchState()
  setInterval(() => void fetchState(), 15000)
  return true
}

let bridge = await getBridge()

if (!(await startApp(bridge))) {
  console.warn('Real bridge page creation failed — using browser preview mock')
  bridge = createMockBridge()
  await startApp(bridge)
}