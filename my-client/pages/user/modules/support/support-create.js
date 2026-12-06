import '/scripts/shared/support-handler.js';
import { API } from '/scripts/api/api.js';
import {createEvidenceMediaEditor} from '/scripts/shared/evidence-media.mjs';
let disposeCreate=()=>{};
export function dispose(){disposeCreate();disposeCreate=()=>{};}

export async function initSupportCreate() {
    dispose();
    window.setUserSubBreadcrumb?.('Gửi yêu cầu mới','support');
    const form=document.getElementById('createComplaintForm');if(!form)return;
    const get=id=>form.querySelector('#'+id),type=get('ticketType'),button=get('btnSubmitComplaint'),error=get('supportCreateError');
    form.addEventListener('submit',e=>e.preventDefault());
    const user=window.getCurrentUser?.() || JSON.parse(localStorage.getItem('pawpal_current_user') || 'null');
    const db=window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
    const native=await db?.auth?.getUser();if(native?.error || !native?.data?.user){error.textContent='Vui lòng đăng nhập để gửi yêu cầu.';button.disabled=true;button.textContent='Gửi yêu cầu';return;}
    const key='pawpal_support_request:'+native.data.user.id;
    let requestId=sessionStorage.getItem(key);if(!/^[0-9a-f-]{36}$/i.test(requestId || '')){requestId=crypto.randomUUID();sessionStorage.setItem(key,requestId);}
    const mediaRoot=get('supportCreateMedia'),editor=createEvidenceMediaEditor({root:mediaRoot,db,purpose:'ticket_image'});
    await editor.reset({target:requestId,context:requestId});
    let closed=false;
    const onAuth=()=>{dispose();button.disabled=true;error.textContent='Phiên tài khoản đã thay đổi. Vui lòng mở lại yêu cầu.';};
    document.addEventListener('auth_state_changed',onAuth);
    disposeCreate=()=>{closed=true;editor.close();document.removeEventListener('auth_state_changed',onAuth);};
    const showType=()=>{get('serviceContextSection').classList.toggle('d-none',type.value!=='service');get('orderContextSection').classList.toggle('d-none',type.value!=='order');error.textContent='';};
    type.addEventListener('change',showType);
    function autocomplete(searchId,valueId,optionsId,kind,label,onSelect=()=>{}) {
        const input=get(searchId),value=get(valueId),options=get(optionsId);
        const close=()=>{options.hidden=true;input.setAttribute('aria-expanded','false');};
        const select=row=>{input.value=label(row);value.value=row._supabaseId;close();onSelect(row);};
        let version=0;
        const render=async()=>{const expected=++version,query=input.value.trim();
            await new Promise(resolve=>setTimeout(resolve,250));if(expected!==version||closed)return;
            options.replaceChildren();
            try{const matches=await API.getContextChoices(user,kind,{query});
                if(expected!==version||closed||!form.isConnected||document.activeElement!==input)return;
                for(const row of matches){const choice=document.createElement('button');choice.type='button';choice.className='btn text-start w-100';choice.setAttribute('role','option');choice.textContent=label(row);choice.onclick=()=>{version++;select(row);};options.appendChild(choice);}
                if(!matches.length){const empty=document.createElement('p');empty.className='p-3 m-0';empty.textContent='Không có lựa chọn phù hợp.';options.appendChild(empty);}
            }catch(e){if(expected!==version||closed)return;options.textContent='Chưa tải được giao dịch. Vui lòng thử lại.';}
            options.hidden=false;input.setAttribute('aria-expanded','true');};
        input.onfocus=render;input.oninput=()=>{value.value='';onSelect(null);render();};
        input.onkeydown=e=>{if(e.key==='Escape')close();if(e.key==='ArrowDown'){e.preventDefault();options.querySelector('button')?.focus();}if(e.key==='Enter'){e.preventDefault();options.querySelector('button')?.click();}};
        form.addEventListener('click',e=>{if(!input.parentElement.contains(e.target))close();});return select;
    }
    const selectBooking=autocomplete('serviceBookingSearch','serviceBookingSelect','serviceBookingOptions','bookings',b=>`${b.id} — ${b.serviceName} — ${b.petName}`,b=>{get('serviceSummaryBox').textContent=b?`${b.date} ${b.timeStart || ''}`:'';});
    const selectOrder=autocomplete('orderSearch','orderSelect','orderOptions','orders',o=>`${o.id} — ${o.products?.[0]?.name || ''}`);
    const params=new URLSearchParams(location.hash.split('?')[1] || '');
    if(['service','order','payment','other'].includes(params.get('type')))type.value=params.get('type');showType();
    const subject=params.get('subject');
    if(subject)get('ticketTitle').value=subject.trim().slice(0,get('ticketTitle').maxLength);
    for(const [param,kind,select] of [['bookingId','bookings',selectBooking],['orderId','orders',selectOrder]]){
        const id=params.get(param);if(!id)continue;
        try{const rows=await API.getContextChoices(user,kind,{id});if(!closed&&form.isConnected&&rows[0])select(rows[0]);}
        catch(e){if(!closed)error.textContent='Chưa tải được giao dịch liên quan. Vui lòng tìm lại.';}
    }
    form.addEventListener('input',()=>{error.textContent='';});
    button.onclick=async()=>{
        if(button.disabled||closed)return;error.textContent='';
        const title=get('ticketTitle').value.trim(),content=get('ticketContent').value.trim();
        if(!type.value || title.length<2 || content.length<2){error.textContent='Vui lòng chọn phân loại và nhập chủ đề, nội dung từ 2 ký tự.';return;}
        if(type.value==='service'&&!get('serviceBookingSelect').value || type.value==='order'&&!get('orderSelect').value){error.textContent='Vui lòng chọn đúng lịch hẹn hoặc đơn hàng liên quan.';return;}
        button.disabled=true;button.textContent='Đang gửi…';
        mediaRoot.inert=true;
        const locked=[...form.querySelectorAll('input,select,textarea')].map(el=>[el,el.disabled]);locked.forEach(([el])=>el.disabled=true);
        try{
            const mediaAssetIds=await editor.prepare();
            const actor=await db.auth.getUser();
            if(!form.isConnected||closed||actor.error||actor.data?.user?.id!==native.data.user.id)throw Error('Phiên gửi yêu cầu đã thay đổi.');
            const saved=await window.PawPalSupport.createTicket(title,type.value,content,[],{requestId,bookingId:get('serviceBookingSelect').value,orderId:get('orderSelect').value,mediaAssetIds});
            if(saved?.id!==requestId)throw Error('Chưa xác nhận được kết quả lưu. Vui lòng thử lại.');
            editor.saved();sessionStorage.removeItem(key);location.hash='support';
        }catch(e){error.textContent=e.message;button.disabled=false;button.textContent='Gửi yêu cầu';}
        finally{mediaRoot.inert=false;locked.forEach(([el,disabled])=>el.disabled=disabled);}
    };
    button.disabled=false;button.textContent='Gửi yêu cầu';
}
export const init=initSupportCreate;
