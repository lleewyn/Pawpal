'use strict';
const assert = require('node:assert/strict');
const { mkdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PAWPAL_PLAYWRIGHT_MODULE || 'playwright');

const origin = 'http://localhost:4567';
const root = path.resolve('my-client');
const old = '11111111-1111-4111-8111-111111111111', picked = '22222222-2222-4222-8222-222222222222';
const catalog = [
    {id:old,code:'SVC-SPA-01',name:'Tắm cơ bản',category:'grooming_spa',species_ids:['dog'],duration:30,addons:[]},
    {id:picked,code:'SVC-HTL-02',name:'Lưu trú phòng sân vườn',category:'pet_hotel',species_ids:['dog'],duration:60,addons:[]}
];
const profile = {id:'customer',name:'Khách kiểm thử',phone:'0900000001'};
const pets = [{id:'pet',name:'Bông',species:'Chó',species_id:'dog',weight:6},{id:'cat',name:'Miu',species:'Mèo',species_id:'cat',weight:4}];
async function html(file, script) {
    const markup = await readFile(path.join(root,file),'utf8');
    return markup.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace('</head>',`<script type="module" src="${script}"></script></head>`);
}

async function createPage(browser, guest = false) {
    const page = await browser.newPage({viewport:{width:1150,height:940}});
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(({guest,catalog,pets,profile})=>{
        const directory = catalog.map(service=>({dbId:service.id,serviceId:service.code,name:service.name,category:service.category==='pet_hotel'?'hotel':'spa',
            petType:'Chó',weightClass:'Theo cân nặng',price:120000,hasPrice:true,description:'',duration:'60 phút',rating:5,reviewCount:0,image:'/service.webp'}));
        window.DataLoader = {loadServices:async()=>directory};
        window.getSupabaseClient = () => ({
            auth:{getSession:async()=>({data:{session:guest?null:{user:{id:'auth'}}}}),getUser:async()=>({data:{user:{id:'auth'}}}),onAuthStateChange(){}},
            rpc:async name=>({data:({customer_service_catalog:{services:catalog,rooms:[]},own_booking_pets:pets,customer_profile_snapshot:profile,own_booking_restriction:{locked:false}})[name]}),
            from(table){
                const data=table==='pet_species'?[{id:'dog',species_name:'Chó'}]:[];
                const query={select(){return query;},eq(){return query;},order(){return query;},maybeSingle:async()=>({data:null}),then(resolve){return Promise.resolve({data}).then(resolve);}};
                return query;
            }
        });
    },{guest,catalog,pets,profile});
    let guestPet = null;
    await page.route('**/*',async route=>{
        const url = new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/services')return route.fulfill({contentType:'text/html',body:await html('pages/services/services.html','/pages/services/services.js')});
        if(url.pathname==='/booking')return route.fulfill({contentType:'text/html',body:await html('pages/services/booking/booking.html','/pages/services/booking/booking.js')});
        if(url.pathname==='/api/customer/guest/session')return route.fulfill({json:{success:true}});
        if(url.pathname==='/api/customer/guest/context')return route.fulfill({json:{success:true,contact:guestPet?profile:null,pets:guestPet?[guestPet]:[]}});
        if(url.pathname==='/api/customer/guest/pets'){
            const {requestId,pet}=route.request().postDataJSON();
            guestPet={id:requestId,speciesId:'dog',name:pet.name,speciesName:pet.speciesName,breedName:pet.breedName};
            return route.fulfill({json:{success:true,petId:requestId}});
        }
        const local = path.resolve(root,'.'+url.pathname);
        assert.ok(local.startsWith(root+path.sep));
        const contentType = /\.m?js$/.test(local)?'text/javascript':/\.css$/.test(local)?'text/css':null;
        if(contentType){try{return await route.fulfill({contentType,body:await readFile(local,'utf8')});}catch(error){if(error.code!=='ENOENT')throw error;}}
        return route.fulfill({body:''});
    });
    return {page,errors};
}

async function verifySelection(page, id) {
    await page.locator('#step2').waitFor();
    const selected=page.locator('#bookingServiceCards [aria-pressed="true"]');
    assert.equal(await selected.count(),1);
    assert.equal(await selected.getAttribute('data-service'),id);
    assert.equal(await page.locator('#bookingServiceCards [data-service]').first().getAttribute('data-service'),id);
    assert.equal(await page.locator('#step2Next').isEnabled(),true);
}

async function main(){
    const browser=await chromium.launch({channel:process.env.PAWPAL_BROWSER_CHANNEL||'chrome',headless:true});
    try{
        const {page,errors}=await createPage(browser);
        await page.goto(origin+'/services');
        await page.evaluate(({old})=>sessionStorage.setItem('pawpal_booking_draft:auth',JSON.stringify({step:2,petId:'pet',serviceId:old,contactPhone:'0900000001'})),{old});
        const link=page.locator('.service-card').filter({hasText:catalog[1].name}).getByRole('link',{name:'Đặt lịch ngay'});
        assert.equal(await link.getAttribute('href'),'/booking?service='+picked);
        await link.click();
        await page.locator('#step1Next').click();
        await verifySelection(page,picked);
        const output=process.env.PAWPAL_BOOKING_SCREENSHOTS;
        if(output){await mkdir(output,{recursive:true});await page.locator('#step2').screenshot({path:path.join(output,'booking-selected-service.png'),animations:'disabled'});}
        await page.locator(`#bookingServiceCards [data-service="${old}"]`).click();
        await page.reload();
        await verifySelection(page,old);
        await page.locator('#step2Back').click();
        await page.locator('[data-pet="cat"]').click();
        await page.locator('#step1Next').click();
        assert.equal(await page.locator('#step2Next').isDisabled(),true);
        assert.match(await page.locator('#bookingServiceNotice').innerText(),/chưa hỗ trợ loài/);
        assert.deepEqual(errors,[]);
        await page.close();

        const guest=await createPage(browser,true);
        await guest.page.goto(origin+'/booking?serviceId=htl02');
        for(const [id,value] of Object.entries({guestOwnerName:'Khách kiểm thử',guestOwnerPhone:'0900000001',guestPetName:'Bông',guestPetBreed:'Poodle',guestPetWeight:'6'}))
            await guest.page.locator('#'+id).fill(value);
        await guest.page.locator('#guestPetSpecies').selectOption('dog');
        await guest.page.locator('#guestPetSave').click();
        await verifySelection(guest.page,picked);
        assert.deepEqual(guest.errors,[]);
        await guest.page.close();
        console.log('PASS Chrome: directory link, conflicting draft, explicit manual selection on reload, incompatible species, and guest entry via legacy service code.');
    }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
