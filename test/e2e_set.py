# Serve dist/ on :8771. Checks that the three-sheet set is read as a whole.
import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(1000)
        await pg.set_input_files('input[type=file]', 'test/three-sheet-set.pdf'); await pg.wait_for_selector('aside', timeout=30000); await pg.wait_for_timeout(800)
        await pg.get_by_text('checks passed').first.click(); await pg.wait_for_timeout(300)
        print((await pg.inner_text('aside')).replace('\n',' | ')[:2500])
        await pg.screenshot(path='/tmp/set.png')
        print('\n'.join(errs)); await b.close()
asyncio.run(main())
