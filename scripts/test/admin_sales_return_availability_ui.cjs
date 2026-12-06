// Verify the admin return form with read/write responses isolated from Supabase.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');

const admin = 'my-client/pages/admin/';
const modulePath = admin + 'modules/orders/';
const read = path => fs.readFileSync(path, 'utf8');

(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.route('http://localhost:3001/', route => route.fulfill({
            contentType: 'text/html; charset=utf-8',
            body: '<!doctype html><html lang="vi"><body class="admin-body"></body></html>'
        }));
        await page.goto('http://localhost:3001/');
        await page.evaluate(html => { document.body.innerHTML = html; }, read(modulePath + 'orders.html'));
        for (const file of ['admin.css', 'admin-components.css', 'modules/orders/orders.css']) {
            await page.addStyleTag({ content: read(admin + file) });
        }
        await page.evaluate(() => {
            window.writes = [];
            window.activeReturn = {
                id: 'existing-return', request_status: 'pending', reason: 'Hư hỏng khi vận chuyển',
                updated_at: 'return-version', lines: [{ sales_order_detail_id: 'line', quantity: 1 }]
            };
            window.latest = {
                id: 'SO-TEST', rawId: 'order', updatedAt: 'fresh', rawStatus: 'completed',
                customerName: 'Khách kiểm thử', phone: '0900000000', total: 1550000,
                products: [{ lineId: 'line', name: 'Máy cho ăn', sku: 'SKU-TEST', price: 1550000, quantity: 1, stock: 49 }],
                returnRequests: [activeReturn]
            };
            window.PawpalOrders = {
                state: { orders: [{ ...latest, updatedAt: 'cached', returnRequests: [] }] },
                controllers: {}, helpers: { showToast() {} },
                fetchOrdersData: async () => {}, fetchProductsData: async () => {}
            };
            window.PawpalOrdersModule = {};
            window.PawpalOrderV1 = { orders: async ({ id }) => id === latest.rawId ? [latest] : [] };
            window.getSupabaseClient = () => ({
                rpc: async (name, args) => {
                    writes.push({ name, args });
                    return window.failSave
                        ? { error: { message: 'Returned quantity exceeds sold quantity' } }
                        : { data: args.p_return_id };
                }
            });
        });
        const list = read(modulePath + 'subtabs/tab-order-list.js');
        const openers = list.slice(list.indexOf('    let rmaOpenVersion'), list.indexOf('    window.PawpalOrdersModule.openComplaintModule'));
        await page.addScriptTag({ content: `(function() {
            const {state} = window.PawpalOrders;
            const formatVND = String, showToast = () => {};
            ${openers}
        })();` });
        await page.addScriptTag({ content: read(modulePath + 'subtabs/tab-order-detail.js') });
        const open = () => page.evaluate(() => PawpalOrdersModule.openReturnRefundModal('SO-TEST'));
        const modal = page.locator('#modalReturnRefund');
        const choose = modal.locator('.rma-item-select-checkbox');
        const quantity = modal.locator('.rma-item-qty-input');
        const save = modal.locator('#btnSubmitRmaTicket');

        // A fresh pending return consumes the full sale even when replacement stock exists.
        await open();
        assert.equal(await choose.isDisabled(), true);
        assert.equal(await quantity.inputValue(), '0');
        assert.equal(await save.isDisabled(), true);
        assert.equal(await modal.locator('#rmaNewReturnInspection').isVisible(), false);
        assert.match(await modal.locator('#rmaAvailability').textContent(), /đã có phiếu đổi trả đang chờ/);
        await page.locator('#btnOpenPendingRma').click();
        assert.equal(await modal.isVisible(), false);
        assert.match(await page.locator('#salesReturnReceiptMeta').textContent(), /Hư hỏng khi vận chuyển/);
        assert.equal(await page.evaluate(() => writes.length), 0);
        await page.locator('#salesReturnSaleable').selectOption('false');
        await page.locator('#salesReturnReceived').check();
        await page.locator('#salesReturnReceiptReason').fill('Đã kiểm định, hàng hỏng');
        await page.locator('#btnSaveSalesReturnReceipt').click();
        await page.locator('#modalSalesReturnReceipt').waitFor({ state: 'hidden' });
        const receipt = await page.evaluate(() => writes.shift());
        assert.equal(receipt.args.p_action, 'receive');
        assert.equal(receipt.args.p_return_id, 'existing-return');
        assert.equal(receipt.args.p_expected_updated_at, 'return-version');
        assert.equal(receipt.args.p_details.saleable, false);

        // Only active requests for the same sale line count. Limit input to the unclaimed units.
        await page.evaluate(() => {
            latest.products[0].quantity = 3;
            latest.products[0].stock = 0;
            latest.returnRequests.push(
                { request_status: 'rejected', lines: [{ sales_order_detail_id: 'line', quantity: 2 }] },
                { request_status: 'cancelled', lines: [{ sales_order_detail_id: 'line', quantity: 1 }] },
                { request_status: 'received', lines: [{ sales_order_detail_id: 'different-line', quantity: 1 }] }
            );
        });
        await open();
        assert.equal(await page.locator('#btnOpenPendingRma').isVisible(), false);
        assert.equal(await modal.locator('#rmaNewReturnInspection').isVisible(), true);
        assert.equal(await quantity.getAttribute('max'), '2');
        await choose.check();
        await quantity.fill('3');
        await save.click();
        assert.match(await page.locator('#rmaSaveError').textContent(), /từ 1 đến 2/);
        assert.equal(await page.evaluate(() => writes.length), 0);
        await quantity.fill('2');
        await page.evaluate(() => { window.failSave = true; });
        await save.click();
        assert.match(await page.locator('#rmaSaveError').textContent(), /đã thay đổi/);
        assert.equal(await quantity.inputValue(), '2');
        await page.evaluate(() => { window.failSave = false; });
        await save.click();
        await modal.waitFor({ state: 'hidden' });
        const saved = await page.evaluate(() => writes[1]);
        assert.equal(saved.name, 'save_admin_sales_return');
        assert.equal(saved.args.p_expected_updated_at, 'fresh');
        assert.deepEqual(saved.args.p_details.lines, [{ line_id: 'line', quantity: 2 }]);
        console.log('PASS RMA eligibility, existing return routing, quantity validation, and server conflict.');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
