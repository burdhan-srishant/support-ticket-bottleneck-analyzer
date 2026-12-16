import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.env.DEMO_URL ?? 'http://127.0.0.1:8090/';
const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  for (const width of [1280, 375, 320]) {
    const page = await browser.newPage({ viewport:{width,height:840}, reducedMotion:'reduce', acceptDownloads:true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {if (r.url().startsWith(url) && r.status()>=400) errors.push(r.url());});
    await page.goto(url);
    await page.getByRole('status').filter({hasText:'112 tickets in view'}).waitFor();
    await page.locator('#route-list article').first().getByRole('heading',{name:'Triage to Specialist'}).waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button',{name:'Export CSV'}).click();
    const file = await download;
    assert.equal(file.suggestedFilename(),'queue-signal-breaches.csv');
    const csv = await readFile(await file.path(),'utf8');
    assert.match(csv,/"Ticket","Issue","Priority"/);
    assert.equal(csv.trim().split('\r\n').length - 1,Number(await page.locator('#breaches').innerText()));
    const more = page.getByRole('button',{name:'Show more tickets'});
    if (await more.count()) {
      await more.click();
      assert.match(await page.locator(':focus').innerText(),/^QS-/);
    }
    await page.getByRole('button',{name:/Account access/}).click();
    assert.equal(await page.locator('#issue').inputValue(),'Account access');
    assert.equal(await page.getByRole('button',{name:/Account access/}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('button',{name:/Account access/}).evaluate(el => el===document.activeElement),true);
    await page.getByLabel('Opened in').selectOption('7');
    await page.getByLabel('Priority',{exact:true}).selectOption('urgent');
    assert.ok(Number(await page.locator('#volume').innerText()) < 112);
    await page.getByRole('button',{name:'Reset filters'}).click();
    assert.equal(await page.locator('#volume').innerText(),'112');
    await page.getByText('Read the report SQL',{exact:true}).click();
    assert.match(await page.locator('#sql-source').innerText(),/WITH cohort AS/);
    const horizontal = await page.evaluate(() => ({
      viewport:innerWidth, page:document.documentElement.scrollWidth,
      outliers:[...document.querySelectorAll('body *')].filter(el => {
        const rect=el.getBoundingClientRect();
        return rect.right > innerWidth + 1 && !el.closest('.table-scroll, pre, svg');
      }).map(el => el.id || el.className || el.tagName).slice(0,12),
    }));
    assert.ok(horizontal.page <= horizontal.viewport,JSON.stringify(horizontal));
    assert.deepEqual(errors,[]);
    console.log('Browser workflow passed at ' + width + 'px');
    await page.close();
  }
} finally { await browser.close(); }
