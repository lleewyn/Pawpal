'use strict';
const assert=require('node:assert/strict');
const {mkdir,readFile}=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.PAWPAL_PLAYWRIGHT_MODULE||'playwright');
const a='12345678-1234-4123-8123-123456789012',b='22345678-1234-4123-8123-123456789012',c='32345678-1234-4123-8123-123456789012';
const root=path.resolve('my-client');

async function configure(page){
    const template=(await readFile(path.join(root,'pages/shop/checkout/checkout.html'),'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    await page.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='http://localhost')return route.abort();
        if(url.pathname==='/checkout')return route.fulfill({contentType:'text/html',body:template});
        const local=path.resolve(root,'.'+url.pathname);
        assert.ok(local.startsWith(root+path.sep));
        if(/\.(m?js|css)$/.test(local))try{
            let body=await readFile(local,'utf8');
            if(url.pathname.endsWith('/checkout/checkout.js'))body+='\nexport {checkoutState,renderOrderSummary};';
            return await route.fulfill({contentType:local.endsWith('.css')?'text/css':'text/javascript',body});
        }catch(error){if(error.code!=='ENOENT')throw error;}
        if(local.endsWith('.webp'))return route.fulfill({contentType:'image/webp',body:await readFile(path.join(root,'assets/images/shop/products/placeholder.webp'))});
        return route.fulfill({body:''});
    });
}

async function testMember(page){
    await page.goto('http://localhost/checkout');
    await page.addStyleTag({content:await readFile('node_modules/bootstrap/dist/css/bootstrap.min.css','utf8')});
    await page.evaluate(async({a,b,c})=>{
        const owner={id:'owner',points:0};localStorage.setItem('pawpal_current_user',JSON.stringify(owner));
        const product={id:'item',name:'Dây dắt thú cưng',variants:[{id:a,name:'Xanh lá',price:100000,stock:10},{id:b,name:'Xanh biển',price:180000,stock:5},{id:c,name:'Đỏ',price:200000,stock:0}]};
        const {checkoutState,renderOrderSummary}=await import('/pages/shop/checkout/checkout.js');
        Object.assign(checkoutState,{user:owner,products:[product],cart:[{id:a,product_id:product.id,variantId:a,name:product.name,quantity:2,price:100000,image:'/example.webp'}]});
        window.cartUpdates=[];window.quoteRequests=[];
        window.getSupabaseClient=()=>({rpc:async(_name,args)=>{
            quoteRequests.push(args);
            return {data:{lines:args.p_lines.map(line=>({variant_id:line.variant_id,unit_price:190000,available:window.failSwap?1:5}))}};
        }});
        window.API={switchCheckoutCartVariant:async(...args)=>{cartUpdates.push(args);}};
        document.querySelector('.checkout-page').classList.remove('checkout-loading');
        renderOrderSummary();
    },{a,b,c});
    const select=page.locator('#order-items select');
    assert.equal(await select.locator(`option[value="${c}"]`).isDisabled(),true);
    await select.selectOption(b);
    await page.waitForFunction(value=>document.querySelector('#order-items select')?.value===value && document.querySelector('#grand-total').textContent.includes('380.000'),b);
    assert.deepEqual(await page.evaluate(()=>cartUpdates),[['owner',a,b,2]]);
    assert.deepEqual(await page.evaluate(()=>quoteRequests[0].p_lines),[{variant_id:b,quantity:2}]);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('pawpal_checkout_selection')).productIds),[b]);
    if(process.env.PAWPAL_CHECKOUT_SCREENSHOTS){
        await mkdir(process.env.PAWPAL_CHECKOUT_SCREENSHOTS,{recursive:true});
        await page.locator('.order-summary-sticky').screenshot({path:path.join(process.env.PAWPAL_CHECKOUT_SCREENSHOTS,'checkout-doi-phan-loai.png')});
    }
    await page.evaluate(()=>{window.failSwap=true;});
    await select.selectOption(a);
    await page.waitForFunction(value=>document.querySelector('#order-items select')?.value===value,b);
    assert.equal(await page.evaluate(()=>cartUpdates.length),1);
    assert.match(await page.locator('#grand-total').innerText(),/380.000/);
    await page.setViewportSize({width:390,height:844});
    const box=await select.boundingBox();
    assert.ok(box&&box.x>=0&&box.x+box.width<=390);
}

async function testGuest(page){
    await page.goto('http://localhost/checkout');
    await page.evaluate(async({a,b,c})=>{
        localStorage.clear();sessionStorage.clear();
        localStorage.setItem('pawpal_guest_cart_v1',JSON.stringify([{variant_id:a,quantity:3},{variant_id:b,quantity:1}]));
        sessionStorage.setItem('pawpal_guest_checkout_selection_v1',JSON.stringify([{variant_id:a,quantity:1}]));
        window.DataLoader={loadCartProducts:async()=>[{name:'Dây dắt thú cưng',variants:[{id:a,name:'Xanh lá',price:100000,stock:10},{id:b,name:'Xanh biển',price:180000,stock:5},{id:c,name:'Đỏ',price:200000,stock:0}]}]};
        window.getSupabaseClient=()=>({rpc:async()=>({data:{payment_methods:[{id:'cash',name:'Tiền mặt',short_name:'cash'}]}})});
        const {guestCommerce}=await import('/scripts/shared/guest-commerce-client.mjs');
        window.guestQuotes=[];
        guestCommerce.request=async(action,body)=>{
            if(action==='context')return {contact:{name:'Khách thử',phone:'0912345678'}};
            if(action!=='order-quote')throw Error(action);
            guestQuotes.push(body);
            const lines=body.lines.map(line=>({variantId:line.variant_id,name:'Dây dắt thú cưng',quantity:line.quantity,unitPrice:line.variant_id===a?100000:180000}));
            const voucher_discount=body.details.voucher_code==='TEST10'?10000:0;
            return {quote:{lines,total:lines.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0)-voucher_discount,shipping_fee:0,voucher_discount}};
        };
        await (await import('/pages/shop/checkout/guest-checkout.mjs')).initGuestCheckout();
    },{a,b,c});
    await page.locator('#guest-delivery-choices input[value="pickup"]').check();
    await page.locator('#guest-voucher').fill('TEST10');
    await page.locator('#guest-quote-button').click();
    await page.waitForFunction(()=>document.querySelector('#guest-quote-total').textContent.includes('90.000'));
    await page.locator('#guest-quote-lines select').selectOption(b);
    await page.waitForFunction(()=>document.querySelector('#guest-quote-total').textContent.includes('170.000'));
    assert.deepEqual(await page.evaluate(()=>guestQuotes.map(quote=>quote.lines)),[[{variant_id:a,quantity:1}],[{variant_id:b,quantity:1}]]);
    assert.deepEqual(await page.evaluate(()=>guestQuotes.map(quote=>quote.details.voucher_code)),['TEST10','TEST10']);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('pawpal_guest_cart_v1'))),[{variant_id:a,quantity:2},{variant_id:b,quantity:2}]);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('pawpal_guest_checkout_selection_v1'))),[{variant_id:b,quantity:1}]);
    assert.equal(await page.locator('#guest-place-order').isEnabled(),true);
}

(async()=>{
    const browser=await chromium.launch({channel:process.env.PAWPAL_BROWSER_CHANNEL||'chrome',headless:true});
    try{
        for(const test of [testMember,testGuest]){
            const page=await browser.newPage({viewport:{width:1200,height:900}}),errors=[];
            page.on('pageerror',error=>errors.push(error.message));
            await configure(page);
            await test(page);
            assert.deepEqual(errors,[]);
            await page.close();
        }
        console.log('PASS Chrome: member and guest checkout switch variants, reject unavailable options, reprice and preserve unselected guest quantities.');
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
