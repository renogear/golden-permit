"""Response letter: sample city comments -> drafted + typed responses -> exported PDF text. Built app on :8771."""
import asyncio, base64, subprocess, tempfile
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, h, tag in [(1440, 900, 'desktop'), (390, 844, 'phone')]:
            pg = await b.new_page(viewport={'width': w, 'height': h}); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
            await pg.add_init_script(path='test/mock.js')
            await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(800)
            await pg.evaluate('window.__gpDemo()'); await pg.wait_for_selector('.fcard', timeout=60000); await pg.wait_for_timeout(1200)
            # mark the crawlspace vent finding fixed: its comment gets a drafted response
            card = pg.locator('.fcard', has_text='Crawlspace').first
            # the demo opens its first finding on a timer; wait for that instead of guessing, so a click can't race it and toggle it shut
            try: await pg.wait_for_selector('.fcard.active', timeout=5000)
            except Exception: pass
            if 'active' not in (await card.get_attribute('class')): await card.locator('.frow').click()
            await pg.locator('.fcard.active button', has_text='Mark fixed').click(); await pg.wait_for_timeout(1400)
            await pg.get_by_role('tab', name='City').click(); await pg.wait_for_timeout(300)
            await pg.get_by_role('button', name='Try sample comments').click(); await pg.wait_for_timeout(500)
            drafted = await pg.locator('.respond textarea').first.input_value()
            await pg.locator('.respond textarea').nth(3).fill('Structural calculations and foundation plan by the engineer of record added.')
            await pg.locator('.respond-sheets input').nth(3).fill('S1.0, S1.1')
            bar = await pg.inner_text('.respond-bar')
            await pg.locator('.respond-bar').scroll_into_view_if_needed(); await pg.screenshot(path=f'/tmp/resp-{tag}.png')
            # wait for the file itself: the Mark fixed toast can still be on screen, so a toast alone doesn't mean the export finished
            await pg.evaluate('window.__mock.lastDownload = undefined')
            await pg.get_by_role('button', name='Export response letter').click()
            await pg.wait_for_function('window.__mock.lastDownload && /\\.pdf$/.test(window.__mock.lastDownload.filename)', timeout=30000)
            toast = await pg.inner_text('.toast')
            d = await pg.evaluate("""async () => { const r = window.__mock.lastDownload; const u = new Uint8Array(await r.data.arrayBuffer()); let s=''; for (const x of u) s += String.fromCharCode(x); return {name: r.filename, b64: btoa(s)} }""")
            f = tempfile.NamedTemporaryFile(suffix='.pdf', delete=False); f.write(base64.b64decode(d['b64'])); f.close()
            text = subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, text=True).stdout
            print(tag, '| drafted:', repr(drafted), '| bar:', ' '.join(bar.split()), '| toast:', toast.strip(), '| file:', d['name'], '| errors:', errs)
            for line in [l for l in text.splitlines() if l.strip()][:22]: print('   ', line.strip()[:110])
            assert 'Revised. See sheet A2.1.' in text and 'S1.0, S1.1' in text and 'Response needed' in text and not errs
            await pg.close()
        await b.close()
asyncio.run(main())
