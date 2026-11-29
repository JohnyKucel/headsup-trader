// Hyperliquid testnet executor — using Hyperliquid SDK signing
// HARD GUARD: testnet-only, no mainnet paths, no real funds.

import { ethers } from 'ethers'
import { encode } from '@msgpack/msgpack'
import { keccak256, getBytes } from 'ethers'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Hard guard constants
const TESTNET_ONLY = true
const HL_TESTNET_INFO = 'https://api.hyperliquid-testnet.xyz/info'
const HL_TESTNET_EXCHANGE = 'https://api.hyperliquid-testnet.xyz/exchange'
const CHAIN_ID = 421614 // Hyperliquid testnet (Arbitrum Sepolia)
const TRADE_NOTIONAL_USD = 10

// Load throwaway wallet
const WALLET_FILE = path.join(__dirname, 'hl-testnet-wallet.json')
const walletData = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8'))
const PRIVATE_KEY = walletData.privateKey
const WALLET_ADDRESS = walletData.address.toLowerCase()

if (!PRIVATE_KEY || !WALLET_ADDRESS) {
  throw new Error('Wallet file missing privateKey or address')
}

// Ethers signer
const wallet = new ethers.Wallet(PRIVATE_KEY)
const signerAddress = wallet.address.toLowerCase()

if (signerAddress !== WALLET_ADDRESS) {
  throw new Error('Wallet address mismatch in hl-testnet-wallet.json')
}

// Phantom domain for L1 action signing (Hyperliquid SDK approach)
const PHANTOM_DOMAIN = {
  name: 'Exchange',
  version: '1',
  chainId: 1337,
  verifyingContract: '0x0000000000000000000000000000000000000000',
}

const AGENT_TYPES = {
  Agent: [
    { name: 'source', type: 'string' },
    { name: 'connectionId', type: 'bytes32' },
  ],
}

// Remove trailing zeros from price/size strings
function removeTrailingZeros(value) {
  if (!value.includes('.')) return value
  const normalized = value.replace(/\.?0+$/, '')
  if (normalized === '-0') return '0'
  return normalized
}

// Convert float to wire format
function floatToWire(x) {
  const rounded = x.toFixed(8)
  if (Math.abs(parseFloat(rounded) - x) >= 1e-12) {
    throw new Error(`floatToWire causes rounding: ${x}`)
  }
  let normalized = rounded.replace(/\.?0+$/, '')
  if (normalized === '-0') normalized = '0'
  return normalized
}

// Normalize trailing zeros in action object (recursively)
function normalizeTrailingZeros(obj) {
  if (!obj || typeof obj !== 'object') return obj
  if (Array.isArray(obj)) {
    return obj.map(item => normalizeTrailingZeros(item))
  }
  const result = { ...obj }
  for (const key in result) {
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      const value = result[key]
      if (value && typeof value === 'object') {
        result[key] = normalizeTrailingZeros(value)
      } else if ((key === 'p' || key === 's') && typeof value === 'string') {
        result[key] = removeTrailingZeros(value)
      }
    }
  }
  return result
}

// Convert order type to wire format
function orderTypeToWire(orderType) {
  if (orderType.limit) {
    return { limit: orderType.limit }
  } else if (orderType.trigger) {
    return {
      trigger: {
        isMarket: orderType.trigger.isMarket,
        triggerPx: floatToWire(Number(orderType.trigger.triggerPx)),
        tpsl: orderType.trigger.tpsl,
      },
    }
  }
  throw new Error('Invalid order type')
}

// Convert order to wire format (asset index, price, size, etc.)
function orderToWire(order, asset) {
  return {
    a: asset,
    b: order.is_buy,
    p: typeof order.limit_px === 'string' ? removeTrailingZeros(order.limit_px) : floatToWire(order.limit_px),
    s: typeof order.sz === 'string' ? removeTrailingZeros(order.sz) : floatToWire(order.sz),
    r: order.reduce_only,
    t: orderTypeToWire(order.order_type),
  }
}

// Convert order wires to action
function orderWireToAction(orders, grouping = 'na') {
  return {
    type: 'order',
    orders,
    grouping,
  }
}

// Compute action hash for phantom agent signing
function actionHash(action, vaultAddress, nonce) {
  const normalizedAction = normalizeTrailingZeros(action)
  const msgPackBytes = encode(normalizedAction)
  const additionalBytesLength = vaultAddress === null ? 9 : 29
  const data = new Uint8Array(msgPackBytes.length + additionalBytesLength)
  data.set(msgPackBytes)
  const view = new DataView(data.buffer)
  view.setBigUint64(msgPackBytes.length, BigInt(nonce), false)
  if (vaultAddress === null) {
    view.setUint8(msgPackBytes.length + 8, 0)
  } else {
    view.setUint8(msgPackBytes.length + 8, 1)
    data.set(getBytes(vaultAddress), msgPackBytes.length + 9)
  }
  return keccak256(data)
}

// Construct phantom agent
function constructPhantomAgent(hash, isMainnet) {
  return { source: isMainnet ? 'a' : 'b', connectionId: hash }
}

// Sign L1 action using phantom agent (Hyperliquid SDK method)
async function signL1Action(action, vaultAddress, nonce, isMainnet) {
  const hash = actionHash(action, vaultAddress, nonce)
  const phantomAgent = constructPhantomAgent(hash, isMainnet)
  const data = {
    domain: PHANTOM_DOMAIN,
    types: AGENT_TYPES,
    primaryType: 'Agent',
    message: phantomAgent,
  }
  const signature = await wallet.signTypedData(data.domain, data.types, data.message)
  const { r, s, v } = ethers.Signature.from(signature)
  return { r, s, v }
}

// Fetch metaAndAssetCtxs to resolve asset index and szDecimals
let metaCache = { at: 0, data: null }
export async function fetchMetaAndCtxs() {
  const now = Date.now()
  if (metaCache.data && now - metaCache.at < 5000) return metaCache.data
  const response = await fetch(HL_TESTNET_INFO, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
  })
  if (!response.ok) throw new Error(`metaAndAssetCtxs HTTP ${response.status}`)
  const [meta, ctxs] = await response.json()
  metaCache = { at: now, data: { meta, ctxs } }
  return metaCache.data
}

// Resolve asset index and szDecimals for a coin
async function resolveAssetInfo(coin) {
  const { meta, ctxs } = await fetchMetaAndCtxs()
  const idx = meta.universe.findIndex((u) => u.name === coin)
  if (idx === -1) throw new Error(`Coin ${coin} not found in meta`)
  const szDecimals = meta.universe[idx].szDecimals ?? 0
  const markPx = Number(ctxs[idx]?.markPx)
  if (!markPx) throw new Error(`No mark price for ${coin}`)
  return { asset: idx, szDecimals, markPx }
}

// Fetch clearinghouseState (withdrawable + positions) with a shared 30s
// cache: satu fetch melayani getWithdrawable + getOpenPositions, supaya
// /health dan /api/trade tidak menembak /info dua kali. Timeout 15 dtk:
// baseline fetch ke testnet API dari VM ini ~4,5 dtk dengan variansi
// tinggi (pernah >8 dtk) — 8 dtk terlalu ketat dan bikin /health jatuh
// ke fallback tanpa field saldo.
let chsCache = { at: 0, data: null }
async function getClearinghouseState() {
  const now = Date.now()
  if (chsCache.data && now - chsCache.at < 30000) return chsCache.data
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 15000)
  try {
    const response = await fetch(HL_TESTNET_INFO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'clearinghouseState', user: WALLET_ADDRESS }),
      signal: ctrl.signal,
    })
    if (!response.ok) throw new Error(`clearinghouseState HTTP ${response.status}`)
    const data = await response.json()
    chsCache = { at: now, data }
    return data
  } finally {
    clearTimeout(t)
  }
}

// Get withdrawable balance (USD) — via shared clearinghouseState cache.
export async function getWithdrawable() {
  const state = await getClearinghouseState()
  return Number(state.withdrawable) || 0
}

// Get open positions — via shared clearinghouseState cache.
export async function getOpenPositions() {
  const state = await getClearinghouseState()
  const positions = []
  for (const pos of state.assetPositions || []) {
    const p = pos.position
    if (p) {
      positions.push({
        coin: p.coin,
        side: p.side,
        size: Number(p.szi),
        entryPx: Number(p.entryPx),
        markPx: Number(p.markPx),
        unrealizedPnl: Number(p.unrealizedPnl),
      })
    }
  }
  return positions
}

// Place an aggressive IOC limit order (buy: mark*1.01, sell: mark*0.99)
export async function placeOrder(coin, side) {
  const { asset, szDecimals, markPx } = await resolveAssetInfo(coin)

  const isBuy = side === 'LONG'
  // Aggressive limit price to simulate market order
  const limitPx = isBuy ? markPx * 1.01 : markPx * 0.99
  // Size in base asset (notional $10 / markPx)
  const szBase = TRADE_NOTIONAL_USD / markPx
  const sz = szBase.toFixed(szDecimals)

  const order = {
    coin,
    is_buy: isBuy,
    sz,
    limit_px: limitPx.toFixed(5),
    order_type: { limit: { tif: 'Ioc' } },
    reduce_only: false,
  }

  // Convert to wire format
  const orderWire = orderToWire(order, asset)
  const action = orderWireToAction([orderWire])

  // Sign using phantom agent (Hyperliquid SDK method)
  const nonce = Date.now()
  const signature = await signL1Action(action, null, nonce, false) // false = testnet

  const payload = {
    action,
    nonce,
    signature,
  }

  const response = await fetch(HL_TESTNET_EXCHANGE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  const result = await response.json()
  return { response, result, order, orderWire, payload }
}

// Main executor function called from server.mjs
export async function executeTestnetTrade(coin, side) {
  // Hard guard: reject any mainnet URL
  if (!TESTNET_ONLY) throw new Error('Mainnet path not allowed')

  // Check withdrawable balance
  const withdrawable = await getWithdrawable()

  if (withdrawable > 0) {
    // Live testnet order — a failure here must SURFACE, never silently
    // become a paper fill (the glasses would show FILLED for a failed order).
    try {
      const { result, order, orderWire } = await placeOrder(coin, side)

    // Parse fill from response
    let fillPx = null
    let orderId = null
    let status = 'unknown'

    if (result.status === 'ok' && result.response?.data?.statuses) {
      const statusItem = result.response.data.statuses[0]
      if (statusItem.filled) {
        fillPx = Number(statusItem.filled.avgPx)
        orderId = statusItem.filled.oid?.toString()
        status = 'filled'
      } else if (statusItem.resting) {
        orderId = statusItem.resting.oid?.toString()
        status = 'resting'
      } else if (statusItem.error) {
        throw new Error(`Order error: ${statusItem.error}`)
      }
    }

    return {
      ok: true,
      mode: 'live-testnet',
      fillPx,
      orderId,
      status,
      withdrawable,
      order: { coin, side, sz: order.sz, limitPx: order.limit_px },
    }
    } catch (e) {
      return { ok: false, mode: 'live-testnet', error: String(e).slice(0, 200), withdrawable }
    }
  } else {
    // Paper mode - return signal for server to use paper ledger
    return {
      ok: true,
      mode: 'paper',
      withdrawable: 0,
    }
  }
}

// Health check additions
export async function getExecutorHealth() {
  const withdrawable = await getWithdrawable()
  const positions = await getOpenPositions()
  return {
    executor: withdrawable > 0 ? 'live-testnet' : 'paper',
    testnetWithdrawableUsd: withdrawable,
    testnetWallet: WALLET_ADDRESS,
    testnetPositions: positions,
  }
}