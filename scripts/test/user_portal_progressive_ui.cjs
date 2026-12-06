const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require('D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');

(async () => {
    const browser = await chromium.launch({channel:'chrome',headless:true});
    try {
        const page = await browser.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        page.setDefaultTimeout(8000);
        let rejectSettings = true;
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== 'http://pawpal.test') return route.abort();
            if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:`<!doctype html><main id="userAppContent"></main><script>
                localStorage.setItem('pawpal_current_user', JSON.stringify({id:'owner'}));
                window.PawpalCustomerAuth={request:async()=>({user:{id:'owner'}}),cleanUser:user=>user};
                window.DataLoader={loadProducts:()=>{
                    window.catalogReads=(window.catalogReads||0)+1;
                    return new Promise(resolve=>window.releaseCatalog=resolve);
                }};
            </script><script type="module" src="/pages/user/user.js"></script>`});
            if (url.pathname.endsWith('/order-detail.html')) return route.fulfill({contentType:'text/html',body:'<p id="slowOrder">Đang đọc đơn hàng</p>'});
            if (url.pathname.endsWith('/order-detail.js')) return route.fulfill({contentType:'text/javascript',body:`
                export const initInBackground=true;
                let version=0;
                export function dispose(){version++;}
                export async function init(){
                    const mine=++version, node=document.getElementById('slowOrder');
                    window.orderInits=(window.orderInits||0)+1;
                    await new Promise(resolve=>window.releaseOrder=resolve);
                    if(mine===version&&node.isConnected)node.textContent='Đơn cũ';
                }`});
            if (url.pathname.endsWith('/settings.css') && rejectSettings) return route.abort();
            if (url.pathname.endsWith('/settings.html')) return route.fulfill({contentType:'text/html',body:'<p id="settingsReady">Cài đặt đã mở</p>'});
            if (url.pathname.endsWith('/settings.js')) return route.fulfill({contentType:'text/javascript',body:'export function init(){}'});
            if (url.pathname==='/scripts/api/api.js') return route.fulfill({contentType:'text/javascript',body:`
                export const API={getUserWishlist:async()=>({id:'saved',products:[{id:'product',name:'Saved product',status:'active'}]})};`});
            if (url.pathname.endsWith('/wishlist.html')) return route.fulfill({contentType:'text/html',body:fs.readFileSync('my-client/pages/user/modules/wishlist/wishlist.html','utf8')});
            const file = path.join(process.cwd(),'my-client',url.pathname);
            if (!fs.existsSync(file)) return route.abort();
            return route.fulfill({contentType:url.pathname.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file,'utf8')});
        });
        await page.goto('http://pawpal.test/#order-detail?id=book-1');
        await page.waitForFunction(() => Boolean(window.releaseOrder),null,{timeout:3000}).catch(async error=>{
            throw Error(error.message+' '+JSON.stringify(errors)+' '+await page.locator('body').innerText());
        });
        await page.evaluate(() => {window.dispatchEvent(new HashChangeEvent('hashchange'));});
        assert.equal(await page.evaluate(() => window.orderInits),1);
        await page.evaluate(() => {location.hash='#settings';});
        const retry = page.getByRole('button',{name:'Thử lại'});
        await retry.waitFor();
        rejectSettings = false;
        await retry.click();
        await page.locator('#settingsReady').waitFor();
        await page.evaluate(() => releaseOrder());
        assert.equal(await page.locator('#slowOrder').count(),0);
        assert.equal(await page.locator('#userAppContent').getAttribute('aria-busy'),'false');
        await page.evaluate(() => {location.hash='#wishlist';});
        await page.waitForFunction(() => Boolean(window.releaseCatalog));
        await page.getByRole('link',{name:'Saved product',exact:true}).waitFor();
        assert.equal(await page.locator('.wishlist-card-out-of-stock').count(),0);
        await page.locator('.wishlist-tab[data-type="service"]').click();
        await page.locator('#emptyWishlist').waitFor();
        await page.locator('.wishlist-tab[data-type="product"]').click();
        await page.getByRole('link',{name:'Saved product',exact:true}).waitFor();
        assert.equal(await page.evaluate(() => window.catalogReads),1);
        await page.evaluate(() => releaseCatalog([{id:'product',name:'Saved product',price:75000,inStock:true}]));
        await page.waitForFunction(() => document.querySelector('.wishlist-card-price')?.textContent.includes('75.000'));
        assert.deepEqual(errors,[]);
        console.log('PASS User router: pending detail does not block navigation, failed assets can retry, old response cannot replace the active screen.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
