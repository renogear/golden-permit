import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1600,'height':900}, device_scale_factor=1)
        pg = await ctx.new_page(); await pg.add_init_script(path='/home/claude/capture/film-mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(1500)
        out={}
        r=await pg.locator('.side-brand .wordmark').bounding_box(); out['sidebrand']=r
        out['tittle']=await pg.locator('.side-brand .wm-i i').bounding_box()
        await pg.locator('.shell input[type=file]').set_input_files('/home/claude/capture/Plan-F-ADU.pdf')
        await pg.wait_for_selector('.rbar', timeout=120000); await pg.wait_for_timeout(3500)
        out['verdict']=await pg.locator('.verdict-h').bounding_box()
        async def state(name, text):
            card = pg.locator('.fcard', has_text=text).first
            if 'active' not in (await card.get_attribute('class') or ''):
                await card.locator('.frow').click()
            await pg.wait_for_timeout(250)
            await pg.evaluate("(() => { const c = document.querySelector('.fcard.active'); const b = document.querySelector('.panel-body'); if (c && b) b.scrollTop += c.getBoundingClientRect().top - b.getBoundingClientRect().top - 44 })()")
            await pg.wait_for_timeout(1600)
            clouds = await pg.evaluate("""[...document.querySelectorAll('svg path.cloud')].map(p => { const r = p.getBoundingClientRect(); return {cls: p.getAttribute('class'), x: r.x, y: r.y, w: r.width, h: r.height} }).filter(c => c.w > 4 && c.x < 1600 && c.y < 900)""")
            o={'clouds':clouds}
            for k,sel in [('measured','.fcard.active .mtable'),('code','.fcard.active .code-chip'),('fix','.fcard.active .fix'),('fixbtn','.fcard.active .btn-gold')]:
                o[k]=await pg.locator(sel).first.bounding_box()
            out[name]=o
        await state('dim','dimension string'); await state('door','Door 3'); await state('egress','escape windows')
        json.dump(out, open('/home/claude/capture/boxes.json','w'), indent=1)
        await b.close()
asyncio.run(main())
