"""Report PDF: it looks the same (rendered pages) and now carries a text layer, so it can be searched and copied.
Run with the built app served on :8771 (see other e2e tests)."""
import asyncio, base64, subprocess, sys, tempfile
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.add_init_script(path='test/mock.js')
        await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(800)
        await pg.set_input_files('input[type=file]', 'test/three-sheet-set.pdf'); await pg.wait_for_selector('.fcard', timeout=180000); await pg.wait_for_timeout(1500)
        first = max((await pg.locator('.fcard').first.inner_text()).split('\n'), key=len).strip()
        await pg.get_by_role('button', name='Export report').first.click()
        await pg.wait_for_function('window.__mock.lastDownload && /\\.pdf$/.test(window.__mock.lastDownload.filename)', timeout=60000)
        b64 = await pg.evaluate("""async () => { const d = new Uint8Array(await window.__mock.lastDownload.data.arrayBuffer()); let s=''; for (const c of d) s += String.fromCharCode(c); return btoa(s) }""")
        with open('/tmp/report-e2e.pdf', 'wb') as f: f.write(base64.b64decode(b64))
        text = subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, text=True).stdout
        norm = lambda s: ' '.join(s.split()).lower()
        print('first finding:', first, '| in PDF text:', norm(first)[:40] in norm(text), '| pages:', text.count('\f'), '| text chars:', len(text), '| errors:', errs)
        assert not errs and len(text) > 2000 and norm(first)[:40] in norm(text)
        await b.close()
asyncio.run(main())
