"""Linkage test: prove TAP on a NEWS item with asset=BTC resets TRADE to BTC LONG,
even when tradeIdx was left on ETH LONG. Flow (mock, click=TAP, dblclick=2xTAP):
HOME -> NEWS -> TRADE (cycle TAP x2 to ETH LONG) -> 2xTAP confirm (paper trade)
-> DONE -> TAP -> HOME -> NEWS, wait for rotation to the BTC-tagged item
-> TAP -> TRADE must show LONG BTC (linkage reset), not LONG ETH.
"""
import asyncio, json, urllib.request
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:3101'

def get(path):
    with urllib.request.urlopen(BASE + path, timeout=15) as r:
        return json.load(r)

async def main():
    s = get('/api/state')
    btc_idx = next((i for i, n in enumerate(s['news']) if n.get('asset') == 'BTC'), None)
    print('news assets:', [n.get('asset') for n in s['news']], '| BTC item idx:', btc_idx)
    if btc_idx is None:
        print('NO BTC-tagged news right now — linkage test inconclusive, retry later')
        return
    async with async_playwright() as p:
        b = await p.chromium.launch(
            executable_path='/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
            args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        await pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
        await pg.wait_for_timeout(4000)
        body = lambda: pg.evaluate("document.body.innerText")
        await pg.mouse.click(640, 400)   # HOME -> NEWS
        await pg.wait_for_timeout(1200)
        await pg.mouse.click(640, 400)   # NEWS -> TRADE (BTC LONG, idx 0)
        await pg.wait_for_timeout(1200)
        await pg.mouse.click(640, 400)   # TRADE: idx 1 BTC SHORT
        await pg.wait_for_timeout(800)
        await pg.mouse.click(640, 400)   # TRADE: idx 2 ETH LONG
        await pg.wait_for_timeout(800)
        print('TRADE before confirm:', repr(await body()))
        await pg.mouse.dblclick(640, 400)  # 2xTAP confirm SOL LONG paper
        # wait for the DONE screen explicitly (trade POST can take seconds
        # when the price/withdrawable caches are cold — do NOT click onward
        # while still on TRADE, or the TAP cycles the option instead)
        try:
            await pg.wait_for_function(
                "() => document.body.innerText.includes('FILLED') || document.body.innerText.includes('TRADE FAILED')",
                timeout=20000)
        except Exception:
            print('TIMEOUT waiting for DONE — body:', repr(await body()))
            await b.close()
            return
        print('DONE:', repr(await body()))
        await pg.mouse.click(640, 400)   # DONE -> HOME
        await pg.wait_for_timeout(1200)
        await pg.mouse.click(640, 400)   # HOME -> NEWS (rotation idx reset to 0 on entry)
        # wait for rotation to reach the BTC item (15s per step)
        wait_s = btc_idx * 15 + 2
        print(f'waiting {wait_s}s for rotation to item {btc_idx}...')
        await pg.wait_for_timeout(wait_s * 1000)
        print('NEWS now:', repr(await body()))
        await pg.mouse.click(640, 400)   # TAP on BTC news -> TRADE
        await pg.wait_for_timeout(1500)
        trade = await body()
        print('TRADE after news TAP:', repr(trade))
        print('LINKAGE:', 'PASS — TRADE reset to BTC LONG' if 'LONG BTC' in trade else 'FAIL — did not reset to BTC')
        await b.close()

asyncio.run(main())
