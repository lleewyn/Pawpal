const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
(async()=>{
 const calls=[];const order={id:'id-a',order_code:'ORD-A',customer_id:'customer-a',created_at:'2026-10-24',updated_at:'v1',order_status:'confirmed',shipping_fee_snapshot:0,customer:{customer_profile:{full_name:'Customer'},customer_phone:[]},lines:[{id:'line-a',product_variant_id:'variant-a',sku_snapshot:'SKU-A',product_name_snapshot:'Product',unit_price:100,quantity:1,discount_amount:0}],payments:[{id:'payment-a',amount:50,transaction_status:'succeeded',method:{name:'Cash'},refunds:[{refund_status:'succeeded',refunded_amount:10}]}]};
 const data={sales_order:[order],sales_order_totals:[{order_id:'id-a',total_amount:100}],return_request:[],voucher_redemption:[]};
 const context={window:{addEventListener:()=>{},document:{createElement:()=>({setAttribute:()=>{},append:()=>{}})},PawpalAdminAccess:{isAdmin:()=>true,isStaff:()=>false},PawpalCustomerIdentity:{contact:()=>({phone:'',unverified:false}),classify:()=> 'account'},getSupabaseClient:()=>({from:table=>{const query={table};const builder={};for(const op of ['select','order','not','eq','in'])builder[op]=(...args)=>{query[op]=args;return builder};builder.range=async()=>{calls.push(query);return {data:data[table]||[],error:null}};return builder}})},console};
 vm.createContext(context);let source=fs.readFileSync('my-client/pages/admin/modules/orders/orders.js','utf8');vm.runInContext(source.slice(0,source.indexOf('// orders.js - Core'))+'\n})();',context);
 const rows=await context.window.PawpalOrderV1.orders({ids:['id-a']});assert.equal(rows[0].collected,40);assert.equal(rows[0].remaining,60);assert.equal(rows[0].paymentStatus,'partial');
 assert.deepEqual(calls.map(call=>call.table).sort(),['sales_order','sales_order_totals']);for(const call of calls){assert.deepEqual(JSON.parse(JSON.stringify(call.in)),[call.table==='sales_order'?'id':'order_id',['id-a']]);}
 calls.length=0;await context.window.PawpalOrderV1.orders({ids:[]});assert.equal(calls.length,0);
 await context.window.PawpalOrderV1.orders({id:'ORD-A'});assert.deepEqual(calls[0].eq,['order_code','ORD-A']);
 order.payments.push({id:'payment-b',amount:60,transaction_status:'succeeded',method:[{name:'Chuyển khoản ngân hàng'}],refunds:[]});
 let paid=(await context.window.PawpalOrderV1.orders({ids:['id-a']}))[0];assert.equal(paid.paymentStatus,'paid');assert.equal(paid.collected,100);assert.equal(paid.remaining,0);assert.equal(paid.paymentMethod,'mixed');assert.ok(paid.paymentMethodName.includes('Chuyển khoản ngân hàng'));
 order.payments=[{id:'pending-a',amount:100,transaction_status:'pending',method:{name:'Tiền mặt'},refunds:[]}];
 let pending=(await context.window.PawpalOrderV1.orders({ids:['id-a']}))[0];assert.equal(pending.paymentStatus,'unpaid');assert.equal(pending.collected,0);assert.equal(pending.remaining,100);assert.ok(pending.paymentMethodName.includes('Tiền mặt'));
 order.payments=[];
 const unknown=(await context.window.PawpalOrderV1.orders({ids:['id-a']}))[0];assert.equal(unknown.paymentMethod,'unknown');assert.equal(unknown.paymentMethodName,'Chưa ghi nhận');
 data.sales_order_totals[0].total_amount=0;
 const free=(await context.window.PawpalOrderV1.orders({ids:['id-a']}))[0];assert.equal(free.paymentMethod,'unknown');assert.equal(free.paymentMethodName,'Không áp dụng');assert.equal(free.remaining,0);
 console.log('PASS scoped order adapter: lookup, actual payment methods and refunds, missing method, and zero-total order.');
})().catch(e=>{console.error(e);process.exit(1)});
