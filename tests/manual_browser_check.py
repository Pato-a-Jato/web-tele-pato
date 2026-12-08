from pathlib import Path
import mimetypes
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'site'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def local(route):
        from urllib.parse import urlparse
        u=urlparse(route.request.url)
        if u.hostname!='pj.test':
            return route.abort()
        file=ROOT/(u.path.lstrip('/') or 'index.html')
        if not file.is_file():return route.fulfill(status=404,body='Not found')
        route.fulfill(status=200,body=file.read_bytes(),content_type=mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
    page.route('**/*',local)
    page.goto('http://pj.test/')
    page.wait_for_function("document.querySelector('#m-rpm')?.textContent !== '—'")
    page.locator('#customize').click()
    page.locator('#metric-options label').filter(has_text='Lambda (bruto)').locator('input').check()
    page.locator('#metric-apply').click()
    assert page.locator('#metrics #m-lambda_raw').count()==1
    assert page.locator('#metrics [data-metric-id="tps_percent"] .label').inner_text()=='TPS'
    assert page.locator('h1').inner_text()=='Telemetria'
    page.locator('#arrange').click()
    cards=page.locator('#metrics > [data-metric-id]')
    order=lambda:cards.evaluate_all('(items)=>items.map(e=>e.dataset.metricId)')
    before=order()
    source=cards.nth(0).locator('[data-action="handle"]').bounding_box()
    target=cards.nth(2).bounding_box()
    page.mouse.move(source['x']+source['width']/2,source['y']+source['height']/2)
    page.mouse.down()
    page.mouse.move(target['x']+target['width']/2,target['y']+target['height']/2,steps=12)
    page.mouse.up()
    assert order()==[before[1],before[2],before[0],*before[3:]]
    cards.nth(2).locator('[data-action="prev"]').click()
    assert order()==[before[1],before[0],before[2],*before[3:]]
    page.locator('#metrics [data-metric-id="lambda_raw"] [data-action="remove"]').click()
    assert 'lambda_raw' not in order()
    expected=order()
    page.locator('#arrange').click()
    page.reload()
    page.wait_for_function("document.querySelector('#m-rpm')?.textContent !== '—'")
    assert order()==expected
    page.locator('#series-select').click()
    page.locator('#series-options label').filter(has_text='Temperatura do motor').locator('input').check()
    page.locator('#series-apply').click()
    assert 'Temperatura do motor' in page.locator('#series-controls').inner_text()
    page.locator('#export').click()
    page.locator('#export-none').click()
    page.locator('#export-options label').filter(has_text='Rotação do motor').locator('input').check()
    with page.expect_download() as d:page.locator('#export-csv').click()
    text=Path(d.value.path()).read_text();assert text.splitlines()[0]=='source,timestamp_ms,timestamp_utc,boot_id,sequence,rpm'
    with page.expect_download() as d:page.locator('#export-html').click()
    report=Path(d.value.path()).read_text();assert 'Reproduzir' in report
    offline=browser.new_page();offline.on('pageerror',lambda e:errors.append(str(e)));offline.set_content(report);offline.wait_for_selector('#charts canvas');offline.locator('#seek').evaluate('(e)=>{e.value=e.max;e.dispatchEvent(new Event("input"));}');assert offline.locator('#values').inner_text().startswith('Rotação do motor')
    page.locator('#export-close').click()
    # Simulated session only. Dialog input needs secure context for randomUUID, browser route pj.test-like secure host flag not set.
    assert not errors, errors
    browser.close()
    print('Chromium: indicadores, seleção de séries, CSV e HTML interativo aprovados (rede externa bloqueada).')
