import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1440,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append('ERR: '+str(e)[:300]))
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(1200)
        await pg.get_by_role('button', name="See it catch an error").first.click(); await pg.wait_for_timeout(6000)
        await pg.screenshot(path='/home/claude/gp2/s7_demo.png')
        t=await pg.inner_text('aside'); print(t[:1800].replace('\n',' | '))
        print('\n'.join(errs)); await b.close()
asyncio.run(main())
