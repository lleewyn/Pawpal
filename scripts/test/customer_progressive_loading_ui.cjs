const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const playwright = process.env.PAWPAL_PLAYWRIGHT || 'D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright';
const { chromium } = require(playwright);
const root = path.resolve(__dirname, '../../my-client');
const origin = 'http://pawpal.test';
const fixture = {
    id: 'product-1', name: 'Món thử', brand: 'Me-O', description: 'Mô tả', category: 'food-dry',
    price: 12000, inStock: true, image: '/image.png', dbId: 'service-1', serviceId: 'SPA-1',
    petType: 'Chó', weightClass: 'Mọi cân nặng', hasPrice: true
};

async function serve(page) {
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('fixture-started')) {
            sessionStorage.setItem('fixture-started', 'yes');
            localStorage.setItem('pawpal_current_user', JSON.stringify({ id: 'A', name: 'Cached customer', role: 'customer' }));
        }
        window.calls = [];
        window.gates = {};
        window.gate = name => {
            window.calls.push(name);
            return new Promise((resolve, reject) => { window.gates[name] = { resolve, reject }; });
        };
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('supabase-js')) {
            return route.fulfill({ contentType:'text/javascript', body:`
                window.supabase = { createClient() {
                    const owner = JSON.parse(localStorage.getItem('pawpal_current_user'))?.id;
                    const user = { id:'auth-' + owner };
                    const channel = { on() { return this; }, subscribe() { return this; } };
                    return {
                        auth: {
                            onAuthStateChange(callback) { queueMicrotask(() => callback('INITIAL_SESSION', { user })); },
                            async getSession() { return { data:{ session:{ user } } }; },
                            async getUser() { return { data:{ user } }; }
                        },
                        channel: () => channel, removeChannel: async () => {}, removeAllChannels: async () => {},
                        async rpc(name) {
                            if (name === 'get_public_site_notices') return { data:[] };
                            calls.push('rpc:' + name);
                            return { data:{ enabled:false, customer_id:owner, rows:[] } };
                        }
                    };
                } };` });
        }
        if (url.origin !== origin) return route.abort();
        const send = (body, contentType = 'text/javascript') => route.fulfill({ body, contentType });
        switch (url.pathname) {
        case '/scripts/shared/data-loader.js':
            return send(`window.DataLoader = {
                loadProducts: async () => { await gate('catalog'); return [${JSON.stringify(fixture)}]; },
                loadServices: async () => { await gate('catalog'); return [${JSON.stringify({...fixture, category:'spa'})}]; }
            };`);
        case '/scripts/api/api.js':
            return send(`export const API = {
                getUserWishlist: id => gate('wishlist-' + id),
                toggleWishlist: (_, id) => gate('toggle-' + id)
            };`);
        case '/scripts/shared/customer-auth.js':
            return send('window.PawpalCustomerAuth = {request: () => gate("me"), cleanUser: user => user};');
        case '/scripts/shared/components.js':
            return send(`const fab = document.getElementById('site-fab');
                if (fab) fetch('/components/fab/fab.html').then(response => response.text()).then(html => {
                    fab.innerHTML = html;
                    const script = document.createElement('script');
                    script.src = '/components/fab/fab.js';
                    script.onload = () => { window.fabScriptLoaded = true; };
                    document.head.append(script);
                });`);
        case '/pages/user/modules/orders/orders.js':
        case '/pages/user/modules/bookings/bookings.js':
        case '/pages/user/modules/pets/pets.js':
            return send('export function init() { window.calls.push("private:" + location.hash); }');
        case '/scripts/shared/auth.js':
        case '/scripts/shared/main.js':
        case '/scripts/shared/spa-router.js':
        case '/scripts/shared/support-handler.js':
            return send('');
        }
        const file = path.join(root, url.pathname === '/user' ? 'pages/user/index.html'
            : url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
        if (!fs.existsSync(file)) return route.abort();
        const contentType = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.mjs':'text/javascript' };
        return send(fs.readFileSync(file), contentType[path.extname(file)] || 'application/octet-stream');
    });
}

for (const [pageName, kind, width] of [['shop', 'product', 1440], ['services', 'service', 390]]) {
    test(`${pageName} renders when wishlist is pending, failed or belongs to an old owner`, async () => {
        const browser = await chromium.launch({channel:'chrome'});
        try {
            const page = await browser.newPage({ viewport:{width,height:900} });
            await serve(page);
            await page.goto(`${origin}/pages/${pageName}/`, {waitUntil:'domcontentloaded'});
            const item = page.locator(`.${kind}-wishlist-btn`).first();
            await page.waitForFunction(() => gates.catalog && gates['wishlist-A'], null, {timeout:2500});
            await page.evaluate(() => gates.catalog.resolve());
            await item.waitFor({timeout:2500});
            const card = await item.elementHandle();
            await page.evaluate(() => gates['wishlist-A'].resolve({ productIds:['product-1'], serviceIds:['service-1'] }));
            await page.waitForFunction(kind => document.querySelector(`.${kind}-wishlist-btn.active`), kind);
            assert.equal(await card.evaluate(node => node.isConnected), true);

            await item.click();
            await page.waitForFunction(kind => gates['toggle-' + kind + '-1'], kind);
            await page.evaluate(() => {
                localStorage.setItem('pawpal_current_user', JSON.stringify({id:'B'}));
                document.dispatchEvent(new Event('auth_state_changed'));
            });
            await page.waitForFunction(() => gates['wishlist-B']);
            await page.evaluate(kind => {
                gates['wishlist-B'].reject(new Error('Wishlist unavailable'));
                gates['toggle-' + kind + '-1'].resolve({success:true,action:'added'});
            }, kind);
            await page.waitForFunction(kind => document.querySelector(`.${kind}-wishlist-btn`).getAttribute('aria-pressed') === 'false', kind);
            assert.equal(await card.evaluate(node => node.isConnected), true);
        } finally { await browser.close(); }
    });
}

test('a late wishlist snapshot preserves a confirmed click and ignores a previous owner', async () => {
    const browser = await chromium.launch({channel:'chrome'});
    try {
        const page = await browser.newPage();
        await serve(page);
        await page.goto(origin + '/pages/shop/', {waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => gates.catalog && gates['wishlist-A']);
        await page.evaluate(() => gates.catalog.resolve());
        const button = page.locator('.product-wishlist-btn').first();
        await button.click();
        await page.waitForFunction(() => gates['toggle-product-1']);
        await page.evaluate(() => {
            gates['toggle-product-1'].resolve({success:true,action:'added'});
        });
        await page.waitForFunction(() => document.querySelector('.product-wishlist-btn.active'));
        await page.evaluate(() => gates['wishlist-A'].resolve({productIds:[]}));
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        await page.evaluate(() => {
            localStorage.setItem('pawpal_current_user', JSON.stringify({id:'B'}));
            document.dispatchEvent(new Event('auth_state_changed'));
        });
        await page.waitForFunction(() => gates['wishlist-B']);
        await page.evaluate(() => {
            localStorage.setItem('pawpal_current_user', JSON.stringify({id:'C'}));
            document.dispatchEvent(new Event('auth_state_changed'));
            gates['wishlist-B'].resolve({productIds:['product-1']});
        });
        await page.waitForFunction(() => gates['wishlist-C']);
        await page.evaluate(() => gates['wishlist-C'].resolve({productIds:[]}));
        assert.equal(await button.getAttribute('aria-pressed'), 'false');
    } finally { await browser.close(); }
});

test('portal shows a shell and preloads the target before auth, then initializes deep links', async () => {
    const browser = await chromium.launch({channel:'chrome'});
    try {
        const page = await browser.newPage({viewport:{width:390,height:900}});
        await serve(page);
        const targetHtml = page.waitForRequest(/\/orders\/orders\.html/);
        await page.goto(origin + '/user#orders', {waitUntil:'domcontentloaded'});
        await targetHtml;
        await page.locator('#userAppContent .user-route-skeleton').waitFor();
        await page.waitForFunction(() => window.fabScriptLoaded);
        assert.equal(await page.evaluate(() => window.__pawpalFabInitialized), undefined);
        assert.equal(await page.locator('#userDropdown').count(), 0);
        assert.equal(await page.locator('.auth-actions .login-btn').isVisible(), false);
        assert.deepEqual(await page.evaluate(() => calls), ['me']);
        await page.evaluate(() => gates.me.resolve({user:{id:'A',name:'Verified customer',auth_user_id:'auth-A',role:'customer'}}));
        await page.waitForFunction(() => calls.includes('private:#orders'));
        assert.equal(await page.evaluate(() => window.__pawpalFabInitialized), true);
        assert.equal(await page.locator('.main-header .user-name').textContent(), 'Verified customer');
        await page.evaluate(() => {
            const profile = JSON.parse(localStorage.getItem('pawpal_current_user'));
            localStorage.setItem('pawpal_current_user', JSON.stringify({...profile, name:'Updated customer'}));
            document.dispatchEvent(new Event('pawpal:profile-updated'));
        });
        assert.equal(await page.locator('.main-header .user-name').textContent(), 'Updated customer');
        await page.waitForFunction(() => calls.includes('rpc:get_workspace_signal_context'));
        assert.ok(!(await page.evaluate(() => calls)).includes('rpc:customer_profile_snapshot'));
        await page.evaluate(() => location.hash = '#pets?id=pet-1');
        await page.waitForFunction(() => calls.includes('private:#pets?id=pet-1'));
        await page.goBack();
        await page.waitForFunction(() => calls.filter(call => call === 'private:#orders').length === 2);
    } finally { await browser.close(); }
});

test('a failed auth response from the old account does not clear the new account', async () => {
    const browser = await chromium.launch({channel:'chrome'});
    try {
        const page = await browser.newPage();
        await serve(page);
        await page.goto(origin + '/user#bookings', {waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => gates.me);
        const reloaded = page.waitForEvent('domcontentloaded');
        await page.evaluate(() => {
            localStorage.setItem('pawpal_current_user', JSON.stringify({id:'B',role:'customer'}));
            gates.me.reject(new Error('Old request failed'));
        }).catch(error => {
            if (!error.message.includes('Execution context was destroyed')) throw error;
        });
        await reloaded;
        await page.waitForFunction(() => gates.me);
        assert.equal(new URL(page.url()).pathname, '/user');
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('pawpal_current_user')).id), 'B');
        assert.deepEqual(await page.evaluate(() => calls), ['me']);
    } finally { await browser.close(); }
});
