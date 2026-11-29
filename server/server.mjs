// HeadsUp Trader — local backend (Node >= 18, deps: ethers + @msgpack/msgpack
// in server/ for the Hyperliquid testnet executor).
// Proxies ONLY public, keyless data sources:
//   - Hyperliquid TESTNET public API (prices, no key, no account)
//   - Telegram public channel pages (t.me/s/<channel>, no login)
// Serves the paper-trade ledger (testnet-sized $10 fills at live mark price).
// NO real funds, NO mainnet, NO API keys, NO personal data.

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { executeTestnetTrade, getExecutorHealth } from './hl-executor.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = 3101
const HOST = '127.0.0.1'
const LEDGER_FILE = path.join(__dirname, 'positions.json')
const TRADE_SIZE_USD = 10
const COINS = ['BTC', 'ETH', 'SOL']
const CHANNELS = ['CoinTelegraph', 'binance_announcements']
const HL_INFO = 'https://api.hyperliquid-testnet.xyz/info'

// ---------- tiny helpers ----------
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function fetchJson(url, body, timeoutMs = 8000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(t)
  }
}

async function fetchText(url, timeoutMs = 8000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (HeadsUp Trader demo)' },
      signal: ctrl.signal,
    })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.text()
  } finally {
    clearTimeout(t)
  }
}

function decodeEntities(s) {
  return s
    .replace(/'|&apos;/g, "'")
    .replace(/"/g, '"')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/'/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
}

function stripTags(html) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

// ---------- Hyperliquid testnet prices (cached 5s) ----------
let priceCache = { at: 0, data: null }
async function getPrices() {
  const now = Date.now()
  if (priceCache.data && now - priceCache.at < 5000) return priceCache.data
  const [meta, ctxs] = await fetchJson(HL_INFO, { type: 'metaAndAssetCtxs' })
  const out = []
  meta.universe.forEach((u, i) => {
    if (!COINS.includes(u.name)) return
    const c = ctxs[i] || {}
    const mark = Number(c.markPx)
    const prev = Number(c.prevDayPx)
    if (!mark || !prev) return
    out.push({
      coin: u.name,
      markPx: mark,
      prevDayPx: prev,
      chg24: ((mark - prev) / prev) * 100,
    })
  })
  // Keep the configured coin order.
  out.sort((a, b) => COINS.indexOf(a.coin) - COINS.indexOf(b.coin))
  if (!out.length) throw new Error('no prices from testnet')
  priceCache = { at: now, data: out }
  return out
}

// ---------- Telegram public channel digest (cached 120s) ----------
let newsCache = { at: 0, data: null }
// Quirk 2 (NOTES.md §11): font G2 tidak punya glyph emoji — strip sebelum tampil.
function stripEmoji(s) {
  return s
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '') // regional indicators (bendera 🇦🇪 dst, bukan Extended_Pictographic)
    .replace(/[️‍]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

// Extract asset tag from news text for linkage (whole-word match only:
// substring matching misfires, e.g. "absolute" contains "sol").
function extractAssetTag(text) {
  const lower = ` ${text.toLowerCase()} `
  if (/\b(bitcoin|btc)\b/.test(lower)) return 'BTC'
  if (/\b(ethereum|eth)\b/.test(lower)) return 'ETH'
  if (/\b(solana|sol)\b/.test(lower)) return 'SOL'
  return null
}

function parseChannel(html, channel) {
  const items = []
  const re = /<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/g
  let m
  while ((m = re.exec(html)) !== null && items.length < 2) {
    const text = stripEmoji(stripTags(m[1]))
    if (text.length < 20) continue
    const asset = extractAssetTag(text)
    items.push({ channel, text: text.slice(0, 110), asset })
  }
  return items
}

async function getNews() {
  const now = Date.now()
  if (newsCache.data && now - newsCache.at < 120000) return newsCache.data
  const out = []
  for (const ch of CHANNELS) {
    try {
      const html = await fetchText(`https://t.me/s/${ch}`)
      out.push(...parseChannel(html, ch))
    } catch (e) {
      console.error(`news ${ch} failed:`, String(e).slice(0, 120))
    }
  }
  if (!out.length) throw new Error('no news from Telegram')
  newsCache = { at: now, data: out }
  return out
}

// ---------- Paper ledger (testnet-sized, local file) ----------
function loadLedger() {
  try {
    return JSON.parse(fs.readFileSync(LEDGER_FILE, 'utf8'))
  } catch {
    return { positions: {}, realizedPnl: 0, trades: [] }
  }
}
function saveLedger(l) {
  fs.writeFileSync(LEDGER_FILE, JSON.stringify(l, null, 2))
}

function portfolioAt(prices) {
  const ledger = loadLedger()
  const priceMap = Object.fromEntries(prices.map((p) => [p.coin, p.markPx]))
  let value = 1000 // paper starting balance (testnet demo funds, not real money)
  let unrealized = 0
  const positions = []
  for (const [coin, pos] of Object.entries(ledger.positions)) {
    const mark = priceMap[coin]
    if (!mark) continue
    const qty = pos.sizeUsd / pos.entryPx
    const pnl = (mark - pos.entryPx) * qty * (pos.side === 'LONG' ? 1 : -1)
    unrealized += pnl
    positions.push({ coin, side: pos.side, sizeUsd: pos.sizeUsd, entryPx: pos.entryPx, markPx: mark, pnl })
  }
  value += ledger.realizedPnl + unrealized
  return { valueUsd: value, realizedPnl: ledger.realizedPnl, unrealizedPnl: unrealized, positions }
}

function paperTrade(coin, side, markPx) {
  const ledger = loadLedger()
  const pos = ledger.positions[coin]
  let realized = 0
  if (!pos) {
    ledger.positions[coin] = { side, sizeUsd: TRADE_SIZE_USD, entryPx: markPx }
  } else if (pos.side === side) {
    // Add to the same side: average the entry.
    const totalQty = pos.sizeUsd / pos.entryPx + TRADE_SIZE_USD / markPx
    const totalCost = pos.sizeUsd + TRADE_SIZE_USD
    pos.entryPx = totalCost / totalQty
    pos.sizeUsd = totalCost
  } else {
    // Opposite side: close (partially or fully), bank the PnL.
    const qty = pos.sizeUsd / pos.entryPx
    const closeQty = Math.min(qty, TRADE_SIZE_USD / markPx)
    realized = (markPx - pos.entryPx) * closeQty * (pos.side === 'LONG' ? 1 : -1)
    const remainingQty = qty - closeQty
    if (remainingQty <= 1e-9) {
      delete ledger.positions[coin]
    } else {
      pos.sizeUsd = remainingQty * pos.entryPx
    }
    if (closeQty < TRADE_SIZE_USD / markPx) {
      // Flipped: open the remainder on the new side.
      const restUsd = TRADE_SIZE_USD - closeQty * markPx
      ledger.positions[coin] = { side, sizeUsd: restUsd, entryPx: markPx }
    }
  }
  ledger.realizedPnl += realized
  const trade = { ts: new Date().toISOString(), coin, side, sizeUsd: TRADE_SIZE_USD, fillPx: markPx, realized }
  ledger.trades.push(trade)
  if (ledger.trades.length > 200) ledger.trades = ledger.trades.slice(-200)
  saveLedger(ledger)
  return { trade, position: ledger.positions[coin] || null }
}

// ---------- HTTP server ----------
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {})
  const url = new URL(req.url, `http://${req.headers.host}`)

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      const executorHealth = await getExecutorHealth().catch(e => ({ executor: 'paper', error: String(e).slice(0, 120) }))
      return sendJson(res, 200, {
        ok: true,
        mode: executorHealth.executor === 'live-testnet' ? 'live-testnet' : 'paper-testnet',
        tradeSizeUsd: TRADE_SIZE_USD,
        executor: executorHealth.executor,
        testnetWithdrawableUsd: executorHealth.testnetWithdrawableUsd,
        testnetWallet: executorHealth.testnetWallet,
      })
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      const [prices, news] = await Promise.all([
        getPrices().catch((e) => ({ error: String(e).slice(0, 120) })),
        getNews().catch((e) => ({ error: String(e).slice(0, 120) })),
      ])
      const priceList = Array.isArray(prices) ? prices : []
      const portfolio = priceList.length ? portfolioAt(priceList) : null
      return sendJson(res, 200, {
        prices: priceList,
        pricesStale: !Array.isArray(prices),
        news: Array.isArray(news) ? news : [],
        newsStale: !Array.isArray(news),
        portfolio,
        tradeSizeUsd: TRADE_SIZE_USD,
        ts: new Date().toISOString(),
      })
    }

    if (req.method === 'POST' && url.pathname === '/api/trade') {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const body = raw ? JSON.parse(raw) : {}
      const coin = String(body.coin || '').toUpperCase()
      const side = String(body.side || '').toUpperCase()
      if (!COINS.includes(coin)) return sendJson(res, 400, { ok: false, error: `unknown coin ${coin}` })
      if (side !== 'LONG' && side !== 'SHORT') return sendJson(res, 400, { ok: false, error: `bad side ${side}` })

      const prices = await getPrices()
      const p = prices.find((x) => x.coin === coin)
      if (!p) return sendJson(res, 502, { ok: false, error: 'no live price, trade refused' })

      // Try executor (live testnet if balance > 0, else paper).
      // A live-order failure surfaces as 502 — it must NOT silently
      // fall back to paper (the glasses would show FILLED for a failed order).
      // Only network-level executor errors fall back to paper.
      const execResult = await executeTestnetTrade(coin, side).catch(e => ({
        ok: false,
        mode: 'paper',
        error: String(e).slice(0, 200),
        withdrawable: 0
      }))

      if (execResult.mode === 'live-testnet' && !execResult.ok) {
        return sendJson(res, 502, { ok: false, error: execResult.error || 'live order failed', mode: 'live-testnet' })
      }

      if (execResult.ok && execResult.mode === 'live-testnet') {
        // Live testnet order succeeded - record in ledger with actual fill
        const fillPx = execResult.fillPx ?? p.markPx
        const ledgerResult = paperTrade(coin, side, fillPx)
        return sendJson(res, 200, {
          ok: true,
          ...ledgerResult,
          mode: 'live-testnet',
          fillPx,
          orderId: execResult.orderId,
          status: execResult.status,
          portfolio: portfolioAt(prices)
        })
      } else {
        // Paper mode (either no balance or executor error)
        const result = paperTrade(coin, side, p.markPx)
        return sendJson(res, 200, { ok: true, ...result, mode: 'paper', portfolio: portfolioAt(prices) })
      }
    }

    return sendJson(res, 404, { ok: false, error: 'not found' })
  } catch (e) {
    console.error(req.method, url.pathname, String(e).slice(0, 200))
    return sendJson(res, 500, { ok: false, error: String(e).slice(0, 200) })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`HeadsUp Trader backend on http://${HOST}:${PORT} (paper-testnet, $10/trade)`)
})