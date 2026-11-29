// Test placeOrder directly to verify signing works (should fail on margin)
import { placeOrder, getWithdrawable } from './hl-executor.mjs'

async function run() {
  console.log('=== Testing withdrawable ===')
  const withdrawable = await getWithdrawable()
  console.log('Withdrawable:', withdrawable)

  console.log('\n=== Dry-run placeOrder (should fail on margin) ===')
  try {
    const result = await placeOrder('BTC', 'LONG')
    console.log('RESPONSE:', JSON.stringify(result.response, null, 2))
    console.log('RESULT:', JSON.stringify(result.result, null, 2))
    console.log('ORDER:', JSON.stringify(result.order, null, 2))
    console.log('ORDER WIRE:', JSON.stringify(result.orderWire, null, 2))
    console.log('PAYLOAD:', JSON.stringify(result.payload, null, 2))
  } catch (e) {
    console.log('ERROR:', e.message)
    console.log('FULL:', JSON.stringify(e, null, 2))
  }
}

run()