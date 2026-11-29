import asyncio, json, re, sys
import urllib.request
from playwright.async_api import async_playwright

OUT = '/home/hatch/workspace/even-realities'
BASE = 'http://127.0.0.1:3101'

def get(path):
    with urllib.request.urlopen(BASE + path, timeout=15) as r:
        return json.load(r)

async def main():
    print('== HEALTH ==')
    h = get('/health')
    print(json.dumps(h))
    print('== STATE ==')
    s = get('/api/state')
    print('prices:', [(p['coin'], p['markPx'], round(p['chg24'], 2)) for p in s['prices']])
    print('news:', [(n['channel'], n.get('asset'), n['text'][:60]) for n in s['news']])
    print('portfolio value:', s['portfolio']['valueUsd'] if s['portfolio'] else None)
    emoji = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\U0001F1E6-\U0001F1FF\uFE0F\u200D]')
    print('news emoji count:', sum(len(emoji.findall(n['text'])) for n in s['news']))
    print('news items:', len(s['news']), '| asset tags:', [n.get('asset') for n in s['news']])

    print('== MOCK FLOW ==')
    async with async_playwright() as p:
        b = await p.chromium.launch(
            executable_path='/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
            args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        await pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
        await pg.wait_for_timeout(4000)
        await pg.screenshot(path=f'{OUT}/mock2-home-20261124.png')
        home = await pg.evaluate("document.body.innerText.slice(0, 600)")
        print('HOME:', repr(home))
        await pg.mouse.click(640, 400)  # TAP -> NEWS
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/mock2-news-20261124.png')
        news = await pg.evaluate("document.body.innerText.slice(0, 600)")
        print('NEWS:', repr(news))
        await pg.mouse.click(640, 400)  # TAP on news -> TRADE (linked asset)
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/mock2-trade-20261124.png')
        trade = await pg.evaluate("document.body.innerText.slice(0, 600)")
        print('TRADE:', repr(trade))
        await pg.mouse.dblclick(640, 400)  # 2xTAP -> confirm trade
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path=f'{OUT}/mock2-done-20261124.png')
        done = await pg.evaluate("document.body.innerText.slice(0, 600)")
        print('DONE:', repr(done))
        print('CONSOLE:', '\n'.join(logs[-12:]))
        await b.close()

    print('== LEDGER ==')
    led = json.load(open(f'{OUT}/server/positions.json'))
    print('trades:', len(led['trades']), '| last:', led['trades'][-1] if led['trades'] else None)
    print('positions:', led['positions'])

asyncio.run(main())
