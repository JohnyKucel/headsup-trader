import asyncio, json
from playwright.async_api import async_playwright

OUT = '/home/hatch/workspace/even-realities'

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        await pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
        await pg.wait_for_timeout(4000)
        await pg.screenshot(path=f'{OUT}/mock-home-20261124.png')
        body1 = await pg.evaluate("document.body.innerText.slice(0, 600)")
        await pg.mouse.click(640, 400)  # TAP -> NEWS
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/mock-news-20261124.png')
        body2 = await pg.evaluate("document.body.innerText.slice(0, 600)")
        await pg.mouse.click(640, 400)  # TAP -> TRADE
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/mock-trade-20261124.png')
        body3 = await pg.evaluate("document.body.innerText.slice(0, 600)")
        await pg.mouse.dblclick(640, 400)  # 2xTAP -> confirm trade
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path=f'{OUT}/mock-done-20261124.png')
        body4 = await pg.evaluate("document.body.innerText.slice(0, 600)")
        print('HOME:', repr(body1))
        print('NEWS:', repr(body2))
        print('TRADE:', repr(body3))
        print('DONE:', repr(body4))
        print('CONSOLE:', '\n'.join(logs[-15:]))
        await b.close()

asyncio.run(main())
