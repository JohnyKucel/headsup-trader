// CCTP probe burn: 1 USDC (testnet only) from throwaway -> HyperCore testnet.
// Purpose: falsifier test for the documented testnet gate — Circle docs say
// transfers to HyperCore-testnet recipients WITHOUT mainnet state "fail silently".
// userRole(mainnet) for the throwaway = "missing" (verified 27 Nov 21:43 WIB),
// so this 1-USDC probe decides empirically whether the deposit path works
// before risking the remaining 19 USDC. Testnet only, no mainnet, no real funds.
// Flow (matches official frontend bundle + Circle docs + etherwave reference):
//   approve(TokenMessengerV2, 1 USDC) -> depositForBurnWithHook(...) on
//   TokenMessengerV2 (Arb Sepolia), dest domain 19 (HyperEVM), mintRecipient
//   = destinationCaller = CctpForwarder (HyperEVM testnet), hookData =
//   "cctp-forward" v0 envelope crediting the throwaway's PERPS balance (dex 0).
//   Circle's Forwarding Service then fetches the attestation + mints on
//   HyperEVM paying destination gas (maxFee 0.20 USDC) — NO HYPE needed.
// Wallet: throwaway ONLY, key read from hl-testnet-wallet.json (never printed).
import { ethers } from 'ethers'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RPC = 'https://sepolia-rollup.arbitrum.io/rpc'

// --- Verified constants (official frontend bundle config-B48GKMH0.js + Circle docs) ---
const USDC = '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d' // Circle USDC, Arb Sepolia
const TOKEN_MESSENGER = '0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA' // TokenMessengerV2, Arb Sepolia
const FORWARDER = '0x02e39ECb8368b41bF68FF99ff351aC9864e5E2a2' // CctpForwarder, HyperEVM testnet
const DEST_DOMAIN = 19 // HyperEVM (CCTP domain)
const MAX_FEE = 200000n // 0.20 USDC — live Iris sandbox quote 3->19 (fast + forward)
const MIN_FINALITY = 1000 // Fast Transfer
const PROBE_AMOUNT = 1_000000n // 1 USDC probe (NOT the full 20)

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
]
const TM_ABI = [
  'function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)',
]

// HyperCore hook v0 (56 bytes, verified byte-for-byte vs Circle reference):
//   [0:24]  "cctp-forward" magic right-padded with zeros
//   [24:28] version = 0
//   [28:32] payload length = 24
//   [32:52] HyperCore recipient (20-byte address)
//   [52:56] destination dex (0 = perps, 0xffffffff = spot)
function encodeHyperCoreHook(recipient, dex = 0) {
  const magic = Buffer.alloc(24)
  Buffer.from('cctp-forward', 'ascii').copy(magic)
  const version = Buffer.alloc(4)
  const payloadLen = Buffer.alloc(4)
  payloadLen.writeUInt32BE(24, 0)
  const dexBuf = Buffer.alloc(4)
  dexBuf.writeUInt32BE(dex >>> 0, 0)
  return '0x' + Buffer.concat([
    magic, version, payloadLen,
    Buffer.from(recipient.slice(2), 'hex'), dexBuf,
  ]).toString('hex')
}

const walletData = JSON.parse(fs.readFileSync(path.join(__dirname, 'hl-testnet-wallet.json'), 'utf8'))
const wallet = new ethers.Wallet(walletData.privateKey, new ethers.JsonRpcProvider(RPC))
console.log('wallet:', wallet.address)
console.log('network chainId:', Number((await wallet.provider.getNetwork()).chainId))

const ethBal = await wallet.provider.getBalance(wallet.address)
console.log('ETH balance:', ethers.formatEther(ethBal))
const usdc = new ethers.Contract(USDC, ERC20_ABI, wallet)
const usdcBal = await usdc.balanceOf(wallet.address)
console.log('Circle USDC balance:', usdcBal.toString())
if (usdcBal < PROBE_AMOUNT) {
  console.log('BLOCKED: not enough Circle USDC for the probe.')
  process.exit(2)
}
if (ethBal < ethers.parseEther('0.0001')) {
  console.log('BLOCKED: not enough Arb Sepolia ETH for gas.')
  process.exit(2)
}

const hookData = encodeHyperCoreHook(wallet.address, 0)
console.log('hookData:', hookData, 'len bytes:', (hookData.length - 2) / 2)
if (!hookData.startsWith('0x636374702d666f7277617264') || (hookData.length - 2) / 2 !== 56) {
  console.log('BLOCKED: hookData failed self-check (magic/length).')
  process.exit(2)
}
const mintRecipient = ethers.zeroPadValue(FORWARDER, 32)
console.log('mintRecipient:', mintRecipient)
console.log('destinationCaller:', mintRecipient)

// 1. Approve TokenMessenger to pull 1 USDC
const allowance = await usdc.allowance(wallet.address, TOKEN_MESSENGER)
console.log('allowance before:', allowance.toString())
if (allowance < PROBE_AMOUNT) {
  console.log('approving TokenMessenger for 1 USDC...')
  const tx1 = await usdc.approve(TOKEN_MESSENGER, PROBE_AMOUNT)
  console.log('approve tx:', tx1.hash)
  const rc1 = await tx1.wait()
  console.log('approve status:', rc1.status, 'block:', rc1.blockNumber)
}

// 2. Burn with hook
console.log('depositForBurnWithHook 1 USDC -> domain 19, forwarder, perps...')
const tm = new ethers.Contract(TOKEN_MESSENGER, TM_ABI, wallet)
const tx2 = await tm.depositForBurnWithHook(
  PROBE_AMOUNT, DEST_DOMAIN, mintRecipient, USDC, mintRecipient, MAX_FEE, MIN_FINALITY, hookData,
)
console.log('burn tx:', tx2.hash)
const rc2 = await tx2.wait()
console.log('burn status:', rc2.status, 'block:', rc2.blockNumber, 'gasUsed:', rc2.gasUsed.toString())
console.log('USDC balance after burn:', (await usdc.balanceOf(wallet.address)).toString())
console.log('ETH balance after burn:', ethers.formatEther(await wallet.provider.getBalance(wallet.address)))

const out = {
  probeAmountUsdc: '1',
  burnTx: tx2.hash,
  burnBlock: rc2.blockNumber,
  burnStatus: rc2.status,
  sourceDomain: 3,
  destDomain: 19,
  forwarder: FORWARDER,
  hookData,
  maxFee: MAX_FEE.toString(),
  timestampWib: new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' WIB',
}
fs.writeFileSync(path.join(__dirname, '..', 'cctp', 'probe-burn.json'), JSON.stringify(out, null, 2))
console.log('DONE. Saved to cctp/probe-burn.json')
console.log('Next: poll attestation GET https://iris-api-sandbox.circle.com/v2/messages/3?transactionHash=' + tx2.hash)
console.log('Then poll testnet clearinghouseState withdrawable for ' + wallet.address)
