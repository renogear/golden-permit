"""Not an issue: one tap on a reason saves it as a note and hides the reasons; Mark fixed says "Marked fixed", never "Sealed".
Run with the built app served on :8771 (scripts/e2e.sh)."""
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        await pg.add_init_script(path='test/mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_load_state('networkidle')
        await pg.set_input_files('input[type=file]', 'public/samples/sample-plan-set.pdf'); await pg.wait_for_selector('.fcard'); await pg.wait_for_timeout(1500)
        if not await pg.locator('.fcard.active').count(): await pg.locator('.fcard .frow').first.click(); await pg.wait_for_timeout(400)
        await pg.locator('.fcard.active button', has_text='Not an issue').click(); await pg.wait_for_timeout(500)
        before = await pg.locator('.why-chips .chip').count()
        await pg.locator('.why-chips .chip', has_text='Misread the drawing').click(); await pg.wait_for_timeout(500)
        after = await pg.locator('.why-chips .chip').count(); note = await pg.locator('.fcard.active').get_by_text('Not an issue: Misread the drawing').count()
        await pg.locator('.fcard.active button', has_text='Reopen').click(); await pg.wait_for_timeout(500)
        reopened = await pg.locator('.why-chips .chip').count()
        await pg.locator('.fcard.active button', has_text='Mark fixed').click(); await pg.wait_for_timeout(300)
        toast = await pg.locator('.toast').first.inner_text() if await pg.locator('.toast').count() else ''
        print('reasons:', before, '-> after tap', after, '| note saved:', note, '| after reopen:', reopened, '| toast:', toast.split(chr(10))[0])
        assert before == 4 and after == 0 and note == 1 and reopened == 0
        assert toast.startswith('Marked fixed') and 'Sealed' not in toast
        await b.close()
asyncio.run(main())
