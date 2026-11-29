# HeadsUp Trader — Even Realities Heads Up

Live Hyperliquid testnet prices (BTC / ETH / SOL) + a Telegram news digest +
one-tap trading, on Even Realities G2 glasses.

**Status: testnet only. Paper trading mode. Not financial advice.**

## What it is

HeadsUp Trader puts a trader's essentials on smart glasses:

- **HOME** — big live prices for BTC, ETH and SOL, plus paper portfolio
  value and PnL. A static TESTNET label is on every screen.
- **NEWS** — a Telegram digest: one headline, one line, with an asset tag
  (BTC / ETH / SOL), rotating every 15 seconds.
- **TRADE** — one-tap trade for the asset on screen. Two taps confirm
  (select size, confirm). Every filled trade is labelled PAPER.
- **Linkage (the key feature)** — tapping a news item opens the TRADE
  screen for that news item's asset. News is not a separate tab; it is
  the entry point to trading. This is the basis for the Best Telegram
  Integration claim.

## Tracks

- **02 Crypto & DeFi** (primary)
- **01 Messaging & News** (secondary — the Telegram digest + news-to-trade
  linkage)

DoraHacks submission deadline: **30 Nov 2026, 02:59 WIB**.

## Testnet executor — honest status

- The Hyperliquid testnet executor is **built** (`server/hl-executor.mjs`):
  EIP-712 order signing with ethers v6, phantom-agent domain, testnet-only
  guard, live asset indices, $10 notional, aggressive IOC limit orders.
- Signing is **verified end-to-end**: a corrupted-signature replay of a
  real dry-run payload was rejected with a different recovered address,
  proving the exchange recovers our throwaway wallet from the signature.
- **Funding is blocked**: the official testnet faucet (`claimDrip`)
  refuses the throwaway wallet — it requires the same address to have
  deposited on Hyperliquid mainnet first (real money). That decision
  belongs to the project owner; no mainnet funds were used.
- Current mode is therefore **PAPER**: orders fill against a local
  ledger (`server/positions.json`), no real funds move. The executor
  activates automatically once the testnet wallet holds a withdrawable
  balance.

## Demo video

`video/out/headsup-trader-demo.mp4` — 90 seconds, 1280×720, 30 fps,
H.264, 1.5 MB. Six beats: Hook, HOME, NEWS, LINKAGE (tap [BTC] news →
TRADE screen), TRADE (2-tap confirm → FILLED, labelled PAPER), Closing
(tracks + honest executor status). No emoji in video text (the G2 font
has no emoji glyphs). All prices and headlines shown are real values
from the app and from verified 24 Nov 2026 news; no trade is presented
as live and no win is claimed.

Re-render locally (Remotion 4.0.547, React 19, Node 24):

```bash
cd video
npx remotion render HeadsUpTraderDemo out/headsup-trader-demo.mp4
```

## Architecture

```
app/            Vite + Even Hub SDK 0.0.10 (glasses app, TypeScript)
server/         Node backend :3101 (Hyperliquid testnet prices,
                Telegram digest, paper ledger, testnet executor)
simulator       Even Hub simulator :18765 (xvfb, automation-port)
video/          Remotion demo-video project (source + MP4)
```

## How to run

```bash
bash recover-stack.sh   # installs libs if missing, starts backend + Vite + simulator
```

- Backend health: `curl http://127.0.0.1:3101/health`
- App (Vite dev): `http://127.0.0.1:5173`
- Simulator automation port: `127.0.0.1:18765`

The stack does not survive VM replacement; `recover-stack.sh` restores
it in ~2 minutes (local .deb cache, no download needed).

## Files

- `NOTES.md` — build log, quirks, verification numbers (§11–§14)
- `REVIEW-BRIEF.md` — what was built for review, and the 3 review questions
- `server/hl-executor.mjs` — Hyperliquid testnet executor (EIP-712)
- `server/hl-dryrun-20261124.json` — signing control-test record (no keys)
- `video/src/Composition.tsx` — demo video scenes + composition
- `video/out/headsup-trader-demo.mp4` — demo video (90 s)
