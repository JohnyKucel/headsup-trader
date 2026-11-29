// Dry-run test for executor
import { executeTestnetTrade, getWithdrawable, getOpenPositions, fetchMetaAndCtxs } from './hl-executor.mjs'

async function run() {
  console.log('=== Testing withdrawable ===')
  const withdrawable = await getWithdrawable()
  console.log('Withdrawable:', withdrawable)

  console.log('\n=== Testing open positions ===')
  const positions = await getOpenPositions()
  console.log('Positions:', JSON.stringify(positions, null, 2))

  console.log('\n=== Testing meta resolution ===')
  const { meta, ctxs } = await fetchMetaAndCtxs()
  console.log('BTC index:', meta.universe.findIndex(u => u.name === 'BTC'))
  console.log('BTC szDecimals:', meta.universe.find(u => u.name === 'BTC')?.szDecimals)
  console.log('BTC markPx:', ctxs[meta.universe.findIndex(u => u.name === 'BTC')]?.markPx)

  console.log('\n=== Dry-run executeTestnetTrade (should return paper mode) ===')
  try {
    const result = await executeTestnetTrade('BTC', 'LONG')
    console.log('RESULT:', JSON.stringify(result, null, 2))
  } catch (e) {
    console.log('ERROR:', e.message)
    console.log('FULL:', JSON.stringify(e, null, 2))
  }
}

run()