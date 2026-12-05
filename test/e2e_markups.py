"""Markup export: the saved PDF carries one markup per open finding, on the right page, inside the page.
Run with the built app served on :8771 (see other e2e tests)."""
import asyncio, base64, json, subprocess, sys, tempfile
from playwright.async_api import async_playwright


async def grab(pg):
    d = await pg.evaluate("""async () => { const r = window.__mock.lastDownload; const d = r.data instanceof Blob ? new Uint8Array(await r.data.arrayBuffer()) : (typeof r.data === 'string' ? new TextEncoder().encode(r.data) : r.data);
      let s = ''; for (const b of d) s += String.fromCharCode(b); return { name: r.filename, b64: btoa(s) } }""")
    return d['name'], base64.b64decode(d['b64'])

def annots(pdf_bytes):
    with tempfile.NamedTemporaryFile(suffix='.pdf', delete=False) as f: f.write(pdf_bytes)
    r = subprocess.run(['node', 'test/annots.mjs', f.name], capture_output=True, text=True)
    if r.returncode: print(r.stderr[-800:])
    return json.loads(r.stdout)

async def run(b, load, label):
    pg = await b.new_page(viewport={'width': 1440, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    await pg.add_init_script(path='test/mock.js')
    await pg.goto('http://localhost:8771/index.html'); await pg.wait_for_timeout(800)
    await load(pg); await pg.wait_for_selector('.fcard', timeout=180000); await pg.wait_for_timeout(1500)
    open_n = await pg.evaluate("document.querySelector('.tabs [role=tab] .tab-n').textContent")
    await pg.click('button[aria-label=More]'); await pg.get_by_role('menuitem', name='Export markups for Bluebeam (PDF)').click()
    await pg.wait_for_selector('.toast', timeout=30000); toast = await pg.inner_text('.toast')
    name, data = await grab(pg)
    res = annots(data)
    await pg.click('button[aria-label=More]'); await pg.get_by_role('menuitem', name='Export issue list (CSV)').click(); await pg.wait_for_timeout(800)
    cname, cdata = await grab(pg)
    rows = cdata.decode().strip().split('\n')
    print(label, '| open:', open_n, '| toast:', toast.strip(), '| file:', name, '| pages:', res['pages'], '| markups:', len(res['annots']),
          '| all inside page:', all(a['inside'] for a in res['annots']), '| author ok:', all(a['author'] == 'Golden Permit' for a in res['annots']),
          '| csv rows:', len(rows) - 1, '| errors:', errs)
    for a in res['annots'][:12]: print('   ', a['p'], a['t'], a['c'][:70])
    assert not errs and res['annots'] and all(a['inside'] for a in res['annots'])
    await pg.close()

IMG = '/tmp/demo-plan.png'  # make it with: pdftoppm -png -r 140 -singlefile public/samples/Sample-Floor-Plan.pdf /tmp/demo-plan

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        await run(b, lambda pg: pg.evaluate('window.__gpDemo()'), 'demo')
        await run(b, lambda pg: pg.set_input_files('input[type=file]', 'test/three-sheet-set.pdf'), 'set')
        await run(b, lambda pg: pg.set_input_files('input[type=file]', IMG), 'image')
        await b.close()
asyncio.run(main())
