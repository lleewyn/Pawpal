import {mountCancellationReasons,renderCancellationSummary,styleOrderAction} from '/scripts/shared/order-cancellation.mjs';
import {API} from '/scripts/api/api.js';
import {invalidateCustomerCache} from '/scripts/shared/customer-cache.mjs';
import {watchCustomerTables} from '/scripts/shared/customer-realtime.mjs';
import {getStatusLabel} from '/scripts/shared/order-status.mjs';
import './return-handler.js';
import './review-handler.js';

let currentOrder=null,stopRealtime,loadVersion=0,actionDialog=null,actionPending=false;
let stopAuth,mountedOwner=null;
const ownerId=()=>{try{return JSON.parse(localStorage.getItem('pawpal_current_user')||'null')?.id || null;}catch{return null;}};
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(Number(value)||0);
const date=value=>value?new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';
const text=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
const client=()=>window.getSupabaseClient?.()||window.SupabaseClient;
function orderId(){const query=window.location.hash.split('?')[1]||window.location.search;const p=new URLSearchParams(query);return p.get('orderId')||p.get('id');}
function notify(message){if(window.showToast)window.showToast(message,'info');else text('order-action-message',message);}

async function loadOrderDetail(){
    const version=++loadVersion,user=JSON.parse(localStorage.getItem('pawpal_current_user')||'null');
    if(!user?.id||user.is_temporary){showError('Vui lòng đăng nhập để xem đơn hàng.');return;}
    try{
        const id=orderId();
        if(!id){showError('Không tìm thấy mã đơn hàng.');return;}
        const orders=await API.getUserOrders(user,{id});
        if(version!==loadVersion || user.id!==ownerId())return;
        currentOrder=orders.find(o=>[o.id,o._supabaseId].includes(id));
        if(!currentOrder){showError('Không tìm thấy đơn hàng thuộc tài khoản của bạn.');return;}
        render();
    }catch(error){if(version===loadVersion && user.id===ownerId())showError('Không thể tải đơn hàng. Vui lòng tải lại trang.');}
}
function render(){
    const o=currentOrder;
    renderCancellationSummary(document.querySelector('.order-detail-module-container'),o);
    text('order-id',o.id);text('order-created-date','Đặt ngày '+date(o.createdAt));
    text('order-status-badge',getStatusLabel(o.status));
    const statusBadge=document.getElementById('order-status-badge');
    if(statusBadge)statusBadge.className='admin-badge '+({cancelled:'status-cancelled',completed:'status-completed',delivered:'status-completed',shipping:'status-shipping'}[o.status]||'status-placed');
    text('receiver-name',o.shipping?.name||'—');text('receiver-phone',o.shipping?.phone||'—');text('receiver-address',o.shipping?.address||'—');
    const noPaymentDue=Number(o.pricing.grandTotal)===0;
    text('payment-method',noPaymentDue?'Không áp dụng':o.paymentMethodName||'Chưa xác định');
    const paymentLabels={paid:'Đã thanh toán',partial:'Đã thanh toán một phần',cancelled:'Đơn đã hủy',pending_payment:'Chưa thanh toán'};
    text('payment-status',noPaymentDue?'Không thu thêm tiền':paymentLabels[o.paymentStatus]||'Chưa thanh toán');
    const products=document.getElementById('products-list');
    if(products)products.innerHTML=(o.products||[]).map(p=>`<div class="product-item"><img src="${escapeHtml(p.image || '/assets/images/shop/products/placeholder.webp')}" alt="${escapeHtml(p.name)}" class="product-item-img" loading="lazy" onerror="this.onerror=null; this.src='/assets/images/shop/products/placeholder.webp';"><div class="product-item-info"><h4 class="product-item-name">${escapeHtml(p.name)}</h4><p class="product-item-variant">${escapeHtml(p.sku||'')}</p><p class="product-item-meta">Số lượng ${Number(p.quantity)}</p></div><div class="product-item-price">${money(p.total)}</div></div>`).join('')||'<p>Đơn hàng chưa có dòng sản phẩm.</p>';
    text('subtotal',money(o.pricing.subtotal));text('shipping-fee',money(o.pricing.shippingFee));text('discount',money(o.pricing.discount));text('total',money(o.pricing.grandTotal));
    const timeline=[{title:'Đã tạo đơn',at:o.createdAt}];
    if(o.shippedAt)timeline.push({title:'Đã bàn giao vận chuyển',at:o.shippedAt});
    if(o.deliveredAt)timeline.push({title:'Đã xác nhận nhận hàng',at:o.deliveredAt});
    if(!['pending','shipping','completed'].includes(o.status))timeline.push({title:getStatusLabel(o.status),at:o.updatedAt});
    const timelineElement=document.getElementById('order-timeline');
    if(timelineElement)timelineElement.innerHTML=timeline.map(t=>`<div class="timeline-item"><div class="timeline-dot"></div><div class="timeline-content"><h4 class="timeline-title">${escapeHtml(t.title)}</h4><p class="timeline-time">${date(t.at)}</p></div></div>`).join('');
    const actions=document.getElementById('order-actions');
    const deliveredAt = o.deliveredAt ? new Date(o.deliveredAt) : new Date(o.updatedAt || o.createdAt || 0);
    const daysPassed = (Date.now() - deliveredAt.getTime()) / (1000 * 60 * 60 * 24);
    const canRequestReturn = o.orderStatus === 'returned' || (['completed','delivered'].includes(o.orderStatus) && daysPassed <= 7);
    if(actions){
        actions.innerHTML='<p id="order-action-message" role="status"></p>';
        const add=(id,label,handler)=>{const button=document.createElement('button');button.type='button';button.id=id;button.className='btn-green-outline';button.textContent=label;button.onclick=handler;actions.append(button);};
        if(['draft','pending','confirmed','packing'].includes(o.orderStatus))add('detail-cancel-order','Hủy đơn hàng',()=>openOrderAction('cancel'));
        if(['shipped','shipping'].includes(o.orderStatus))add('detail-receive-order','Đã nhận hàng',()=>openOrderAction('receive'));
        add('detail-reorder','Mua lại',reorder);
        if(canRequestReturn)add('detail-request-return','Yêu cầu đổi trả',()=>window.openRMADrawer(o.id));
        document.querySelector('.order-payment-note')?.remove();
        if(o.paymentStatus!=='paid'&&Number(o.pricing.grandTotal)>0){
            const note=document.createElement('p');note.className='order-payment-note';note.textContent='Thanh toán được cập nhật sau khi cửa hàng xác nhận đã nhận tiền.';
            document.querySelector('.order-payment-note')?.remove();
            document.getElementById('payment-status')?.parentElement.append(note);
        }
        if(o.note){const note=document.createElement('p');note.id='order-note';note.style.whiteSpace='pre-wrap';note.textContent='Ghi chú đơn hàng: '+o.note;actions.append(note);}
    }
    const support=document.getElementById('btnOrderReturnSupport');if(support){support.hidden=!canRequestReturn;support.onclick=()=>window.openRMADrawer(o.id);}
    document.getElementById('guest-notice')?.classList.add('d-none');
    document.getElementById('pending-payment-banner')?.classList.add('d-none');
    window.setUserSubBreadcrumb?.('#'+o.id,'order-detail');
    if(['completed','delivered'].includes(o.orderStatus))window.ReviewHandler?.init(o._supabaseId,o.products).then(()=>{
        if(new URLSearchParams(window.location.hash.split('?')[1]||'').get('section')==='reviews')document.getElementById('order-review-container')?.scrollIntoView({block:'start'});
    });
}

function openOrderAction(action){
    if(actionPending||!currentOrder || mountedOwner!==ownerId())return;
    actionDialog?.close();actionDialog?.remove();
    const order=currentOrder,owner=mountedOwner,request=crypto.randomUUID(),cancel=action==='cancel';
    const dialog=document.createElement('dialog');actionDialog=dialog;dialog.id='order-detail-action-dialog';
    styleOrderAction(dialog);
    dialog.style.cssText='position:fixed;inset:0;margin:auto;width:540px;height:fit-content;max-height:92vh;overflow:auto;max-width:92vw;background:#fff;border:1px solid #ECF2EE;border-radius:9px;padding:26px 30px;color:#203A2C';
    dialog.innerHTML=`<h3 style="color:#236B48">${cancel?'Hủy đơn hàng':'Xác nhận nhận hàng'}</h3><p>${escapeHtml(order.id)}</p>
      ${cancel?'<div id="detail-cancel-reasons"></div>':'<p>Bạn đã nhận đủ sản phẩm của đơn hàng này?</p>'}
      <p id="detail-action-error" role="alert" style="color:#DC2626"></p><div style="display:flex;gap:12px;justify-content:flex-end;margin-top:16px"><button type="button" id="detail-action-close" class="btn-green-outline">Đóng</button><button type="button" id="detail-action-confirm" class="btn-cta">${cancel?'Xác nhận hủy':'Xác nhận đã nhận'}</button></div>`;
    const readReason=cancel?mountCancellationReasons(dialog.querySelector('#detail-cancel-reasons'),'detail-cancel-reason'):()=>'';
    document.body.append(dialog);
    const close=()=>{if(actionPending)return;dialog.close();dialog.remove();actionDialog=null;};
    dialog.querySelector('#detail-action-close').onclick=close;
    dialog.oncancel=e=>{e.preventDefault();close();};
    dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}};
    dialog.querySelector('#detail-action-confirm').onclick=async()=>{
        if(actionPending)return;
        if(owner!==ownerId() || order!==currentOrder)return;
        const errorElement=dialog.querySelector('#detail-action-error'),button=dialog.querySelector('#detail-action-confirm');
        const reason=readReason();
        if(cancel&&(!reason||reason.length<2)){errorElement.textContent='Vui lòng nhập lý do hủy đơn.';return;}
        actionPending=true;button.disabled=true;errorElement.textContent='';
        try{
            const args={p_request:request,p_order:order._supabaseId,p_expected:order.updatedAt};if(cancel)args.p_reason=reason;
            const result=await client().rpc(cancel?'cancel_own_sales_order':'receive_own_sales_order',args);
            if(!result.error)invalidateCustomerCache('orders',owner);
            if(owner!==ownerId() || order!==currentOrder)return;
            if(result.error)throw result.error;
            actionPending=false;close();await loadOrderDetail();
        }catch(error){errorElement.textContent=error.code==='PT409'?'Đơn đã thay đổi. Vui lòng đóng và tải lại thông tin.':error.message==='sales_refund_required'?'Đơn đã thu tiền. Vui lòng liên hệ cửa hàng để hoàn tiền trước khi hủy.':'Không thể thực hiện. Vui lòng tải lại thông tin hoặc liên hệ cửa hàng.';}
        finally{actionPending=false;button.disabled=false;}
    };
    dialog.showModal();
}
async function reorder(){
    if(!currentOrder || mountedOwner!==ownerId())return;
    const order=currentOrder,owner=mountedOwner;
    try{
        const user=JSON.parse(localStorage.getItem('pawpal_current_user')||'null');
        const existing=await API.getUserCart(user.id);
        if(owner!==ownerId() || order!==currentOrder)return;
        const additions=order.products.map(p=>({id:p.variantId,variantId:p.variantId,name:p.name,quantity:p.quantity}));
        await API.saveUserCart(user.id,[...existing,...additions]);window.location.href='/cart';
    }catch(error){notify(error.message||'Không thể thêm sản phẩm vào giỏ hàng.');}
}
function showError(message){const element=document.querySelector('.order-detail-module-container');if(element){element.classList.remove('user-order-loading');element.setAttribute('aria-busy','false');element.innerHTML='<p role="alert"></p><a href="#orders">Quay lại danh sách đơn hàng</a>';element.querySelector('p').textContent=message;}}
export function dispose(){++loadVersion;window.ReviewHandler?.dispose();stopRealtime?.();stopRealtime=null;stopAuth?.();stopAuth=null;currentOrder=null;mountedOwner=null;actionDialog?.close();actionDialog?.remove();actionDialog=null;}
export async function initOrderDetail(){
    dispose();
    mountedOwner=ownerId();const owner=mountedOwner,version=loadVersion+1;
    const changed=()=>{dispose();showError('Phiên tài khoản đã thay đổi. Vui lòng mở lại đơn hàng.');};
    const storage=event=>{if(event.key==='pawpal_current_user')changed();};
    document.addEventListener('auth_state_changed',changed);window.addEventListener('storage',storage);
    stopAuth=()=>{document.removeEventListener('auth_state_changed',changed);window.removeEventListener('storage',storage);};
    const container=document.querySelector('.order-detail-module-container');
    await loadOrderDetail();
    if(version!==loadVersion || owner!==ownerId() || !container?.isConnected)return;
    container?.classList.remove('user-order-loading');container?.setAttribute('aria-busy','false');container?.querySelector('.user-order-skeleton')?.remove();
    const user=JSON.parse(localStorage.getItem('pawpal_current_user')||'null');
    stopRealtime=watchCustomerTables(client(),user?.id,['sales_order','sales_order_detail','payment','review','review_media'],loadOrderDetail);
}
export const init=initOrderDetail;
export const initInBackground = true;
window.initOrderDetail=initOrderDetail;
window.cancelOrder=()=>openOrderAction('cancel');window.confirmReceived=()=>openOrderAction('receive');window.reorder=reorder;
window.payNow=window.confirmOrderPayment=window.openChangePaymentMethodModal=()=>notify('Vui lòng liên hệ cửa hàng. Thanh toán cần nhân viên xác nhận thực nhận.');
window.closeOrderQRModal=()=>{document.getElementById('order-payment-qr-modal')?.classList.remove('is-open');};
