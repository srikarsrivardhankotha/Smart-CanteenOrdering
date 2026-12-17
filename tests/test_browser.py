# 1. Imports and setup for an isolated browser test.
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
import mimetypes, csv
import os, tempfile, shutil

# Resolve project path and create a temporary artifact directory.
d = Path(__file__).resolve().parents[1]
artifacts = tempfile.TemporaryDirectory()
out = Path(artifacts.name)

# 2. Launch Chromium and collect JavaScript errors.
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"), args=['--no-sandbox'])
    page = b.new_page(viewport={'width': 1200, 'height': 900})
    page.set_default_timeout(3500)
    faults = []
    page.on('pageerror', lambda e: faults.append(str(e)))

    # Serve bundled project files from an isolated test origin.
    def serve(route):
        path = urlparse(route.request.url).path.lstrip('/') or 'index.html'
        f = d / path
        if f.is_file():
            route.fulfill(path=str(f), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
        else:
            route.fulfill(status=404, body='missing')
    page.route('https://canteen.test/**', serve)
    page.goto('https://canteen.test/')
    g = page.locator

    # 3. Reusable interaction and assertion helpers.
    def click(id):
        g('#' + id).click()
    def tab(name):
        page.get_by_role('button', name=name, exact=True).click()
    def demo(n):
        if not g('.demo').get_attribute('open') == '' :
            g('.demo summary').click()
        g('[data-sample="' + str(n) + '"]').click()
    def quantity(id, value):
        field = g('[data-qty="' + id + '"]')
        field.fill(str(value))
        field.press('Tab')
    def total(v):
        expect(g('#totals .total')).to_contain_text(v)
    def stock(values):
        for i, value in enumerate(values):
            expect(g('#inventory progress').nth(i)).to_have_attribute('value', str(value))
    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('tiffin-counter-v1'))")

    # 4. Check rendering and responsive navigation.
    expect(g('.product')).to_have_count(3)
    for w in [375, 768, 1200]:
        page.set_viewport_size({'width': w, 'height': 900})
        for name in ['Inventory', 'Order history', 'Sales report', 'Order desk']:
            tab(name)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (w, name)

    # 5. Test menu search and persisted theme selection.
    expect(g('#combo')).to_be_checked()
    g('#menu-search').fill('DOS')
    expect(g('.product')).to_have_count(1)
    g('#menu-search').fill('none')
    expect(g('#cards')).to_contain_text('No menu items')
    g('#menu-search').fill('')
    click('theme')
    page.reload()
    expect(g('html')).to_have_attribute('data-bs-theme', 'dark')
    click('theme')

    # 6. Test combo pricing and cart quantity validation.
    click('add-combo')
    total('₹120.75')
    for invalid in ['0', '-1', '1.5', '11']:
        quantity('biryani', invalid)
        expect(g('[data-qty=biryani]')).to_have_value('1')
    quantity('biryani', 10)
    expect(g('#add-combo')).to_be_disabled()
    page.once('dialog', lambda dialog: dialog.dismiss())
    click('clear-cart')
    expect(g('[data-qty=biryani]')).to_have_value('10')
    page.once('dialog', lambda dialog: dialog.accept())
    click('clear-cart')
    expect(g('#place')).to_be_disabled()

    # 7. Test sample orders, coupon errors, cash and exact change.
    demo(1)
    total('₹378.00')
    click('remove-coupon')
    total('₹420.00')
    g('#coupon').fill('BAD')
    g('#coupon-form button').first.click()
    expect(g('#notice')).to_contain_text('Unknown coupon')
    g('#coupon').fill('hcl10')
    g('#coupon-form button').first.click()
    click('combo')
    total('₹349.65')
    page.reload()
    total('₹349.65')
    g('#cash').fill('100')
    click('place')
    expect(g('#notice')).to_contain_text('Insufficient cash')
    g('#cash').fill('500')
    expect(g('#change')).to_contain_text('₹150.35')
    page.evaluate('window.scrollTo(0,0)')
    page.screenshot(path=out / 'upgrade-desk.png')
    g('.payment').screenshot(path=out / 'upgrade-payment.png')

    # 8. Complete checkout, verify stored tender data and update inventory.
    click('place')
    expect(g('#notice')).to_contain_text('Order 1 placed')
    assert saved()['bills'][0]['tender']['change'] == 15035
    demo(2)
    total('₹94.50')
    expect(g('#coupon-message')).to_contain_text('not applicable')
    g('#method').select_option('UPI')
    click('place')
    expect(g('#notice')).to_contain_text('Order 2 placed')
    page.reload()

    # 9. Validate sales totals and CSV export.
    stock([8, 7, 13])
    tab('Sales report')
    for t in ['₹444.15', '₹490.00', '₹67.00', '₹21.15', '₹222.08', 'Veg Biryani']:
        expect(g('#report')).to_contain_text(t)
    page.locator('#report-view').screenshot(path=out / 'upgrade-report.png')
    g('#report .report-table').first.screenshot(path=out / 'upgrade-bars.png')
    with page.expect_download() as dl:
        click('export')
    rows = list(csv.reader(dl.value.path().open(encoding='utf-8-sig')))
    assert ['Veg Biryani', '2', '240.00', '8'] in rows
    assert rows[-1][0] == '#002' and rows[-1][2] == 'UPI' and rows[-2][-1] == '150.35'

    # 10. Search order history and test receipt printing.
    tab('Order history')
    for query in ['#002', 'upi', 'Veg Biryani']:
        g('#history-search').fill(query)
        expect(g('#history details')).to_have_count(1)
    g('#history-search').fill('nonexistent')
    expect(g('#history')).to_contain_text('No orders')
    g('#history-search').fill('#001')
    g('#history summary').click()
    page.evaluate('window.print=()=>window.printCalls=(window.printCalls||0)+1')
    g('[data-print="1"]').click()
    expect(g('#print-area')).to_contain_text('₹150.35')
    page.emulate_media(media='print')
    expect(g('#print-area')).to_be_visible()
    expect(g('main')).to_be_hidden()
    page.emulate_media(media='screen')
    tab('Order desk')
    click('print-last')
    expect(g('#print-area')).to_contain_text('UPI')
    # Simulate a real earlier-version bill and ensure migration does not invent a tender.
    page.evaluate("""() => {const s=JSON.parse(localStorage.getItem('tiffin-counter-v1'));delete s.comboEnabled;delete s.bills[0].tender;localStorage.setItem('tiffin-counter-v1',JSON.stringify(s))}""")
    page.reload()
    expect(g('#combo')).to_be_checked()
    tab('Order history')
    expect(g('#history')).to_contain_text('Unrecorded')

    # 11. Verify sold-out stock and demo reset behaviour.
    tab('Order desk')
    tab('Add Masala Dosa')
    quantity('dosa', 7)
    g('#method').select_option('Card')
    click('place')
    tab('Inventory')
    expect(g('#inventory')).to_contain_text('Sold out')
    stock([8, 0, 13])
    tab('Order desk')
    demo(1)
    expect(g('#notice')).to_contain_text('Stock limit')
    page.once('dialog', lambda dialog: dialog.dismiss())
    click('reset')
    stock([8, 0, 13])
    page.once('dialog', lambda dialog: dialog.accept())
    click('reset')
    stock([10, 10, 20])
    expect(g('#combo')).not_to_be_checked()
    demo(1)
    click('place')
    demo(2)
    click('place')
    tab('Sales report')
    expect(g('#report')).to_contain_text('₹472.50')

    # 12. Ensure no JavaScript errors occurred and clean up.
    assert not faults, faults
    print('Passed baseline and combo totals, cash/UPI/card, receipts and CSV, stock, searches, theme, reset, migration, real LocalStorage reload, and all four views at 375/768/1200.')
    b.close()
    artifacts.cleanup()
