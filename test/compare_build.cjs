// Runs one plan set through a build and prints everything a reviewer sees, for comparing builds.
// node test/compare_build.cjs PORT FILE|DEMO [BRIEF_JSON]   (serve the build on PORT first)
const { chromium } = require('playwright');
const [port, file, brief] = [process.argv[2], process.argv[3], process.argv[4]];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs=[]; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html`); await p.evaluate((br)=>{localStorage.clear(); if(br) localStorage.setItem('gp:brief:v1', br);}, brief||''); await p.reload();
  await p.getByRole('button', { name: 'Upload a plan set' }).first().waitFor();
  if (file === 'DEMO') await p.evaluate(()=>window.__gpDemo());
  else { const fcP = p.waitForEvent('filechooser'); await p.getByRole('button', { name: 'Upload a plan set' }).first().click(); (await fcP).setFiles(file); }
  await p.locator('.scope-line').first().waitFor({ timeout: 240000 }); await p.waitForTimeout(3000);
  const out = [];
  out.push('META: ' + (await p.locator('.rtitle .meta').first().innerText()).replace(/\n/g,' '));
  out.push('VERDICT: ' + (await p.locator('.verdict-h, h2').first().innerText()));
  out.push('SCOPE: ' + (await p.locator('.scope-line').first().innerText()).replace(/\n/g,' '));
  out.push('FOOT: ' + await p.locator('.footnote').first().innerText().catch(()=>'-'));
  out.push('TABS: ' + (await p.getByRole('tab').allInnerTexts()).map(t=>t.replace(/\n/g,' ')).join(' | '));
  // every sheet's findings, expanded
  const sheets = await p.locator('select.sheet-select option').count();
  if (sheets) { await p.locator('body').click({ position: { x: 5, y: 450 } }).catch(()=>{}); for (let k = 0; k < sheets; k++) { await p.keyboard.press('['); await p.waitForTimeout(250); } await p.waitForTimeout(500); }
  for (let si = 0; si < Math.max(1, sheets); si++) {
    if (si > 0) { await p.locator('body').click({ position: { x: 5, y: 450 } }).catch(()=>{}); await p.keyboard.press(']'); await p.waitForTimeout(700); }
    out.push('SHEET[' + si + ']: ' + (await p.locator('.sheet-tag').first().innerText()));
    for (const c of await p.locator('.fcard').all()) { await c.locator('button.frow').click(); await p.waitForTimeout(150); out.push('FIX[' + si + ']: ' + (await c.innerText()).replace(/\n+/g,' | ').replace(/Add a note.*$/,'')); }
  }
  await p.getByRole('tab', { name: /Passed/ }).click(); await p.waitForTimeout(500);
  out.push('PASSED: ' + (await p.locator('[role=tabpanel], .panel-body, .side').last().innerText()).replace(/\n+/g,' | '));
  out.push('ERRORS: ' + (errs.join('|')||'none'));
  console.log(out.join('\n')); await b.close();
})();
