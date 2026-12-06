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
    const cleanText=text=>String(text||'').replace(/\s*&\s*/g,' và ').trim();
    const compactCode=code=>{
        const raw=String(code||'').trim();
        if(!raw||raw.length<=18)return raw;
        return `${raw.slice(0,12)}…${raw.slice(-4)}`;
    };
    const formatPetTag=petName=>{
        const name=cleanText(petName);
        if(!name)return '';
        return /^bé\b/i.test(name)?name:`Bé ${name}`;
    };
    const vnDateFormatter=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
    const vnTimeFormatter=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    function formatBookingDateTime(raw){
        const text=String(raw||'').trim();
        if(!text)return {dateText:'',timeText:'',combined:''};
        if(/^\d{4}-\d{2}-\d{2}$/.test(text)){
            const [y,m,d]=text.split('-');
            const dateText=`${d}/${m}/${y}`;
            return {dateText,timeText:'',combined:dateText};
        }
        const date=new Date(text);
        if(!Number.isFinite(date.getTime()))return {dateText:text,timeText:'',combined:text};
        const dateText=vnDateFormatter.format(date);
        const timeText=vnTimeFormatter.format(date);
        return {dateText,timeText,combined:`${timeText} · ${dateText}`};
    }
    function bookingStatusMeta(status){
        const key=String(status||'').trim().toLowerCase();
        const map={
            pending:{text:'Chờ xác nhận',tone:'pending'},
            cho_xac_nhan:{text:'Chờ xác nhận',tone:'pending'},
            dang_giu_cho:{text:'Đang giữ chỗ',tone:'pending'},
            confirmed:{text:'Đã xác nhận',tone:'info'},
            upcoming:{text:'Đã xác nhận',tone:'info'},
            da_xac_nhan:{text:'Đã xác nhận',tone:'info'},
            accepted:{text:'Đã tiếp nhận',tone:'info'},
            da_check_in:{text:'Đã tiếp nhận',tone:'info'},
            'in-progress':{text:'Đang thực hiện',tone:'info'},
            in_progress:{text:'Đang thực hiện',tone:'info'},
            dang_thuc_hien:{text:'Đang thực hiện',tone:'info'},
            ready_for_pickup:{text:'Chờ đón bé',tone:'info'},
            completed:{text:'Hoàn thành',tone:'success'},
            done:{text:'Hoàn thành',tone:'success'},
            da_hoan_tat:{text:'Hoàn thành',tone:'success'},
            cancelled:{text:'Đã hủy',tone:'danger'},
            da_huy:{text:'Đã hủy',tone:'danger'},
            no_show:{text:'Khách không đến',tone:'danger'},
            vang_mat:{text:'Khách không đến',tone:'danger'},
            expired:{text:'Đã hết hạn',tone:'neutral'},
            da_het_han:{text:'Đã hết hạn',tone:'neutral'}
        };
        return map[key]||null;
    }
    const el=(tag,cls,text)=>{
        const node=document.createElement(tag);
        if(cls)node.className=cls;
        if(text!=null)node.textContent=text;
        return node;
    };
    const bookingInputLabel=b=>{
        const service=cleanText(b?.serviceName)||'Lịch hẹn dịch vụ';
        const pet=formatPetTag(b?.petName);
        const when=formatBookingDateTime(b?.date);
        const core=[service,pet].filter(Boolean).join(' · ');
        return when.combined?`${core} (${when.combined})`:core;
    };
    const orderInputLabel=o=>{
        const product=cleanText(o?.products?.[0]?.name);
        const code=compactCode(o?.id);
        if(product&&code)return `${product} (${code})`;
        return product||code||String(o?.id||'');
    };
    function renderBookingChoice(choice,b){
        const service=cleanText(b?.serviceName)||'Lịch hẹn dịch vụ';
        const pet=formatPetTag(b?.petName);
        const when=formatBookingDateTime(b?.date);
        const status=bookingStatusMeta(b?.status);
        const staff=cleanText(b?.staff);
        const code=compactCode(b?.id);
        const top=el('span','support-context-option-top');
        const title=el('span','support-context-option-title');
        title.append(document.createTextNode(service));
        if(pet){
            title.append(document.createTextNode(' · '));
            title.append(el('span','support-context-option-pet',pet));
        }
        top.append(title);
        if(status)top.append(el('span',`support-context-status is-${status.tone}`,status.text));
        const meta=el('span','support-context-option-meta');
        if(when.combined)meta.append(el('span',null,when.combined));
        if(staff)meta.append(el('span',null,`Nhân viên: ${staff}`));
        if(code)meta.append(el('span','support-context-option-code',`Mã: ${code}`));
        choice.title=b?.id||'';
        choice.append(top);
        if(meta.childNodes.length)choice.append(meta);
    }
    function renderOrderChoice(choice,o){
        const product=cleanText(o?.products?.[0]?.name)||'Đơn hàng PawPal';
        const code=compactCode(o?.id);
        const top=el('span','support-context-option-top');
        top.append(el('span','support-context-option-title',product));
        choice.title=o?.id||'';
        choice.append(top);
        if(code){
            const meta=el('span','support-context-option-meta');
            meta.append(el('span','support-context-option-code',`Mã đơn: ${code}`));
            choice.append(meta);
        }
    }
    function renderContextSummary(box,row,kind,onClear){
        if(!box)return;
        box.replaceChildren();
        if(!row){box.hidden=true;return;}
        box.hidden=false;
        const head=el('div','support-context-summary-head');
        const title=el('div','support-context-summary-title');
        title.append(document.createTextNode(kind==='bookings'?'Lịch hẹn đã chọn':'Đơn hàng đã chọn'));
        if(kind==='bookings'){
            const status=bookingStatusMeta(row.status);
            if(status)title.append(el('span',`support-context-status is-${status.tone}`,status.text));
        }
        const clear=el('button','support-context-clear','Bỏ chọn');
        clear.type='button';
        clear.onclick=onClear;
        head.append(title,clear);
        const meta=el('div','support-context-summary-meta');
        const addPair=(label,val)=>{
            if(!val)return;
            const span=el('span');
            span.append(document.createTextNode(`${label}: `),el('strong',null,val));
            meta.append(span);
        };
        if(kind==='bookings'){
            const when=formatBookingDateTime(row.date);
            addPair('Dịch vụ',cleanText(row.serviceName)||'Lịch hẹn dịch vụ');
            addPair('Bé cưng',cleanText(row.petName));
            addPair('Thời gian',when.combined);
            addPair('Nhân viên',cleanText(row.staff));
            addPair('Mã lịch hẹn',String(row.id||'').trim());
        }else{
            addPair('Sản phẩm',cleanText(row.products?.[0]?.name));
            addPair('Mã đơn hàng',String(row.id||'').trim());
        }
        box.append(head,meta);
    }
    function autocomplete(searchId,valueId,optionsId,kind,label,renderOption,onSelect=()=>{}) {
        const input=get(searchId),value=get(valueId),options=get(optionsId);
        const close=()=>{options.hidden=true;input.setAttribute('aria-expanded','false');};
        const clear=()=>{input.value='';value.value='';onSelect(null);input.focus();};
        const select=row=>{input.value=label(row);value.value=row._supabaseId;close();onSelect(row,clear);};
        let version=0;
        const render=async(useAll=false)=>{const expected=++version,query=useAll?'':input.value.trim();
            await new Promise(resolve=>setTimeout(resolve,250));if(expected!==version||closed)return;
            options.replaceChildren();
            const loading=el('p','support-context-empty',kind==='bookings'?'Đang tải danh sách lịch hẹn…':'Đang tải danh sách đơn hàng…');
            options.appendChild(loading);
            options.hidden=false;input.setAttribute('aria-expanded','true');
            try{const matches=await API.getContextChoices(user,kind,{query});
                if(expected!==version||closed||!form.isConnected||(!options.contains(document.activeElement)&&document.activeElement!==input))return;
                options.replaceChildren();
                for(const row of matches){
                    const choice=document.createElement('button');
                    choice.type='button';
                    choice.className='support-context-option'+(row._supabaseId&&row._supabaseId===value.value?' is-selected':'');
                    choice.setAttribute('role','option');
                    choice.setAttribute('aria-selected',row._supabaseId&&row._supabaseId===value.value?'true':'false');
                    renderOption(choice,row);
                    choice.onclick=()=>{version++;select(row);};
                    options.appendChild(choice);
                }
                if(!matches.length){options.appendChild(el('p','support-context-empty','Không có lựa chọn phù hợp.'));}
            }catch(e){if(expected!==version||closed)return;options.replaceChildren(el('p','support-context-empty','Chưa tải được giao dịch. Vui lòng thử lại.'));}
            options.hidden=false;input.setAttribute('aria-expanded','true');};
        input.onfocus=()=>render(Boolean(value.value));
        input.oninput=()=>{value.value='';onSelect(null);render(false);};
        input.onkeydown=e=>{
            if(e.key==='Escape')close();
            if(e.key==='ArrowDown'){e.preventDefault();if(options.hidden)render(Boolean(value.value));else options.querySelector('button')?.focus();}
            if(e.key==='Enter'&&!options.hidden){e.preventDefault();options.querySelector('button')?.click();}
        };
        options.addEventListener('keydown',e=>{
            const buttons=[...options.querySelectorAll('button')];
            const index=buttons.indexOf(document.activeElement);
            if(e.key==='Escape'){e.preventDefault();close();input.focus();}
            else if(e.key==='ArrowDown'&&buttons.length){e.preventDefault();buttons[(index+1)%buttons.length].focus();}
            else if(e.key==='ArrowUp'&&buttons.length){e.preventDefault();if(index<=0)input.focus();else buttons[index-1].focus();}
        });
        input.parentElement.addEventListener('focusout',e=>{if(e.relatedTarget&&!input.parentElement.contains(e.relatedTarget))close();});
        form.addEventListener('click',e=>{if(!input.parentElement.contains(e.target))close();});
        return select;
    }
    const selectBooking=autocomplete('serviceBookingSearch','serviceBookingSelect','serviceBookingOptions','bookings',bookingInputLabel,renderBookingChoice,(b,clear)=>renderContextSummary(get('serviceSummaryBox'),b,'bookings',clear));
    const selectOrder=autocomplete('orderSearch','orderSelect','orderOptions','orders',orderInputLabel,renderOrderChoice,(o,clear)=>renderContextSummary(get('orderSummaryBox'),o,'orders',clear));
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
