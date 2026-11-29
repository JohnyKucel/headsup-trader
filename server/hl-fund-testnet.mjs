// Fund the Hyperliquid testnet account via the Sepolia path — NO mainnet, NO real funds.
// Flow (all Arbitrum Sepolia, chain 421614):
//   1. USDC2.mint(20 USDC)   — testnet mock token, public mint() in its ABI
//   2. USDC2.transfer(Bridge2Testnet, 20 USDC) — the official testnet frontend's
//      own deposit call (FM in app.hyperliquid-testnet.xyz bundle); min deposit 5.
// Needs Arbitrum Sepolia ETH for gas (~0.001 ETH is plenty). Get it from a faucet
// (Alchemy faucet 0.1 ETH needs a free account; Chainlink faucet needs Turnstile).
// Wallet: throwaway ONLY, key read from hl-testnet-wallet.json (never printed).
import { ethers } from 'ethers'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RPC = 'https://sepolia-rollup.arbitrum.io/rpc'
const USDC2 = '0x1baAbB04529D43a73232B713C0FE471f7c7334d5'
const BRIDGE2 = '0x08cfc1B6b2dCF36A1480b99353A354AA8AC56f89'
const MINT_AMOUNT = 20_000000n // 20 USDC2 (6 decimals)
const DEPOSIT_AMOUNT = 20_000000n // 20 USDC2

const ERC20_ABI = [
  'function mint(uint256 amount)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address) view returns (uint256)',
  'function decimals() view returns (uint8)',
]

const walletData = JSON.parse(fs.readFileSync(path.join(__dirname, 'hl-testnet-wallet.json'), 'utf8'))
const wallet = new ethers.Wallet(walletData.privateKey, new ethers.JsonRpcProvider(RPC))
console.log('wallet:', wallet.address)
console.log('network chainId:', Number((await wallet.provider.getNetwork()).chainId))

const ethBal = await wallet.provider.getBalance(wallet.address)
console.log('ETH balance:', ethers.formatEther(ethBal))
if (ethBal === 0n) {
  console.log('BLOCKED: 0 Arbitrum Sepolia ETH — no gas. Fund gas first (Alchemy faucet 0.1 ETH), then re-run.')
  process.exit(2)
}

const usdc2 = new ethers.Contract(USDC2, ERC20_ABI, wallet)
const before = await usdc2.balanceOf(wallet.address)
console.log('USDC2 balance before:', before.toString())

if (before < DEPOSIT_AMOUNT) {
  console.log('minting', MINT_AMOUNT.toString(), 'USDC2...')
  const tx1 = await usdc2.mint(MINT_AMOUNT)
  console.log('mint tx:', tx1.hash)
  const rc1 = await tx1.wait()
  console.log('mint status:', rc1.status, 'block:', rc1.blockNumber)
  console.log('USDC2 balance after mint:', (await usdc2.balanceOf(wallet.address)).toString())
}

console.log('depositing', DEPOSIT_AMOUNT.toString(), 'USDC2 -> Bridge2Testnet', BRIDGE2)
const tx2 = await usdc2.transfer(BRIDGE2, DEPOSIT_AMOUNT)
console.log('deposit tx:', tx2.hash)
const rc2 = await tx2.wait()
console.log('deposit status:', rc2.status, 'block:', rc2.blockNumber)
console.log('USDC2 balance after deposit:', (await usdc2.balanceOf(wallet.address)).toString())
console.log('DONE. Verify credit at: POST https://api.hyperliquid-testnet.xyz/info {"type":"clearinghouseState","user":"' + wallet.address + '"}')
