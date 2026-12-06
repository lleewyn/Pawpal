// Staff reads use only the scoped stage-2 RPCs. Never initialize the management module loaders.
(function () {
    'use strict';
    const modules = {
        Dashboard: [['tab-dashboard', 'Công việc của tôi', 'appointments']],
        'Khách hàng': [['tab-list', 'Khách hàng', 'customers'], ['tab-profile', 'Hồ sơ', 'customer-profile']],
        'Thú cưng': [['tab-pet-list', 'Thú cưng', 'pets'], ['tab-pet-profile', 'Hồ sơ', 'pet-profile']],
        'Dịch vụ': [['tab-service-bookings', 'Được giao', 'appointments'], ['tab-service-detail', 'Hồ sơ', 'service-profile'], ['tab-service-catalog', 'Bảng giá', 'services']],
        'Bán hàng': [['tab-order-list', 'Đơn hàng', 'orders'], ['tab-order-detail', 'Hồ sơ', 'order-profile'], ['tab-order-products', 'Sản phẩm và kho', 'stock'], ['tab-order-promos', 'Ưu đãi', 'offers']],
        'Nhân sự': [['tab-staff-profile', 'Hồ sơ của tôi', 'self'], ['tab-staff-schedule', 'Lịch của tôi', 'schedule'], ['tab-staff-assessment', 'Kết quả của tôi', 'assessment']],
        'Khiếu nại': [['tab-complaint-services', 'Được giao', 'complaints'], ['tab-complaint-detail', 'Hồ sơ', 'complaint-profile']],
        Chatbot: [['tab-live-support', 'Hội thoại của tôi', 'conversations'], ['tab-support-queue', 'Chờ tiếp nhận', 'chat_queue'], ['tab-ai-copilot', 'Trợ lý', 'staff-copilot']]
    };
    const labels = { active: 'Đang hoạt động', available: 'Có thể nhận việc', pending: 'Chờ xử lý', confirmed: 'Đã xác nhận', checked_in: 'Đã tiếp nhận',
        in_progress: 'Đang thực hiện', completed: 'Hoàn thành', cancelled: 'Đã hủy', no_show: 'Vắng mặt', agent_handling: 'Đang hỗ trợ', waiting_agent: 'Chờ tiếp nhận',
        processing: 'Đang xử lý', waiting_manager_approval: 'Chờ Quản lý duyệt', closed: 'Đã đóng', resolved: 'Đã xử lý', leave: 'Nghỉ phép', absent: 'Vắng mặt',
        unavailable: 'Không nhận việc', delivered: 'Đã giao', returned: 'Đã trả hàng', draft: 'Bản nháp', shipping: 'Đang giao', shipped: 'Đã gửi hàng', packing: 'Đang chuẩn bị',
        PASS: 'Đạt', FAIL: 'Chưa đạt', male: 'Đực', female: 'Cái', unknown: 'Chưa rõ', normal: 'Thông thường', high: 'Cần chú ý', urgent: 'Khẩn cấp', low: 'Thấp', reserved: 'Đã giữ phòng', checked_out: 'Đã trả phòng', waiting_customer: 'Chờ khách bổ sung', reprocessing: 'Đang xử lý lại', new: 'Đang tiếp nhận', open: 'Đang tiếp nhận', rejected: 'Đã từ chối' };
    const el = (tag, text, className) => { const node = document.createElement(tag); if (text != null) node.textContent = text; if (className) node.className = className; return node; };
    const date = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' }) : '—';
    const money = value => new Intl.NumberFormat('vi-VN').format(Number(value) || 0) + ' đ';
    const status = value => labels[value] || 'Chưa cập nhật';
    let revision = 0, currentModule = 'Dashboard';
    const storageKey = name => 'pawpal_staff_workspace:' + (window.PawpalAdminAccess?.state.user?.id || '') + ':' + name;
    function defaultHash(name) {
        const list = modules[name] || modules.Dashboard, saved = sessionStorage.getItem(storageKey(name));
        return saved && list.some(tab => '#' + tab[0] === saved.split('?')[0]) ? saved : '#' + list[0][0];
    }
    const columns = {}, targets = {}, profiles = {}, toolbars = {}, rowActions = {}, rowAlerts = {}, screens = {};
    function register(name, config) { Object.assign(columns,config.columns);Object.assign(targets,config.targets);Object.assign(profiles,config.profiles);Object.assign(toolbars,config.toolbars);Object.assign(rowActions,config.rowActions);Object.assign(rowAlerts,config.rowAlerts);if(config.render)screens[name]=config.render; }
    function context(root,target,turn,extra={}) { return {el,date,money,status,read,table,card,facts,go,root,target,turn,isCurrent:()=>turn===revision,refresh:()=>mount(currentModule,target),...extra}; }
    function currentTab(moduleName) {
        const list = modules[moduleName] || modules.Dashboard, hash = location.hash.slice(1).split('?')[0];
        return list.find(tab => tab[0] === hash) || list[0];
    }
    function go(hash, id) { location.hash = hash + (id ? '?id=' + encodeURIComponent(id) : ''); }
    function header(moduleName) {
        const title = document.getElementById('headerModuleTitle'), group = document.getElementById('headerSubtabsGroup');
        if (title) { title.textContent = moduleName === 'Dashboard' ? 'Công việc của tôi' : ''; title.style.display = moduleName === 'Dashboard' ? '' : 'none'; }
        if (!group) return;
        group.replaceChildren();
        if (moduleName === 'Dashboard') return;
        const active = currentTab(moduleName)[0];
        for (const [index, tab] of (modules[moduleName] || []).entries()) {
            if(tab[2]==='staff-copilot'&&!PawpalAdminAccess.state.user.permissions.includes('work.copilot.use'))continue;
            if (index) group.append(el('span', '|', 'workspace-tab-divider'));
            const button = el('button', tab[1], 'header-subtab-btn' + (active === tab[0] ? ' active' : ''));
            button.type = 'button'; button.dataset.tab = tab[0]; group.append(button);
        }
        requestAnimationFrame(()=>{if(window.PawpalAdminAccess?.isStaff())group.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});});
    }
    window.addEventListener('resize',()=>{if(window.PawpalAdminAccess?.isStaff())requestAnimationFrame(()=>document.querySelector('#headerSubtabsGroup .active')?.scrollIntoView({block:'nearest',inline:'nearest'}));});
    window.addEventListener('pawpal:workspace-invalidated',async event=>{
        if(!window.PawpalAdminAccess?.isStaff())return;
        if(document.getElementById('staffCopilotWorkspace'))return;
        const turn=revision,tab=currentTab(currentModule),params=new URLSearchParams(location.hash.split('?')[1]||''),id=params.get('id');
        const scoped={'service-profile':'appointments','complaint-profile':'complaints',conversations:'conversations'}[tab[2]];
        if(scoped&&id){try{const rows=await read(scoped,{id});if(turn!==revision)return;if(!rows.length){PawpalAdminAccess.closeWorkForms();await mount(currentModule,document.querySelector('.admin-preview-content'));return;}
            if(scoped==='conversations'&&(!event.detail?.domains||event.detail.domains.includes('chat'))){
                const update=new CustomEvent('pawpal:staff-chat-updated',{cancelable:true,detail:rows[0]});
                if(!window.dispatchEvent(update))return;
                await mount(currentModule,document.querySelector('.admin-preview-content'));
                return;
            }
        }catch{if(turn!==revision)return;PawpalAdminAccess.closeWorkForms();document.querySelector('.admin-preview-content')?.replaceChildren(el('p','Không thể xác minh phạm vi công việc. Vui lòng tải lại.','workspace-error'));return;}}
        if(turn!==revision)return;
        const editing=[...document.querySelectorAll('.staff-workspace textarea')].some(node=>node.value.trim())||document.querySelector('.admin-modal-overlay.active');
        if(editing){const label=document.getElementById('headerSyncStatus');if(label)label.textContent='Có cập nhật';return;}
        await mount(currentModule,document.querySelector('.admin-preview-content'));
    });
    async function read(kind, { query = '', id = null, page = 1 } = {}) {
        const { data, error } = await window.getSupabaseClient().rpc('get_staff_workspace', { p_kind: kind, p_query: query, p_id: id, p_page: page });
        if (error) throw Error(error.code === '42501' ? 'Bạn không có quyền xem nội dung này.' : 'Không tải được dữ liệu. Vui lòng thử lại.');
        return data.items || [];
    }
    function table(kind, rows, parent, options = {}) {
        const spec = columns[kind] || [], wrapper = el('div', null, 'table-responsive-wrapper'), table = el('table', null, 'admin-table');
        if (kind === 'chat_queue') table.classList.add('workspace-chat-queue-table');
        const thead = document.createElement('thead'), tr = document.createElement('tr');
        spec.forEach(([name]) => tr.append(el('th', name)));

        const rowAction=rowActions[kind],hasActions=!!rowAction?.enabled(options);
        if (targets[kind] || hasActions) tr.append(el('th', 'Thao tác'));
        thead.append(tr); table.append(thead);
        const tbody = document.createElement('tbody');
        if (rows === null) {
            table.append(tbody); wrapper.append(table); parent.append(wrapper);
            window.PawpalAdmin.renderTableSkeleton(tbody);
            return;
        }
        for (const row of rows) {
            const line = document.createElement('tr');
            line.dataset.recordId=row.id;
            const alert=rowAlerts[kind]?.(row);if(alert)line.dataset.alert=alert;
            spec.forEach(([, field]) => line.append(el('td', (typeof field === 'function' ? field(row) : row[field]) ?? '—')));
            if (targets[kind]) {
                const td = document.createElement('td'), link = el('button', 'Xem hồ sơ', 'workspace-text-button');
                link.type = 'button'; link.onclick = () => go(targets[kind], row.id); td.append(link); line.append(td);
            }
            if(hasActions)line.append(rowAction.render({el,read,go,kind,row,options}));
            tbody.append(line);
        }
        if (!rows.length) { const row = document.createElement('tr'), td = el('td', 'Chưa có dữ liệu phù hợp.'); td.colSpan = spec.length + (targets[kind] || hasActions ? 1 : 0); row.append(td); tbody.append(row); }
        table.append(tbody); wrapper.append(table); parent.append(wrapper);
    }
    function card(parent, title) { const node = el('section', null, 'admin-card customer-master-card'); if (title) node.append(el('h2', title, 'admin-card-title')); parent.append(node); return node; }
    function facts(parent, title, pairs) {
        const node = card(parent, title), list = el('dl', null, 'workspace-facts');
        pairs.forEach(([key, value]) => { list.append(el('dt', key), el('dd', value ?? '—')); }); node.append(list); return node;
    }
    async function profile(kind,id,root,turn,target){
        if(!id){card(root).append(el('p','Chọn hồ sơ từ danh sách để xem thông tin.'));return;}
        const spec=profiles[kind];if(!spec)throw Error('Không tìm thấy chức năng hồ sơ.');const result=await read(spec.read,{id});if(turn!==revision)return;const row=result.find(item=>item.id===id);if(!row){card(root).append(el('p','Không tìm thấy hồ sơ trong phạm vi được xem.'));return;}await spec.render(context(root,target,turn,{kind,id,row}));
    }
    document.addEventListener('click',event=>document.querySelectorAll('.workspace-item-menu[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;}));
    document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const menu=document.activeElement?.closest('.workspace-item-menu[open]');if(menu){menu.open=false;menu.querySelector('summary').focus();}});
    async function mount(moduleName, target) {
        if (!window.PawpalAdminAccess?.isStaff()) return;
        currentModule = modules[moduleName] ? moduleName : 'Dashboard';
        if (!modules[currentModule].some(tab => tab[0] === location.hash.slice(1).split('?')[0])) history.replaceState(null, '', defaultHash(currentModule));
        sessionStorage.setItem(storageKey(currentModule), location.hash);
        header(currentModule);
        const turn = ++revision, root = el('div', null, 'staff-workspace'); target.replaceChildren(root);
        const [, title, kind] = currentTab(currentModule), params = new URLSearchParams(location.hash.split('?')[1] || '');
        const id = params.get('id');
        if (id && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) { card(root).append(el('p', 'Mã hồ sơ chưa hợp lệ.')); return; }
        const errorText = el('p', '', 'workspace-error'); errorText.setAttribute('role', 'alert'); root.append(errorText);
        try {
            if (kind.endsWith('-profile')) { await profile(kind, id, root, turn,target); return; }
            if(screens[currentModule]&&await screens[currentModule](context(root,target,turn,{kind,id})))return;
            const main = card(root), tools = el('form', null, 'workspace-toolbar'); tools.setAttribute('onsubmit', 'return false;');
            if (kind === 'orders') main.classList.add('workspace-order-list');
            const heading = el('h2', currentModule === 'Dashboard' ? 'Lịch công việc' : title, 'admin-card-title'); tools.append(heading); main.append(tools);
            toolbars[kind]?.({el,go,tools});
            const searchable = ['customers', 'pets', 'stock', 'orders'].includes(kind), requiredSearch = ['customers', 'pets', 'orders'].includes(kind);
            let query = params.get('q') || '', page = Math.max(1, Number(params.get('page')) || 1), input;
            const content = el('div'), pager = el('nav', null, 'workspace-pager'); pager.setAttribute('aria-label', 'Phân trang'); main.append(content); root.append(pager);
            async function load() {
                errorText.textContent = ''; pager.replaceChildren();
                if (requiredSearch && query.trim().length < 3) { content.textContent = 'Nhập ít nhất 3 ký tự hoặc mã để tra cứu.'; return; }
                content.replaceChildren(); table(kind, null, content);
                try {
                    const rows = await read(kind, { query, page }); if (turn !== revision) return;
                    content.replaceChildren(); table(kind, rows, content);
                    const prev = el('button', '<'), active = el('button', String(page), 'active'), next = el('button', '>');
                    for (const button of [prev, active, next]) button.type = 'button';
                    active.setAttribute('aria-current', 'page'); prev.disabled = page <= 1; next.disabled = rows.length < 10;
                    const jump = value => { const nextParams = new URLSearchParams(); if (query) nextParams.set('q', query); if (value > 1) nextParams.set('page', String(value)); go(currentTab(currentModule)[0] + (nextParams.size ? '?' + nextParams : '')); };
                    prev.onclick = () => jump(page - 1); next.onclick = () => jump(page + 1); pager.append(prev, active, next);
                } catch (error) { if (turn === revision) { content.replaceChildren(); errorText.textContent = error.message; } }
            }
            if (searchable) {
                input = el('input', null, 'admin-input'); input.type = 'search'; input.placeholder = kind === 'orders' ? 'Tìm mã đơn hoặc tên khách hàng' : 'Nhập tên hoặc mã để tìm'; input.setAttribute('aria-label', input.placeholder); input.value = query; input.maxLength = 120;
                const search = el('button', 'Tìm kiếm', 'admin-btn admin-btn-secondary'); search.type = 'button';
                const submit = () => { query = input.value.trim(); const p = new URLSearchParams(); if (query) p.set('q', query); go(currentTab(currentModule)[0] + (p.size ? '?' + p : '')); };
                search.onclick = submit; tools.addEventListener('submit', event => { event.preventDefault(); submit(); }); tools.append(input, search);
            }
            await load();
        } catch (error) { if (turn === revision) errorText.textContent = error.message; }
    }
    window.PawpalAdminViews = Object.freeze({ register, helpers:Object.freeze({date,money,status}), mount, header, defaultHash,
        refresh: () => mount(currentModule, document.querySelector('.admin-preview-content')) });
})();

;
// admin.js - Quản trị hệ thống Pawpal-er

// ====================================================================
// CHUẨN HÓA HÀM ĐỊNH DẠNG THỜI GIAN TOÀN HỆ THỐNG
// Định dạng hiển thị chuẩn: YYYY-MM-DD HH:mm (không giây), YYYY-MM-DD, HH:mm
// ====================================================================
function formatDateTime(dateInput) {
    if (!dateInput) return '—';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function formatDate(dateInput) {
    if (!dateInput) return '—';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function formatTime(dateInput) {
    if (!dateInput) return '—';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${min}`;
}

function toUnaccent(str) {
    if (!str) return '';
    return String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, m => m === 'đ' ? 'd' : 'D')
        .toLowerCase()
        .trim();
}

function matchSearch(sourceText, searchTerm) {
    if (!searchTerm) return true;
    if (!sourceText) return false;
    const src = String(sourceText).toLowerCase();
    const query = String(searchTerm).toLowerCase().trim();
    if (src.includes(query)) return true;
    return toUnaccent(sourceText).includes(toUnaccent(searchTerm));
}

if (typeof window !== 'undefined') {
    window.formatDateTime = formatDateTime;
    window.formatDate = formatDate;
    window.formatTime = formatTime;
    window.toUnaccent = toUnaccent;
    window.matchSearch = matchSearch;
}

// ====================================================================
// GĐ-02: HỢP ĐỒNG ÁNH XẠ ENUM VÀ CHUẨN HÓA DỮ LIỆU TOÀN HỆ THỐNG
// Đồng bộ 100% giữa Database Supabase (tiếng Việt snake_case) và UI Admin
// ====================================================================
const PawpalEnum = {
    // 1. APPOINTMENT STATUS (Lịch hẹn dịch vụ)
    appointmentStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'da_hoan_tat':
            case 'completed':
            case 'da_hoan_thanh':
                return { raw: 'da_hoan_tat', label: 'Đã hoàn tất', badgeClass: 'badge-success', isCompleted: true };
            case 'dang_thuc_hien':
            case 'in_progress':
            case 'processing':
                return { raw: 'dang_thuc_hien', label: 'Đang thực hiện', badgeClass: 'badge-primary', isCompleted: false };
            case 'da_xac_nhan':
            case 'confirmed':
                return { raw: 'da_xac_nhan', label: 'Đã xác nhận', badgeClass: 'badge-info', isCompleted: false };
            case 'cho_xac_nhan':
            case 'pending':
                return { raw: 'cho_xac_nhan', label: 'Chờ xác nhận', badgeClass: 'badge-warning', isCompleted: false };
            case 'da_check_in':
            case 'checked_in':
                return { raw: 'da_check_in', label: 'Đã check-in', badgeClass: 'badge-info', isCompleted: false };
            case 'vang_mat':
            case 'no_show':
                return { raw: 'vang_mat', label: 'Vắng mặt', badgeClass: 'badge-secondary', isCompleted: false };
            case 'da_huy':
            case 'cancelled':
            case 'canceled':
                return { raw: 'da_huy', label: 'Đã hủy', badgeClass: 'badge-danger', isCompleted: false };
            default:
                return { raw: raw || 'chua_ro', label: raw ? raw : 'Chưa rõ', badgeClass: 'badge-secondary', isCompleted: false };
        }
    },
    isAppointmentCompleted(val) {
        const raw = String(val || '').toLowerCase().trim();
        return raw === 'da_hoan_tat' || raw === 'completed' || raw === 'da_hoan_thanh';
    },

    // 2. ORDER STATUS (Đơn hàng sản phẩm)
    orderStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'da_giao_hang':
            case 'delivered':
            case 'completed':
                return { raw: 'da_giao_hang', label: 'Đã giao hàng', badgeClass: 'badge-success', isFinal: true };
            case 'dang_giao_hang':
            case 'shipping':
            case 'delivering':
                return { raw: 'dang_giao_hang', label: 'Đang giao hàng', badgeClass: 'badge-primary', isFinal: false };
            case 'dang_dong_goi':
            case 'packing':
            case 'processing':
                return { raw: 'dang_dong_goi', label: 'Đang đóng gói', badgeClass: 'badge-info', isFinal: false };
            case 'cho_xac_nhan':
            case 'pending':
            case 'confirmed':
                return { raw: 'cho_xac_nhan', label: 'Chờ xác nhận', badgeClass: 'badge-warning', isFinal: false };
            case 'da_tra_hang':
            case 'returned':
                return { raw: 'da_tra_hang', label: 'Đã trả hàng', badgeClass: 'badge-danger', isFinal: true };
            case 'da_huy':
            case 'cancelled':
            case 'canceled':
                return { raw: 'da_huy', label: 'Đã hủy', badgeClass: 'badge-danger', isFinal: true };
            default:
                return { raw: raw || 'chua_ro', label: raw ? raw : 'Chưa rõ', badgeClass: 'badge-secondary', isFinal: false };
        }
    },

    // 3. PAYMENT STATUS (Trạng thái thanh toán)
    paymentStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'da_thanh_toan':
            case 'paid':
                return { raw: 'da_thanh_toan', label: 'Đã thanh toán', badgeClass: 'badge-success', isPaid: true };
            case 'da_hoan_tien':
            case 'refunded':
                return { raw: 'da_hoan_tien', label: 'Đã hoàn tiền', badgeClass: 'badge-info', isPaid: false };
            case 'chua_thanh_toan':
            case 'unpaid':
            case 'pending':
                return { raw: 'chua_thanh_toan', label: 'Chưa thanh toán', badgeClass: 'badge-warning', isPaid: false };
            default:
                return { raw: raw || 'chua_thanh_toan', label: 'Chưa thanh toán', badgeClass: 'badge-warning', isPaid: false };
        }
    },

    // 4. GENDER (Khách hàng & Thú cưng - Khắc phục F-006: không gán NULL thành Khác)
    gender(val) {
        if (!val || val === 'null' || val === 'undefined') return 'Chưa cập nhật';
        const raw = String(val).toLowerCase().trim();
        if (raw === 'nam' || raw === 'male') return 'Nam';
        if (raw === 'nu' || raw === 'nữ' || raw === 'female') return 'Nữ';
        if (raw === 'khac' || raw === 'khác' || raw === 'other') return 'Khác';
        return String(val);
    },

    // 5. ACCOUNT STATUS (Khách hàng & Nhân sự - Khắc phục F-020, F-023: tách biệt tạm khóa và đã khóa)
    accountStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'dang_hoat_dong':
            case 'active':
                return { raw: 'dang_hoat_dong', label: 'Đang hoạt động', badgeClass: 'badge-success', isLocked: false };
            case 'tam_khoa':
            case 'temporary_locked':
                return { raw: 'tam_khoa', label: 'Tạm khóa', badgeClass: 'badge-warning', isLocked: true };
            case 'da_khoa':
            case 'locked':
            case 'inactive':
                return { raw: 'da_khoa', label: 'Đã khóa', badgeClass: 'badge-danger', isLocked: true };
            default:
                return { raw: raw || 'dang_hoat_dong', label: 'Đang hoạt động', badgeClass: 'badge-success', isLocked: false };
        }
    },

    // 6. SUPPORT TICKET STATUS (Khắc phục F-007, F-016: phân biệt rõ từ chối vs đã đóng)
    ticketStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'mo':
            case 'pending':
            case 'open':
            case 'new':
                return { raw: 'mo', label: 'Chờ xử lý', badgeClass: 'badge-warning', isPending: true, isClosed: false };
            case 'dang_xu_ly':
            case 'processing':
            case 'in_progress':
                return { raw: 'dang_xu_ly', label: 'Đang xử lý', badgeClass: 'badge-primary', isPending: true, isClosed: false };
            case 'cho_khach_hang':
            case 'waiting_customer':
                return { raw: 'cho_khach_hang', label: 'Chờ khách hàng', badgeClass: 'badge-info', isPending: true, isClosed: false };
            case 'da_giai_quyet':
            case 'completed':
            case 'resolved':
                return { raw: 'da_giai_quyet', label: 'Đã giải quyết', badgeClass: 'badge-success', isPending: false, isClosed: true };
            case 'da_dong':
            case 'closed':
                return { raw: 'da_dong', label: 'Đã đóng', badgeClass: 'badge-secondary', isPending: false, isClosed: true };
            case 'tu_choi':
            case 'rejected':
                return { raw: 'tu_choi', label: 'Từ chối', badgeClass: 'badge-danger', isPending: false, isClosed: true };
            default:
                return { raw: raw || 'mo', label: raw || 'Chờ xử lý', badgeClass: 'badge-warning', isPending: true, isClosed: false };
        }
    },

    // 7. PRIORITY (Mức ưu tiên khiếu nại - Bảo toàn mức khẩn cấp riêng)
    priority(val) {
        const raw = String(val || '').toLowerCase().trim();
        if (raw.includes('khan_cap') || raw.includes('khẩn cấp') || raw === 'urgent' || raw === 'emergency') {
            return { raw: 'khan_cap', label: 'Khẩn cấp', badgeClass: 'badge-danger', level: 4 };
        }
        if (raw === 'cao' || raw === 'high') {
            return { raw: 'cao', label: 'Cao', badgeClass: 'badge-warning', level: 3 };
        }
        if (raw.includes('trung_binh') || raw.includes('trung bình') || raw.includes('bình thường') || raw === 'normal' || raw === 'medium') {
            return { raw: 'trung_binh', label: 'Trung bình', badgeClass: 'badge-info', level: 2 };
        }
        if (raw === 'thap' || raw === 'thấp' || raw === 'low') {
            return { raw: 'thap', label: 'Thấp', badgeClass: 'badge-secondary', level: 1 };
        }
        return { raw: raw || 'trung_binh', label: 'Trung bình', badgeClass: 'badge-info', level: 2 };
    },

    // 8. SHIFT REQUEST TYPE & STATUS (Khắc phục F-018: không gửi LEAVE/SWAP hay PENDING/APPROVED)
    shiftRequestType(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'xin_nghi':
            case 'leave':
                return { raw: 'xin_nghi', label: 'Nghỉ phép' };
            case 'doi_ca':
            case 'swap':
                return { raw: 'doi_ca', label: 'Đổi ca' };
            case 'tang_ca':
            case 'overtime':
                return { raw: 'tang_ca', label: 'Tăng ca' };
            default:
                return { raw: raw || 'xin_nghi', label: 'Nghỉ phép' };
        }
    },
    shiftRequestStatus(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'cho_duyet':
            case 'pending':
                return { raw: 'cho_duyet', label: 'Chờ duyệt', badgeClass: 'badge-warning' };
            case 'da_duyet':
            case 'approved':
                return { raw: 'da_duyet', label: 'Đã duyệt', badgeClass: 'badge-success' };
            case 'tu_choi':
            case 'rejected':
                return { raw: 'tu_choi', label: 'Từ chối', badgeClass: 'badge-danger' };
            default:
                return { raw: raw || 'cho_duyet', label: 'Chờ duyệt', badgeClass: 'badge-warning' };
        }
    },

    // 9. SHIFT TIME (Ca làm việc)
    shift(val) {
        const raw = String(val || '').toLowerCase().trim();
        switch (raw) {
            case 'ca_sang':
            case 'morning':
                return { raw: 'ca_sang', label: 'Ca sáng (08:00 - 12:00)' };
            case 'ca_chieu':
            case 'afternoon':
                return { raw: 'ca_chieu', label: 'Ca chiều (13:00 - 17:00)' };
            case 'ca_toi':
            case 'evening':
                return { raw: 'ca_toi', label: 'Ca tối (18:00 - 21:00)' };
            default:
                return { raw: raw || 'ca_sang', label: raw || 'Ca sáng' };
        }
    },

    // 10. SPECIES (Loài thú cưng)
    species(val) {
        const raw = String(val || '').toLowerCase().trim();
        if (raw === 'dog' || raw === 'cho' || raw === 'chó') return { raw: 'cho', label: 'Chó' };
        if (raw === 'cat' || raw === 'meo' || raw === 'mèo') return { raw: 'meo', label: 'Mèo' };
        if (raw === 'rabbit' || raw === 'tho' || raw === 'thỏ') return { raw: 'tho', label: 'Thỏ' };
        if (raw.includes('hamster') || raw.includes('chuột')) return { raw: 'hamster', label: 'Chuột Hamster' };
        if (raw.includes('thu_nho') || raw.includes('thú nhỏ')) return { raw: 'thu_nho', label: 'Thú nhỏ' };
        return { raw: 'khac', label: val || 'Khác' };
    }
};

if (typeof window !== 'undefined') {
    window.PawpalEnum = PawpalEnum;
}

function getAdminSessionUser() {
    try {
        const raw = sessionStorage.getItem('pawpal_admin_user') 
                 || localStorage.getItem('pawpal_admin_user');
        if (raw) {
            const user = typeof raw === 'string' ? JSON.parse(raw) : raw;
            // Bảo mật nghiêm ngặt: Tuyệt đối không cho phép tài khoản Khách hàng truy cập Admin
            if (user && (user.role === 'customer' || user.system_role === 'CUSTOMER')) {
                sessionStorage.removeItem('pawpal_admin_user');
                localStorage.removeItem('pawpal_admin_user');
                return null;
            }
            if (user && (user.id || user.auth_user_id || user.email)) {
                return user;
            }
        }
    } catch (e) {}
    return null;
}

document.addEventListener('DOMContentLoaded', async () => {
    const access = window.PawpalAdminAccess;
    const verified = await access?.ready;
    if (!verified) {
        access?.showError(access.state.error);
        return;
    }
    access.applyNavigation();
    // Tắt tính năng tự khôi phục vị trí cuộn của trình duyệt để triệt tiêu 100% hiện tượng trôi Header bar
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    // Khóa cứng cửa sổ window tại vị trí đỉnh để Header và Sidebar Brand luôn cố định tuyệt đối
    window.addEventListener('scroll', () => {
        if (window.scrollY !== 0 || window.scrollX !== 0) {
            window.scrollTo(0, 0);
        }
    }, { passive: false });

    const adminUser = verified.user;
    if (!adminUser) {
        window.location.replace('/admin/login');
        return;
    }
    const headerUserTag = document.querySelector('.header-user-tag');
    if (headerUserTag && adminUser) {
        const name = adminUser.name || adminUser.full_name;
        const roleLabel = access.isAdmin() ? 'Quản lý' : 'Nhân viên';
        headerUserTag.textContent = name ? `${name} (${roleLabel})` : 'Quản trị viên';
    }
    const sidebarBtns = document.querySelectorAll('.sidebar-menu-btn');
    const moduleTitleEl = document.getElementById('headerModuleTitle');
    const subtabsContainer = document.getElementById('headerSubtabsGroup');
    const deepBreadcrumbEl = document.getElementById('headerDeepBreadcrumb');
    const contentArea = document.querySelector('.admin-preview-content');
    const headerSyncStatusEl = document.getElementById('headerSyncStatus');
    const btnHeaderRefreshEl = document.getElementById('btnHeaderRefresh');
    window.addEventListener('pawpal:workspace-invalidated',event=>{
        if(!access.isAdmin()||document.hidden||btnHeaderRefreshEl?.disabled)return;
        const activeModule=sessionStorage.getItem('pawpal_admin_active_module');
        if(activeModule==='Dashboard'||event.detail?.modules&&!event.detail.modules.includes(activeModule))return;
        if(document.querySelector('.admin-modal-overlay.active')){const label=document.getElementById('headerSyncStatus');if(label)label.textContent='Có cập nhật';return;}
        btnHeaderRefreshEl?.click();
    });

    function updateHeaderSync(state = 'idle', customText = null) {
        if (!headerSyncStatusEl) return;
        headerSyncStatusEl.classList.remove('is-syncing', 'is-error');
        if (state === 'syncing') {
            headerSyncStatusEl.classList.add('is-syncing');
            headerSyncStatusEl.textContent = customText || 'Đang đồng bộ...';
        } else if (state === 'error') {
            headerSyncStatusEl.classList.add('is-error');
            headerSyncStatusEl.textContent = customText || 'Không thể đồng bộ';
        } else {
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            headerSyncStatusEl.textContent = customText || `Đã đồng bộ lúc ${hh}:${mm}`;
        }
    }

    window.addEventListener('pawpal:data-refreshed', () => {
        updateHeaderSync('idle');
    });

    btnHeaderRefreshEl?.addEventListener('click', async () => {
        const activeMod = sessionStorage.getItem('pawpal_admin_active_module') || 'Dashboard';
        updateHeaderSync('syncing', 'Đang làm mới...');
        btnHeaderRefreshEl.disabled = true;
        btnHeaderRefreshEl.style.opacity = '0.6';

        try {
            await access.verify();
            if (access.isStaff()) {
                await window.PawpalAdminViews.refresh();
                updateHeaderSync('idle');
                return;
            }
            if (activeMod === 'Dashboard') {
                window.PawpalDataStore?.invalidate('dashboard:*');
                if (window.PawpalDashboard?.refresh) {
                    await window.PawpalDashboard.refresh({ force: true });
                } else {
                    if (window.PawpalDashboard?.loadDashboardData) {
                        await window.PawpalDashboard.loadDashboardData({ force: true });
                        window.PawpalDashboard.init?.();
                    }
                    if (window.PawpalOperationsDashboard?.refresh) {
                        await window.PawpalOperationsDashboard.refresh();
                    }
                    if (window.PawpalBusinessDashboard?.refresh) {
                        await window.PawpalBusinessDashboard.refresh();
                    }
                }
            } else if (activeMod === 'Khách hàng' && window.PawpalCustomers?.loadCustomersModuleData) {
                window.PawpalDataStore?.invalidate('customers:*');
                await window.PawpalCustomers.loadCustomersModuleData({ force: true });
                window.PawpalCustomers.subtabs?.list?.renderCustomersTable?.();
            } else if (activeMod === 'Thú cưng' && window.PawpalPets?.loadPetsModuleData) {
                window.PawpalDataStore?.invalidate('pets:*');
                await window.PawpalPets.loadPetsModuleData({ force: true });
                window.PawpalPets.subtabs?.list?.renderPetsTable?.();
            } else if (activeMod === 'Dịch vụ' && window.PawpalServices?.loadServicesData) {
                window.PawpalDataStore?.invalidate('services:*');
                await window.PawpalServices.loadServicesData({ force: true });
                window.PawpalServices.subtabs?.bookings?.renderBookingsTable?.();
            } else if (activeMod === 'Bán hàng' && window.PawpalOrdersModule?.syncOrdersAndProductsFromSupabase) {
                window.PawpalDataStore?.invalidate('orders:*');
                await window.PawpalOrdersModule.syncOrdersAndProductsFromSupabase({ force: true });
            } else if (activeMod === 'Nhân sự' && window.PawpalStaff?.loadStaffModuleData) {
                window.PawpalDataStore?.invalidate('staff:*');
                await window.PawpalStaff.loadStaffModuleData({ force: true });
                window.PawpalStaff.subtabs?.list?.renderStaffTable?.();
            } else if (activeMod === 'Khiếu nại' && window.PawpalComplaints?.loadComplaintsModuleData) {
                window.PawpalDataStore?.invalidate('complaints:*');
                await window.PawpalComplaints.loadComplaintsModuleData({ force: true });
            } else if (activeMod === 'Cấu hình' && window.PawpalSettings?.loadSettingsModuleData) {
                window.PawpalDataStore?.invalidate('settings:*');
                await window.PawpalSettings.loadSettingsModuleData({ force: true });
            } else if (activeMod === 'Chatbot' && window.PawpalChatbot?.loadInboxSummary) {
                await window.PawpalChatbot.loadInboxSummary();
            }
            updateHeaderSync('idle');
        } catch (err) {
            if (!access.state.role) access.showError(err);
            console.warn('[Admin] Lỗi làm mới dữ liệu phân hệ:', err);
            updateHeaderSync('error', 'Lỗi làm mới');
        } finally {
            btnHeaderRefreshEl.disabled = false;
            btnHeaderRefreshEl.style.opacity = '1';
        }
    });

    // ====================================================================
    // MODULE HTML CACHE — Lưu HTML đã tải để không fetch lại khi quay về
    // ====================================================================
    const _moduleHtmlCache = new Map();

    // ====================================================================
    // MODULE DOM CACHE — Giữ nguyên DOM đã render, chuyển module = show/hide
    // ====================================================================
    const _moduleDomCache = new Map();   // moduleName → HTMLElement
    const _moduleScriptsLoaded = new Set(); // src string đã load → không load lại
    let _currentModule = null;

    // Header subtabs are rendered by the shell and may be replaced when a
    // module script initializes. Delegate the click so every render remains
    // functional, including the Cấu hình tabs.
    document.addEventListener('click', (event) => {
        const tabButton = event.target.closest('.header-subtab-btn');
        if (!tabButton) return;
        const tabId = tabButton.getAttribute('data-tab') || tabButton.getAttribute('data-subtab');
        if (!tabId) return;
        if (access.isStaff()) {
            event.preventDefault();
            window.location.hash = '#' + tabId;
            return;
        }
        const moduleName = sessionStorage.getItem('pawpal_admin_active_module');
        const config = MODULE_SUBTABS_MAP[moduleName];
        if (!config || !config.subtabs.some(tab => tab.id === tabId)) return;
        event.preventDefault();
        config.storageKey && sessionStorage.setItem(config.storageKey, tabId);
        document.querySelectorAll('.admin-preview-content .subtab-content').forEach(section => {
            section.classList.toggle('active', section.id === `subtab-${tabId}`);
        });
        document.querySelectorAll('.header-subtab-btn').forEach(button => {
            const bTabId = button.getAttribute('data-tab') || button.getAttribute('data-subtab');
            button.classList.toggle('active', bTabId === tabId);
        });
        const hash = moduleName === 'Khách hàng' ? window.PawpalCustomers?.getSubtabHash?.(tabId) || `#${tabId}` : `#${tabId}`;
        if (window.location.hash !== hash) history.pushState(null, '', hash);

        window.dispatchEvent(new CustomEvent('admin:subtab-change', {
            detail: { module: moduleName, tabId }
        }));
    });


    const MODULE_SUBTABS_MAP = {
        'Dashboard': {
            title: '',
            defaultTab: 'tab-dashboard-business',
            storageKey: 'pawpal_admin_dashboard_subtab',
            subtabs: [
                { id: 'tab-dashboard-business', label: 'Kinh doanh' },
                { id: 'tab-dashboard-operations', label: 'Vận hành' }
            ]
        },
        'Khách hàng': {
            title: '',
            defaultTab: 'tab-list',
            storageKey: 'pawpal_admin_customer_subtab',
            subtabs: [
                { id: 'tab-list', label: 'Khách hàng' },
                { id: 'tab-profile', label: 'Hồ sơ' },
                { id: 'tab-pawpoint', label: 'Pawpoint' }
            ]
        },
        'Thú cưng': {
            title: '',
            defaultTab: 'tab-pet-list',
            storageKey: 'pawpal_admin_pet_subtab',
            subtabs: [
                { id: 'tab-pet-list', label: 'Thú cưng' },
                { id: 'tab-pet-profile', label: 'Hồ sơ' },
                { id: 'tab-pet-carelog', label: 'Nhật ký' },
                { id: 'tab-pet-reminders', label: 'Nhắc lịch' }
            ]
        },
        'Dịch vụ': {
            title: '',
            defaultTab: 'tab-service-bookings',
            storageKey: 'pawpal_admin_services_active_subtab',
            subtabs: [
                { id: 'tab-service-bookings', label: 'Lịch hẹn' },
                { id: 'tab-service-detail', label: 'Hồ sơ' },
                { id: 'tab-service-catalog', label: 'Bảng giá' },
                { id: 'tab-service-reviews', label: 'Đánh giá' }
            ]
        },
        'Bán hàng': {
            title: '',
            defaultTab: 'tab-order-list',
            storageKey: 'pawpal_admin_order_subtab',
            subtabs: [
                { id: 'tab-order-list', label: 'Đơn hàng' },
                { id: 'tab-order-detail', label: 'Hồ sơ' },
                { id: 'tab-order-products', label: 'Sản phẩm và Kho' },
                { id: 'tab-order-promos', label: 'Khuyến mãi' }
            ]
        },
        'Nhân sự': {
            title: '',
            defaultTab: 'tab-staff-list',
            storageKey: 'pawpal_admin_staff_active_subtab',
            subtabs: [
                { id: 'tab-staff-list', label: 'Nhân sự' },
                { id: 'tab-staff-profile', label: 'Hồ sơ' },
                { id: 'tab-staff-schedule', label: 'Lịch làm việc' },
                { id: 'tab-staff-assessment', label: 'Đánh giá' }
            ]
        },
        'Khiếu nại': {
            title: '',
            defaultTab: 'tab-complaint-services',
            storageKey: 'pawpal_admin_complaint_active_subtab',
            subtabs: [
                { id: 'tab-complaint-services', label: 'Theo dịch vụ', badgeId: 'badgeServiceComplaintsCount' },
                { id: 'tab-complaint-orders', label: 'Theo đơn hàng', badgeId: 'badgeOrderComplaintsCount' },
                { id: 'tab-complaint-detail', label: 'Hồ sơ' }
            ]
        },
        'Chatbot': {
            title: '',
            defaultTab: 'tab-live-support',
            storageKey: 'pawpal_admin_chatbot_subtab',
            subtabs: [
                { id: 'tab-live-support', label: 'Trực chat' },
                { id: 'tab-ai-copilot', label: 'Trợ lý AI' },
                { id: 'tab-chatbot-rules', label: 'Quy định' }
            ]
        },
        'Cấu hình': {
            title: '',
            defaultTab: 'tab-banner-promos',
            storageKey: 'pawpal_admin_settings_subtab',
            subtabs: [
                { id: 'tab-banner-promos', label: 'Banner và Khuyến mãi' },
                { id: 'tab-content-management', label: 'Bài viết' },
                { id: 'tab-system-config', label: 'Cấu hình' },
                { id: 'tab-audit-logs', label: 'Nhật ký' }
            ]
        }
    };

    function renderHeaderSubtabsInstant(moduleName) {
        if (access.isStaff()) { window.PawpalAdminViews.header(moduleName); return; }
        const config = MODULE_SUBTABS_MAP[moduleName];
        if (!config) return;

        if (config.title) {
            if (moduleTitleEl) {
                moduleTitleEl.textContent = config.title;
                moduleTitleEl.style.display = 'inline-block';
            }
            if (subtabsContainer) subtabsContainer.innerHTML = '';
            if (deepBreadcrumbEl) deepBreadcrumbEl.innerHTML = '';
            return;
        }

        if (moduleTitleEl) {
            moduleTitleEl.textContent = '';
            moduleTitleEl.style.display = 'none';
        }

        if (!subtabsContainer) return;

        // Xác định subtab active hiện tại từ URL hash hoặc storage
        const currentHash = (window.location.hash || '').replace('#', '');
        const savedTab = config.storageKey ? sessionStorage.getItem(config.storageKey) : null;
        let activeTabId = config.defaultTab;

        if (currentHash && config.subtabs.some(s => s.id === currentHash)) {
            activeTabId = currentHash;
        } else if (savedTab && config.subtabs.some(s => s.id === savedTab)) {
            activeTabId = savedTab;
        }

        subtabsContainer.innerHTML = config.subtabs.map((s, idx) => {
            const isActive = s.id === activeTabId;
            const divider = idx < config.subtabs.length - 1 ? '<span class="subtab-divider">|</span>' : '';
            const badgeHtml = s.badgeId ? `<span id="${s.badgeId}" class="header-subtab-badge" style="display:none"></span>` : '';
            return `<button type="button" class="header-subtab-btn ${isActive ? 'active' : ''}" data-subtab="${s.id}" data-tab="${s.id}">${s.label}${badgeHtml}</button>${divider}`;
        }).join('');

        if (moduleName === 'Khiếu nại' && window.PawpalComplaints?.updateComplaintsKpis) {
            window.PawpalComplaints.updateComplaintsKpis();
        }

        if (deepBreadcrumbEl && (!activeTabId.includes('profile') && !activeTabId.includes('detail'))) {
            deepBreadcrumbEl.innerHTML = '';
        }
    }

    function syncActiveSubtabPane(contentArea, moduleName) {
        if (!contentArea) return;
        const config = MODULE_SUBTABS_MAP[moduleName];
        if (!config || !config.subtabs || config.subtabs.length === 0) return;

        const currentHash = (window.location.hash || '').replace('#', '');
        const customerTab = moduleName === 'Khách hàng' ? normalizeSubtabId(currentHash) : currentHash;
        const savedTab = config.storageKey ? sessionStorage.getItem(config.storageKey) : null;
        let targetTabId = config.defaultTab;

        if (customerTab && config.subtabs.some(s => s.id === customerTab)) {
            targetTabId = customerTab;
        } else if (savedTab && config.subtabs.some(s => s.id === savedTab)) {
            targetTabId = savedTab;
        }

        const sections = contentArea.querySelectorAll('.subtab-content');
        if (sections && sections.length > 0) {
            sections.forEach(sec => sec.classList.remove('active'));
            const targetSec = contentArea.querySelector(`#subtab-${targetTabId}`);
            if (targetSec) {
                targetSec.classList.add('active');
            } else if (sections[0]) {
                sections[0].classList.add('active');
                targetTabId = config.defaultTab || sections[0].id.replace('subtab-', '');
            }
        }

        const preserveCustomerProfile = moduleName === 'Khách hàng' && targetTabId === 'tab-profile'
            && customerTab === 'tab-profile' && currentHash.includes('?');
        const targetHash = preserveCustomerProfile ? window.location.hash : '#' + targetTabId;
        if (targetTabId && window.location.hash !== targetHash) {
            try {
                history.replaceState(null, '', targetHash);
            } catch (e) {}
        }
    }

    // Version tĩnh cho cache-busting — cập nhật sau mỗi đợt deploy
    const MODULE_SCRIPT_VERSION = '20261206_guest_chat_archive';
    const moduleHtmlRequests = new Map();
    const moduleScriptRequests = new Map();
    const prefetchedModuleScripts = new Set();
    const modulePrefetchRequests = new Map();
    let staffDomainScriptsReady;
    async function loadStaffDomainScripts() {
        if (!staffDomainScriptsReady) staffDomainScriptsReady = (async () => {
            const scripts = ['modules/customers/customers.js','modules/pets/pets.js','modules/services/services.js','modules/orders/orders.js','modules/complaints/complaints.js','modules/chatbot/chatbot.js','modules/staff/staff.js'];
            await loadModuleScripts(scripts);
            if (scripts.some(src => !_moduleScriptsLoaded.has(src))) throw Error('Không tải đủ chức năng làm việc. Vui lòng tải lại trang.');
        })().catch(error => { staffDomainScriptsReady = null; throw error; });
        return staffDomainScriptsReady;
    }

    function resolveModulePath(path) {
        if (!path) return path;
        if (path.startsWith('/') || path.startsWith('http')) return path;
        return '/pages/admin/' + path;
    }

    async function loadModuleScripts(scriptPaths) {
        // Chỉ load script chưa từng được load — KHÔNG xóa/tạo lại script đã có
        const missing = scriptPaths.filter(src => !_moduleScriptsLoaded.has(src));
        if (!missing.length) return;

        // Các module dùng chung namespace nên phải nạp đúng thứ tự khai báo.
        // Promise.all đã khiến các script động khởi tạo song song và có thể
        // khiến cả phân hệ dừng tại skeleton sau một lần tải lại.
        for (const src of missing) {
            if (_moduleScriptsLoaded.has(src)) continue;
            if (!moduleScriptRequests.has(src)) {
                const request = new Promise((resolve) => {
                    const script = document.createElement('script');
                    script.className = 'dynamic-module-script';
                    script.async = false;
                    const fullSrc = resolveModulePath(src);
                    script.src = fullSrc + (fullSrc.includes('?') ? '&' : '?') + 'v=' + MODULE_SCRIPT_VERSION;
                    script.onload = () => {
                        _moduleScriptsLoaded.add(src);
                        resolve();
                    };
                    script.onerror = () => {
                        script.remove();
                        console.error('Lỗi nạp script:', fullSrc);
                        resolve();
                    };
                    document.body.appendChild(script);
                }).finally(() => moduleScriptRequests.delete(src));
                moduleScriptRequests.set(src, request);
            }
            await moduleScriptRequests.get(src);
        }
    }

    // Prefetch HTML + Script của một module vào cache trong nền (không render, không chạy init)
    async function prefetchModule(moduleName) {
        if (!access.isAdmin()) return;
        const modCfg = MODULE_CONFIG[moduleName];
        if (!modCfg) return;
        if (modulePrefetchRequests.has(moduleName)) return modulePrefetchRequests.get(moduleName);
        const html = fetchModuleHtml(modCfg.html, 'low').catch(() => {});
        const scripts = modCfg.scripts.filter(src => !_moduleScriptsLoaded.has(src) && !moduleScriptRequests.has(src) && !prefetchedModuleScripts.has(src)).map(src => {
            const fullSrc = resolveModulePath(src);
            prefetchedModuleScripts.add(src);
            return fetch(fullSrc + (fullSrc.includes('?') ? '&' : '?') + 'v=' + MODULE_SCRIPT_VERSION, { priority: 'low' })
                .then(async response => {
                    if (!response.ok) throw Error('module_script_prefetch_failed');
                    await response.arrayBuffer();
                })
                .catch(() => prefetchedModuleScripts.delete(src));
        });
        const request = Promise.all([html, ...scripts]).finally(() => modulePrefetchRequests.delete(moduleName));
        modulePrefetchRequests.set(moduleName, request);
        return request;
    }

    // Fetch HTML module với in-memory cache — không gọi lại server khi quay về
    async function fetchModuleHtml(url, priority = 'auto') {
        const fullUrl = resolveModulePath(url);
        if (_moduleHtmlCache.has(fullUrl)) {
            return _moduleHtmlCache.get(fullUrl);
        }
        if (!moduleHtmlRequests.has(fullUrl)) {
            const request = (async () => {
                const res = await fetch(fullUrl + (fullUrl.includes('?') ? '&' : '?') + 'v=' + MODULE_SCRIPT_VERSION, { priority });
                if (!res.ok) return null;
                const html = await res.text();
                _moduleHtmlCache.set(fullUrl, html);
                return html;
            })().finally(() => moduleHtmlRequests.delete(fullUrl));
            moduleHtmlRequests.set(fullUrl, request);
        }
        return moduleHtmlRequests.get(fullUrl);
    }

    // Bảng cấu hình tất cả modules — dùng chung cho loadModule & prefetchModule
    const MODULE_CONFIG = {
        'Dashboard':  {
            html: 'modules/dashboard/dashboard.html',
            scripts: [
                'modules/dashboard/dashboard.js',
                'modules/dashboard/subtabs/operations-metrics.js',
                'modules/dashboard/subtabs/business-metrics.js',
                'modules/dashboard/subtabs/tab-dashboard-operations.js',
                'modules/dashboard/subtabs/tab-dashboard-business.js'
            ],
            postLoad: async () => {
                if (window.PawpalDashboard?.init) await window.PawpalDashboard.init();
            }
        },
        'Khách hàng': {
            html: 'modules/customers/customers.html',
            scripts: ['modules/customers/customers.js', 'modules/customers/subtabs/tab-customer-list.js', 'modules/customers/subtabs/tab-customer-profile.js', 'modules/customers/subtabs/tab-customer-pawpoint.js'],
            startData: root => {
                if (root.querySelector('#subtab-tab-list.active')) return window.PawpalCustomers?.loadCustomersModuleData?.();
            },
            postLoad: async (isCurrent) => {
                if (window.PawpalCustomers?.loadCustomersModuleData) {
                    await window.PawpalCustomers.loadCustomersModuleData();
                }
                if (!isCurrent()) return;
                const customers = window.PawpalCustomers;
                if (document.getElementById('subtab-tab-pawpoint')?.classList.contains('active')) {
                    customers?.subtabs?.pawpoint?.renderPawpointHistory?.();
                }
                if (document.getElementById('subtab-tab-profile')?.classList.contains('active')) {
                    const profileId = sessionStorage.getItem('pawpal_admin_customer_id') || Object.keys(customers?.state?.customerDatabase || {})[0];
                    customers?.subtabs?.profile?.renderDrawerCustomerProfile?.(profileId);
                }
                if (document.getElementById('subtab-tab-list')?.classList.contains('active') && customers?.subtabs?.list?.renderCustomersTable) {
                    window.PawpalCustomers.subtabs.list.renderCustomersTable();
                    window.PawpalCustomers.subtabs.list.updateCustomerKPIs();
                    if (window.PawpalCustomers.subtabs.list.renderComplaintBar) {
                        window.PawpalCustomers.subtabs.list.renderComplaintBar();
                    }
                }
            }
        },
        'Thú cưng':   {
            html: 'modules/pets/pets.html',
            scripts: ['modules/pets/pets.js', 'modules/pets/subtabs/tab-pet-list.js', 'modules/pets/subtabs/tab-pet-profile.js', 'modules/pets/subtabs/tab-pet-carelog.js', 'modules/pets/subtabs/tab-pet-reminders.js'],
            startData: root => {
                if (root.querySelector('#subtab-tab-pet-list.active')) return window.PawpalPets?.loadPetsModuleData?.();
            },
            postLoad: async (isCurrent) => {
                await window.PawpalPets?.init?.(isCurrent);
            }
        },
        'Dịch vụ':    {
            html: 'modules/services/services.html',
            scripts: ['modules/services/services.js', 'modules/services/subtabs/tab-service-bookings.js', 'modules/services/subtabs/tab-service-detail.js', 'modules/services/subtabs/tab-service-catalog.js', 'modules/services/subtabs/tab-service-reviews.js', 'modules/services/subtabs/tab-service-cashier.js', 'modules/services/subtabs/tab-service-support.js'],
            startData: root => {
                if (root.querySelector('#subtab-tab-service-bookings.active')) {
                    return window.PawpalServices?.loadServicesData?.({ render: false, loadStaff: false });
                }
            },
            postLoad: async () => {
                await window.PawpalServices?.init?.();
            }
        },
        'Bán hàng':   {
            html: 'modules/orders/orders.html',
            scripts: ['modules/orders/orders.js', 'modules/orders/subtabs/tab-order-list.js', 'modules/orders/subtabs/tab-order-detail.js', 'modules/orders/subtabs/tab-sales-replacements.js', 'modules/orders/subtabs/tab-order-products.js', 'modules/orders/subtabs/tab-order-promos.js'],
            startData: root => {
                if (root.querySelector('#subtab-tab-order-list.active') && !sessionStorage.getItem('pawpal_admin_order_filter_status')) {
                    return window.PawpalOrders?.fetchOrdersData?.({ render: false });
                }
            },
            postLoad: async () => {
                const orders = window.PawpalOrders;
                if (document.getElementById('subtab-tab-order-list')?.classList.contains('active')) await orders?.renderOrdersTable?.();
                else if (document.getElementById('subtab-tab-order-products')?.classList.contains('active')) await orders?.fetchProductsData?.();
                else if (document.getElementById('subtab-tab-order-promos')?.classList.contains('active')) await orders?.fetchVouchersData?.();
            }
        },
        'Nhân sự':    {
            html: 'modules/staff/staff.html',
            scripts: ['modules/staff/staff.js', 'modules/staff/subtabs/tab-staff-list.js', 'modules/staff/subtabs/tab-staff-profile.js', 'modules/staff/subtabs/tab-staff-schedule.js', 'modules/staff/subtabs/tab-staff-assessment.js'],
            postLoad: async (isCurrent) => { if (window.PawpalStaff?.init) await window.PawpalStaff.init(isCurrent); }
        },
        'Khiếu nại':  {
            html: 'modules/complaints/complaints.html',
            scripts: ['modules/complaints/complaints.js', 'modules/complaints/subtabs/tab-complaint-services.js', 'modules/complaints/subtabs/tab-complaint-orders.js', 'modules/complaints/subtabs/tab-complaint-detail.js'],
            postLoad: async (isCurrent) => {
                if (window.PawpalComplaints?.init) {
                    await window.PawpalComplaints.init(isCurrent);
                } else if (window.PawpalComplaints?.loadComplaintsModuleData) {
                    await window.PawpalComplaints.loadComplaintsModuleData();
                }
                if (!isCurrent()) return;
                window.PawpalComplaints?.subtabs?.services?.renderServiceComplaintsTable?.();
                window.PawpalComplaints?.subtabs?.orders?.renderOrderComplaintsTable?.();
                window.PawpalComplaints?.updateComplaintsKpis?.();
                const selId = sessionStorage.getItem('pawpal_admin_complaint_selected_id');
                if (selId) {
                    window.PawpalComplaints?.subtabs?.detail?.renderTicketDetail?.(selId);
                }
            }
        },
        'Chatbot':    {
            html: 'modules/chatbot/chatbot.html',
            scripts: ['modules/chatbot/chatbot.js', 'modules/chatbot/subtabs/tab-chatbot-live.js', 'modules/chatbot/subtabs/tab-chatbot-copilot.js', 'modules/chatbot/subtabs/tab-chatbot-rules.js'],
            postLoad: async () => { if (window.PawpalChatbot?.init) await window.PawpalChatbot.init(); }
        },
        'Cấu hình':   {
            html: 'modules/settings/settings.html',
            scripts: ['modules/settings/settings.js', 'modules/settings/subtabs/tab-settings-banners.js', 'modules/settings/subtabs/tab-settings-content.js', 'modules/settings/subtabs/tab-settings-system.js', 'modules/settings/subtabs/tab-settings-audit.js'],
            postLoad: async () => {
                if (window.PawpalSettings?.init) {
                    await window.PawpalSettings.init();
                } else if (window.PawpalSettings?.loadSettingsModuleData) {
                    await window.PawpalSettings.loadSettingsModuleData();
                }
            }
        },
    };

    async function loadModuleStartupScripts(config, root, isCurrent) {
        if (config.startData) {
            await loadModuleScripts(config.scripts.slice(0, 1));
            if (isCurrent()) {
                Promise.resolve().then(() => {
                    if (isCurrent()) return config.startData(root);
                }).catch(error => console.warn('[Admin] Lỗi tải dữ liệu ban đầu:', error));
            }
        }
        await loadModuleScripts(config.scripts);
    }

    let _activeModuleLoadId = 0;
    const backgroundPrefetchOrder = [
        'Bán hàng', 'Dịch vụ', 'Khách hàng', 'Thú cưng', 'Dashboard',
        'Khiếu nại', 'Nhân sự', 'Chatbot', 'Cấu hình'
    ];
    const backgroundPrefetchAttempted = new Set();
    const backgroundPrefetchLimit = 2;
    let backgroundPrefetchTimer, backgroundPrefetchRunning = false, canPrefetchWhileIdle = false;

    function canSpeculativelyPrefetch() {
        const connection = navigator.connection;
        return !document.hidden && access.isAdmin() && !connection?.saveData &&
            !['slow-2g', '2g'].includes(connection?.effectiveType);
    }

    function scheduleBackgroundPrefetch() {
        if (!canPrefetchWhileIdle || backgroundPrefetchRunning ||
            backgroundPrefetchAttempted.size >= backgroundPrefetchLimit || !canSpeculativelyPrefetch()) return;
        clearTimeout(backgroundPrefetchTimer);
        const sequence = requestedModuleSequence;
        backgroundPrefetchTimer = setTimeout(() => {
            const run = async () => {
                if (sequence !== requestedModuleSequence || !canPrefetchWhileIdle || backgroundPrefetchRunning ||
                    !canSpeculativelyPrefetch()) return;
                const next = backgroundPrefetchOrder.find(name => name !== _currentModule && !_moduleDomCache.has(name) &&
                    !backgroundPrefetchAttempted.has(name));
                if (!next) return;
                backgroundPrefetchAttempted.add(next);
                backgroundPrefetchRunning = true;
                try { await prefetchModule(next); }
                finally {
                    backgroundPrefetchRunning = false;
                    scheduleBackgroundPrefetch();
                }
            };
            if (window.requestIdleCallback) window.requestIdleCallback(run);
            else run();
        }, 1500);
    }
    window.addEventListener('admin:module-show', () => {
        canPrefetchWhileIdle = true;
        scheduleBackgroundPrefetch();
    });
    document.addEventListener('visibilitychange', scheduleBackgroundPrefetch);
    const quickNavigationTargets = [
        ['.btn-link-service, .btn-quick-book-spa', 'Dịch vụ'],
        ['.btn-link-order', 'Bán hàng'],
        ['.btn-link-complaint', 'Khiếu nại']
    ];
    function prefetchNavigationIntent(event) {
        const target = event.target;
        if (!canSpeculativelyPrefetch() || !(target instanceof Element)) return;
        const sidebar = target.closest('.sidebar-menu-btn[data-title]');
        const moduleName = sidebar?.dataset.title ||
            quickNavigationTargets.find(([selector]) => target.closest(selector))?.[1];
        if (moduleName && moduleName !== _currentModule && !_moduleDomCache.has(moduleName)) prefetchModule(moduleName);
    }
    document.addEventListener('pointerover', prefetchNavigationIntent, { passive: true });
    document.addEventListener('focusin', prefetchNavigationIntent);

    const navigationMetrics = [];
    let stopNavigationMeasurement;
    function measureModuleNavigation(moduleName) {
        stopNavigationMeasurement?.();
        if (!contentArea || !window.performance || typeof MutationObserver !== 'function') return;
        const started = performance.now();
        const warm = _moduleDomCache.has(moduleName);
        const cacheStart = window.PawpalDataStore?.getStats().cache;
        const tableSelectors = {
            'Bán hàng': '#subtab-tab-order-list.active #ordersTableBody',
            'Dịch vụ': '#subtab-tab-service-bookings.active #servicesBookingTableBody',
            'Thú cưng': '#subtab-tab-pet-list.active #petTableTbody',
            'Nhân sự': '#subtab-tab-staff-list.active #staffListTableBody'
        };
        const observer = new MutationObserver(check);
        const timeout = setTimeout(() => record('timed-out'), 15000);
        function stop() {
            observer.disconnect();
            clearTimeout(timeout);
            if (stopNavigationMeasurement === stop) stopNavigationMeasurement = null;
        }
        function check() {
            const root = _moduleDomCache.get(moduleName);
            if (_currentModule !== moduleName || root?.parentNode !== contentArea ||
                contentArea.querySelector(':scope > .admin-module-verifying')) return;
            const selector = tableSelectors[moduleName];
            const table = selector && root.querySelector(selector);
            if (table && (!table.dataset.pageKey || table.inert || table.querySelector('.skeleton-row'))) return;
            record(table ? 'table-ready' : 'view-ready');
        }
        function record(stage) {
            const ended = performance.now();
            const resources = performance.getEntriesByType('resource').filter(entry =>
                entry.startTime >= started && entry.responseEnd <= ended && /\/rest\/v1\//.test(entry.name));
            const transferBytes = resources.length && resources.every(entry => entry.transferSize > 0)
                ? resources.reduce((total, entry) => total + entry.transferSize, 0) : null;
            const cacheEnd = window.PawpalDataStore?.getStats().cache;
            const cache = cacheStart && cacheEnd ? {
                hits: cacheEnd.hits - cacheStart.hits,
                staleHits: cacheEnd.staleHits - cacheStart.staleHits,
                misses: cacheEnd.misses - cacheStart.misses,
                deduplicated: cacheEnd.deduplicated - cacheStart.deduplicated
            } : null;
            navigationMetrics.push({
                module: moduleName, warm, stage,
                durationMs: Math.round(ended - started), supabaseRequests: resources.length, transferBytes, cache
            });
            if (navigationMetrics.length > 30) navigationMetrics.shift();
            stop();
        }
        stopNavigationMeasurement = stop;
        observer.observe(contentArea, { childList: true, subtree: true, attributes: true,
            attributeFilter: ['aria-busy', 'inert', 'data-page-key', 'class'] });
    }
    const moduleDataViews = new Map();
    const moduleScrollPositions = new Map();
    let dashboardDomGcTimer;
    const moduleReuseMs = {
        'Khách hàng': 60_000, 'Thú cưng': 60_000, 'Dịch vụ': 30_000,
        'Bán hàng': 30_000, 'Nhân sự': 60_000, 'Khiếu nại': 30_000,
        Chatbot: 15_000, 'Cấu hình': 120_000
    };
    window.addEventListener('pawpal:workspace-invalidated', event => {
        const modules = event.detail?.modules;
        if (!modules) moduleDataViews.clear();
        else modules.forEach(name => moduleDataViews.delete(name));
    });
    window.addEventListener('pawpal:mutation', event => {
        const affected = {
            appointment: ['Dịch vụ', 'Thú cưng', 'Khách hàng', 'Nhân sự', 'Khiếu nại'],
            sales_order: ['Bán hàng', 'Khách hàng', 'Khiếu nại'],
            customer: ['Khách hàng', 'Thú cưng', 'Dịch vụ', 'Bán hàng', 'Khiếu nại', 'Chatbot'],
            pet: ['Thú cưng', 'Khách hàng', 'Dịch vụ', 'Khiếu nại']
        }[event.detail?.entity];
        if (!affected) moduleDataViews.clear();
        else affected.forEach(name => moduleDataViews.delete(name));
    });
    window.addEventListener('pawpal:module-data-invalidated', event => {
        moduleDataViews.delete(event.detail?.module);
    });

    function refreshModuleView(moduleName, modCfg, root, isCurrent) {
        const hash = window.location.hash;
        const previous = moduleDataViews.get(moduleName);
        const loading = root.querySelector('.subtab-content.active [data-loading-skeleton], .subtab-content.active [aria-busy="true"]');
        if (moduleName !== 'Dashboard' && !/(?:profile|detail)(?:\?|$)/.test(hash) && previous?.root === root &&
            previous.hash === hash && !loading && Date.now() - previous.updatedAt < (moduleReuseMs[moduleName] || 30_000)) {
            return;
        }
        const visit = { root, hash };
        moduleDataViews.set(moduleName, visit);
        return Promise.resolve().then(async () => {
            if (!isCurrent()) return;
            await modCfg.postLoad?.(isCurrent);
            if (isCurrent() && window.location.hash === hash && moduleDataViews.get(moduleName) === visit) {
                visit.updatedAt = Date.now();
            }
        });
    }

    // Nạp module tương ứng — dùng DOM cache để chuyển tab tức thì 0ms (Zero-Wait)
    let moduleLoadRevision = 0;
    let moduleActivation = Promise.resolve();
    let requestedModuleSequence = 0;
    window.addEventListener('pawpal:access-invalidated', () => {
        requestedModuleSequence++;
        moduleLoadRevision++;
        _activeModuleLoadId++;
        _moduleDomCache.clear();
        moduleDataViews.clear();
        moduleScrollPositions.clear();
        clearTimeout(dashboardDomGcTimer);
    });
    function loadModule(moduleName) {
        const requested = ++requestedModuleSequence;
        if (access.isAdmin()) measureModuleNavigation(moduleName);
        canPrefetchWhileIdle = false;
        clearTimeout(backgroundPrefetchTimer);
        if (!_moduleDomCache.has(moduleName)) prefetchModule(moduleName);
        // Keep a module's DOM attached until its scripts finish initializing.
        // Rapid navigation otherwise detaches forms while later scripts bind them.
        // Once the DOM and scripts are ready, the latest queued navigation can run.
        // Callers can still await data readiness for deep links.
        const activation = moduleActivation.catch(() => {}).then(() => {
            if (requested !== requestedModuleSequence) return;
            return loadModuleNow(moduleName, requested);
        });
        moduleActivation = activation;
        return activation.then(result => result?.dataReady);
    }
    async function loadModuleNow(moduleName, requested) {
        const loadRevision = ++moduleLoadRevision;
        if (!contentArea) return;
        const thisLoadId = ++_activeModuleLoadId;
        if (_currentModule !== null) {
            const previousRoot = _moduleDomCache.get(_currentModule);
            if (previousRoot?.parentNode === contentArea && _currentModule !== moduleName) {
                moduleScrollPositions.set(_currentModule, {
                    pane: previousRoot.querySelector('.subtab-content.active')?.id,
                    top: contentArea.scrollTop
                });
            }
            const verifying = document.createElement('p');
            verifying.className = 'admin-module-verifying';
            verifying.setAttribute('role', 'status');
            verifying.textContent = `Đang mở ${moduleName}`;
            contentArea.append(verifying);
            try {
                await access.verifyForNavigation();
            } catch (error) {
                access.showError(error);
                return;
            } finally {
                verifying.remove();
            }
            if (requested !== requestedModuleSequence || loadRevision !== moduleLoadRevision || thisLoadId !== _activeModuleLoadId) return;
        }
        access.applyNavigation();
        if (!access.canModule(moduleName)) {
            moduleName = 'Dashboard';
            history.replaceState(null, '', '#tab-dashboard');
        }
        if (moduleName === 'Dashboard') clearTimeout(dashboardDomGcTimer);
        if (access.isStaff()) {
            try { await loadStaffDomainScripts(); }
            catch (error) { contentArea.replaceChildren(); const message=document.createElement('p');message.className='workspace-error';message.setAttribute('role','alert');message.textContent=error.message;contentArea.append(message);return; }
            if (!access.isStaff()) return;
            _currentModule = moduleName;
            sessionStorage.setItem('pawpal_admin_active_module', moduleName);
            sidebarBtns.forEach(button => button.classList.toggle('active', button.dataset.title === moduleName));
            const breadcrumb = document.getElementById('headerDeepBreadcrumb'); if (breadcrumb) breadcrumb.replaceChildren();
            return { dataReady: window.PawpalAdminViews.mount(moduleName, contentArea) };
        }

        // Cập nhật module active
        sessionStorage.setItem('pawpal_admin_active_module', moduleName);
        window.dispatchEvent(new CustomEvent('admin:module-changing',{detail:{module:moduleName}}));
        sidebarBtns.forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-title') === moduleName);
        });

        // Render tức thì Header Bar để triệt tiêu 100% hiện tượng chớp/load header
        renderHeaderSubtabsInstant(moduleName);

        // Xóa sạch deep breadcrumb cũ để tránh rác từ các phân hệ khác (ví dụ: Khách #0254d từ Chatbot)
        if (deepBreadcrumbEl) deepBreadcrumbEl.innerHTML = '';

        // Nếu module hiện tại đã gắn đúng vào contentArea thì chỉ cần đồng bộ subtab
        if (_currentModule === moduleName && _moduleDomCache.has(moduleName)) {
            const activeEl = _moduleDomCache.get(moduleName);
            if (activeEl && activeEl.parentNode === contentArea) {
                syncActiveSubtabPane(activeEl, moduleName);
                return;
            }
        }

        // ── 1. Tháo (detach) module hiện tại khỏi contentArea (giữ nguyên DOM và state trong cache) ──
        if (_currentModule && _currentModule !== moduleName && _moduleDomCache.has(_currentModule)) {
            const currentEl = _moduleDomCache.get(_currentModule);
            if (currentEl && currentEl.parentNode === contentArea) {
                contentArea.removeChild(currentEl);
                if (_currentModule === 'Dashboard') {
                    dashboardDomGcTimer = setTimeout(() => {
                        if (_currentModule !== 'Dashboard' && _moduleDomCache.get('Dashboard') === currentEl) {
                            _moduleDomCache.delete('Dashboard');
                            moduleDataViews.delete('Dashboard');
                        }
                    }, 300_000);
                }
            }
        }

        // ── 2. Nếu module đã có DOM cache → gắn lại vào contentArea ngay lập tức (0ms) ───────────
        if (_moduleDomCache.has(moduleName)) {
            const cachedEl = _moduleDomCache.get(moduleName);
            if (cachedEl.parentNode !== contentArea) {
                contentArea.innerHTML = '';
                cachedEl.style.display = '';
                contentArea.appendChild(cachedEl);
            }
            _currentModule = moduleName;
            
            // Đồng bộ subtab active theo hash ngay lập tức
            syncActiveSubtabPane(cachedEl, moduleName);
            const savedScroll = moduleScrollPositions.get(moduleName);
            contentArea.scrollTop = savedScroll?.pane === cachedEl.querySelector('.subtab-content.active')?.id
                ? savedScroll?.top ?? 0 : 0;
            if (window.lucide) lucide.createIcons();
            
            if (moduleName === 'Cấu hình' && !window.PawpalSettings) {
                const articleBody = cachedEl.querySelector('#articlesTableBody');
                if (articleBody && articleBody.querySelector('.skeleton-text')) {
                    articleBody.removeAttribute('data-loading-skeleton');
                    articleBody.innerHTML = '<tr><td colspan="8" style="padding:28px;text-align:center;color:var(--text-muted);">Không thể khởi tạo cấu hình. Vui lòng tải lại trang.</td></tr>';
                }
            }

            // Dispatch event để module JS biết tab đã active trở lại ngay lập tức
            window.dispatchEvent(new CustomEvent('admin:module-show', { detail: { module: moduleName, revisited: true } }));

            // Tối ưu Giai đoạn 1 (PERF-01): Chạy postLoad trong nền (non-blocking) - KHÔNG AWAIT để chuyển tab tức thì 0ms!
            const modCfg = MODULE_CONFIG[moduleName];
            if (modCfg && modCfg.postLoad) {
                Promise.resolve().then(async () => {
                    if (thisLoadId !== _activeModuleLoadId) return;
                    try {
                        await loadModuleScripts(modCfg.scripts);
                        if (thisLoadId !== _activeModuleLoadId) return;
                        await refreshModuleView(moduleName, modCfg, cachedEl,
                            () => thisLoadId === _activeModuleLoadId && cachedEl.parentNode === contentArea);
                        if (thisLoadId === _activeModuleLoadId && moduleName !== 'Dashboard') {
                            syncActiveSubtabPane(cachedEl, moduleName);
                        }
                    } catch (e) {
                        console.warn(`[Admin] postLoad nền ${moduleName}:`, e);
                    }
                });
            }

            return;
        }

        // ── 3. Lần đầu load: Hiện khung Skeleton Shell cấu trúc hoàn chỉnh thay cho spinner chữ thô ──
        contentArea.innerHTML = '';
        contentArea.scrollTop = 0;
        const moduleWrapper = document.createElement('div');
        moduleWrapper.className = 'admin-module-wrapper';
        moduleWrapper.style.width = '100%';
        moduleWrapper.style.height = '100%';
        moduleWrapper.innerHTML = `
            <div class="admin-module-skeleton-shell" aria-busy="true" aria-label="Đang nạp dữ liệu">
                <div class="shell-kpi-grid">
                    <div class="shell-kpi-card"><span class="skeleton-text" style="width: 90px; height: 12px;"></span><span class="skeleton-kpi"></span></div>
                    <div class="shell-kpi-card"><span class="skeleton-text" style="width: 100px; height: 12px;"></span><span class="skeleton-kpi"></span></div>
                    <div class="shell-kpi-card"><span class="skeleton-text" style="width: 85px; height: 12px;"></span><span class="skeleton-kpi"></span></div>
                    <div class="shell-kpi-card"><span class="skeleton-text" style="width: 110px; height: 12px;"></span><span class="skeleton-kpi"></span></div>
                    <div class="shell-kpi-card"><span class="skeleton-text" style="width: 95px; height: 12px;"></span><span class="skeleton-kpi"></span></div>
                </div>
                <div class="shell-master-card">
                    <div class="shell-toolbar">
                        <span class="skeleton-text" style="width: 280px; height: 36px; border-radius: var(--admin-radius);"></span>
                        <div style="display: flex; gap: 8px;">
                            <span class="skeleton-pill"></span>
                            <span class="skeleton-pill"></span>
                        </div>
                    </div>
                    <table class="admin-table" style="width: 100%;">
                        <tbody>
                            <tr class="skeleton-row"><td><span class="skeleton-text" style="width: 70px;"></span></td><td><span class="skeleton-text" style="width: 130px;"></span></td><td><span class="skeleton-text" style="width: 90px;"></span></td><td><span class="skeleton-badge"></span></td></tr>
                            <tr class="skeleton-row"><td><span class="skeleton-text" style="width: 80px;"></span></td><td><span class="skeleton-text" style="width: 150px;"></span></td><td><span class="skeleton-text" style="width: 100px;"></span></td><td><span class="skeleton-badge"></span></td></tr>
                            <tr class="skeleton-row"><td><span class="skeleton-text" style="width: 65px;"></span></td><td><span class="skeleton-text" style="width: 120px;"></span></td><td><span class="skeleton-text" style="width: 85px;"></span></td><td><span class="skeleton-badge"></span></td></tr>
                            <tr class="skeleton-row"><td><span class="skeleton-text" style="width: 90px;"></span></td><td><span class="skeleton-text" style="width: 140px;"></span></td><td><span class="skeleton-text" style="width: 110px;"></span></td><td><span class="skeleton-badge"></span></td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        contentArea.appendChild(moduleWrapper);

        const modCfg = MODULE_CONFIG[moduleName];
        if (modCfg) {
            try {
                const html = await fetchModuleHtml(modCfg.html);
                if (requested !== requestedModuleSequence) return;
                if (loadRevision !== moduleLoadRevision) return;
                if (thisLoadId !== _activeModuleLoadId) return; // Bị hủy bởi thao tác chuyển phân hệ mới hơn
                if (html) {
                    moduleWrapper.innerHTML = html;
                    syncActiveSubtabPane(moduleWrapper, moduleName);
                    if (window.lucide) lucide.createIcons();
                    // Lưu DOM module này vào cache ngay lập tức để chuyển tab tức thì 0ms
                    _moduleDomCache.set(moduleName, moduleWrapper);
                    _currentModule = moduleName;
                    await loadModuleStartupScripts(modCfg, moduleWrapper, () =>
                        requested === requestedModuleSequence && thisLoadId === _activeModuleLoadId &&
                        moduleWrapper.parentNode === contentArea);
                    // Một script có thể đã được đánh dấu loaded dù gặp lỗi runtime trước khi
                    // đăng ký namespace. Với Cấu hình, thử nạp lại core một lần để tránh
                    // giữ bảng ở skeleton vô hạn khi chuyển tab bằng hash.
                    if (moduleName === 'Cấu hình' && !window.PawpalSettings) {
                        const settingsCore = 'modules/settings/settings.js';
                        _moduleScriptsLoaded.delete(settingsCore);
                        document.querySelectorAll('script.dynamic-module-script').forEach(script => {
                            if (script.src.includes('/modules/settings/settings.js')) script.remove();
                        });
                        await loadModuleScripts([settingsCore]);
                        if (!window.PawpalSettings) {
                            const articleBody = moduleWrapper.querySelector('#articlesTableBody');
                            if (articleBody) {
                                articleBody.removeAttribute('data-loading-skeleton');
                                articleBody.innerHTML = '<tr><td colspan="8" style="padding:28px;text-align:center;color:var(--text-muted);">Không thể khởi tạo cấu hình. Vui lòng tải lại trang.</td></tr>';
                            }
                        }
                    }
                    if (loadRevision !== moduleLoadRevision) return;
                    if (requested !== requestedModuleSequence || thisLoadId !== _activeModuleLoadId) return;
                    const isCurrent = () => loadRevision === moduleLoadRevision &&
                        thisLoadId === _activeModuleLoadId && moduleWrapper.parentNode === contentArea;
                    const dataReady = Promise.resolve().then(async () => {
                        if (!isCurrent()) return;
                        try { await refreshModuleView(moduleName, modCfg, moduleWrapper, isCurrent); }
                        catch (err) { console.warn(`[Admin] postLoad ${moduleName}:`, err); }
                        if (!isCurrent()) return;
                        syncActiveSubtabPane(moduleWrapper, moduleName);
                        const savedScroll = moduleScrollPositions.get(moduleName);
                        if (moduleName === 'Dashboard' && contentArea.scrollTop === 0 &&
                            savedScroll?.pane === moduleWrapper.querySelector('.subtab-content.active')?.id) {
                            contentArea.scrollTop = savedScroll?.top ?? 0;
                        }
                        window.dispatchEvent(new CustomEvent('admin:module-show', { detail: { module: moduleName } }));
                    });
                    return { dataReady };
                }
            } catch (err) {
                console.error(`Không thể load module ${moduleName}:`, err);
            }
        }
        if (loadRevision !== moduleLoadRevision || thisLoadId !== _activeModuleLoadId) return;
        if (moduleTitleEl) {
            moduleTitleEl.textContent = moduleName;
            moduleTitleEl.style.display = 'inline-block';
        }
        if (subtabsContainer) subtabsContainer.innerHTML = '';
        if (deepBreadcrumbEl) deepBreadcrumbEl.innerHTML = '';
        moduleWrapper.innerHTML = `
            <div class="admin-card" style="padding: 32px; text-align: center; color: var(--text-muted);">
                <div style="font-size: 16px; font-weight: 600; color: var(--text-main); margin-bottom: 8px;">Phân hệ ${moduleName}</div>
                <div>Đang sẵn sàng triển khai theo thứ tự duyệt của bạn.</div>
            </div>
        `;
        _moduleDomCache.set(moduleName, moduleWrapper);
        _currentModule = moduleName;
        if (window.lucide) lucide.createIcons();
    }

    function normalizeSubtabId(rawTabId) {
        if (!rawTabId) return rawTabId;
        const clean = String(rawTabId).split('?')[0].replace('#', '');
        const aliases = {
            'tab-customer-profile': 'tab-profile',
            'tab-customer': 'tab-list',
            'tab-customers': 'tab-list',
            'tab-customer-list': 'tab-list',
            'tab-customer-pawpoint': 'tab-pawpoint',
            'tab-pawpoints': 'tab-pawpoint',
            'tab-complaints': 'tab-complaint-services',
            'tab-calendar': 'tab-service-bookings',
            'tab-inventory': 'tab-order-products',
            'tab-orders': 'tab-order-list',
            'tab-pets': 'tab-pet-list',
            'tab-services': 'tab-service-bookings'
        };
        return aliases[clean] || clean;
    }

    function resolveModuleFromHash(hash) {
        if (!hash) return null;
        if (access.isStaff() && String(hash).split('?')[0] === '#tab-support-queue') return 'Chatbot';
        const base = String(hash).split('?')[0];
        if (base.startsWith('#tab-service') || base.startsWith('#tab-booking') || base.startsWith('#tab-calendar') || base === '#services') return 'Dịch vụ';
        if (base.startsWith('#tab-order') || base.startsWith('#tab-inventory')) return 'Bán hàng';
        if (base.startsWith('#tab-staff')) return 'Nhân sự';
        if (base.startsWith('#tab-complaint')) return 'Khiếu nại';
        if (base.startsWith('#tab-chatbot') || base.startsWith('#tab-ai-') || base.startsWith('#tab-live-support')) return 'Chatbot';
        if (base.startsWith('#tab-setting') || base.startsWith('#tab-banner') || base.startsWith('#tab-blog') || base.startsWith('#tab-system') || base.startsWith('#tab-content') || base.startsWith('#tab-audit') || base === '#settings') return 'Cấu hình';
        if (base.startsWith('#tab-pet')) return 'Thú cưng';
        if (base.startsWith('#tab-list') || base.startsWith('#tab-profile') || base.startsWith('#tab-pawpoint') || base.startsWith('#tab-customer')) return 'Khách hàng';
        if (base.startsWith('#tab-dashboard')) return 'Dashboard';
        return null;
    }

    function handleEntityDeepLink(targetMod, cleanHash, params) {
        if (!access.isAdmin()) return;
        if (!targetMod || !params) return;
        try {
            if (targetMod === 'Khách hàng' && cleanHash === 'tab-profile') {
                const custId = params.get('id') || params.get('customerId') || params.get('customer_id');
                const custName = params.get('name') || params.get('customerName') || params.get('customer_name');
                const [base, query] = window.location.hash.slice(1).split('?');
                if (normalizeSubtabId(base) !== 'tab-profile' || new URLSearchParams(query).toString() !== params.toString()) return;
                if (custId) {
                    if (sessionStorage.getItem('pawpal_admin_customer_id') !== custId) sessionStorage.removeItem('pawpal_admin_customer_name');
                    sessionStorage.setItem('pawpal_admin_customer_id', custId);
                }
                const panel = params.get('panel');
                sessionStorage.setItem('pawpal_admin_customer_drawertab', ['dtab-personal','dtab-pets','dtab-orders','dtab-bookings','dtab-complaints'].includes(panel) ? panel : 'dtab-personal');
                if (custName) sessionStorage.setItem('pawpal_admin_customer_name', custName);
                const customers = window.PawpalCustomers;
                if (customers && sessionStorage.getItem('pawpal_admin_active_module') === 'Khách hàng') {
                    const id = custId || customers.getCustomer?.(custName)?.id;
                    if (id) sessionStorage.setItem('pawpal_admin_customer_id', id);
                    customers.switchSubtab?.('tab-profile', false);
                    void customers.restoreProfile?.(id);
                }
            } else if (targetMod === 'Khiếu nại' && cleanHash === 'tab-complaint-detail') {
                const ticketId = params.get('id') || params.get('ticketId') || params.get('ticket_id');
                if (ticketId) {
                    sessionStorage.setItem('pawpal_admin_complaint_selected_id', ticketId);
                    if (window.PawpalComplaints?.openTicketDetail) {
                        window.PawpalComplaints.openTicketDetail(ticketId);
                    }
                    if (window.PawpalComplaints?.switchSubtab) {
                        window.PawpalComplaints.switchSubtab('tab-complaint-detail');
                    }
                }
            } else if (targetMod === 'Bán hàng' && cleanHash === 'tab-order-detail') {
                const orderId = params.get('id') || params.get('orderId') || params.get('order_id') || params.get('code');
                if (orderId) {
                    sessionStorage.setItem('pawpal_admin_order_selected_id', orderId);
                    sessionStorage.setItem('pawpal_admin_order_id', orderId);
                    if (window.PawpalOrders?.switchSubtab) {
                        window.PawpalOrders.switchSubtab('tab-order-detail');
                    }
                }
            } else if (targetMod === 'Thú cưng' && cleanHash === 'tab-pet-profile') {
                const petId = params.get('id') || params.get('petId') || params.get('pet_id');
                if (petId) {
                    sessionStorage.setItem('pawpal_admin_pet_id', petId);
                    if (window.openPetProfile) {
                        window.openPetProfile(petId);
                    }
                    if (window.PawpalPets?.switchSubtab) {
                        window.PawpalPets.switchSubtab('tab-pet-profile');
                    }
                }
            } else if (targetMod === 'Dịch vụ' && cleanHash === 'tab-service-detail') {
                const bookingId = params.get('id') || params.get('bookingId') || params.get('booking_id');
                if (bookingId) {
                    sessionStorage.setItem('pawpal_admin_service_selected_id', bookingId);
                    if (window.PawpalServices?.state) window.PawpalServices.state.selectedBookingId = bookingId;
                    if (window.PawpalServices?.switchSubtab) {
                        window.PawpalServices.switchSubtab('tab-service-detail');
                    }
                }
            }
        } catch (e) {
            console.warn('[Admin DeepLink] Lỗi xử lý tham số điều hướng:', e);
        }
    }

    function getTargetHashForModule(moduleName) {
        if (access.isStaff()) return window.PawpalAdminViews.defaultHash(moduleName);
        if (moduleName === 'Dashboard') {
            const saved = sessionStorage.getItem('pawpal_admin_dashboard_subtab');
            return saved ? '#' + saved : '#tab-dashboard';
        }
        if (moduleName === 'Khách hàng') {
            const saved = sessionStorage.getItem('pawpal_admin_customer_subtab') || 'tab-list';
            return window.PawpalCustomers?.getSubtabHash?.(saved) || '#' + saved;
        }
        if (moduleName === 'Thú cưng') {
            const saved = sessionStorage.getItem('pawpal_admin_pet_subtab');
            return saved ? '#' + saved : '#tab-pet-list';
        }
        if (moduleName === 'Dịch vụ') {
            const saved = sessionStorage.getItem('pawpal_admin_services_active_subtab');
            return saved ? '#' + saved : '#tab-service-bookings';
        }
        if (moduleName === 'Bán hàng') {
            const saved = sessionStorage.getItem('pawpal_admin_order_subtab');
            return saved ? '#' + saved : '#tab-order-list';
        }
        if (moduleName === 'Nhân sự') {
            const saved = sessionStorage.getItem('pawpal_admin_staff_active_subtab');
            return saved ? '#' + saved : '#tab-staff-list';
        }
        if (moduleName === 'Khiếu nại') {
            const saved = sessionStorage.getItem('pawpal_admin_complaint_active_subtab');
            return saved ? '#' + saved : '#tab-complaint-services';
        }
        if (moduleName === 'Chatbot') {
            const saved = sessionStorage.getItem('pawpal_admin_chatbot_subtab');
            return saved ? '#' + saved : '#tab-live-support';
        }
        if (moduleName === 'Cấu hình') {
            const saved = sessionStorage.getItem('pawpal_admin_settings_subtab');
            return saved ? '#' + saved : '#tab-banner-promos';
        }
        return '';
    }

    // Gắn sự kiện click và hover prefetch sidebar
    sidebarBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const title = btn.getAttribute('data-title');
            const currentMod = sessionStorage.getItem('pawpal_admin_active_module');
            
            // Tự động đóng drawer sidebar trên mobile khi chọn mục
            if (adminLayout) {
                adminLayout.classList.remove('mobile-sidebar-open');
            }

            if (currentMod === title) return;

            sidebarBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            sessionStorage.setItem('pawpal_admin_active_module', title);

            // Đồng bộ hash URL ngay lập tức khi bấm đổi phân hệ
            const targetHash = getTargetHashForModule(title);
            if (targetHash && window.location.hash !== targetHash) {
                try {
                    history.pushState(null, '', targetHash);
                } catch (e) {
                    window.location.hash = targetHash;
                }
            }

            loadModule(title);
        });
    });

    // Xác định module cần nạp ban đầu theo URL Hash, nút active hoặc sessionStorage
    const currentHash = window.location.hash || '';
    let initialModule = resolveModuleFromHash(currentHash);

    if (!initialModule) {
        const activeBtn = document.querySelector('.sidebar-menu-btn.active');
        if (activeBtn) initialModule = activeBtn.getAttribute('data-title');
    }

    if (!initialModule) {
        initialModule = sessionStorage.getItem('pawpal_admin_active_module') || 'Dashboard';
    }

    sidebarBtns.forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-title') === initialModule);
    });

    sessionStorage.setItem('pawpal_admin_active_module', initialModule);

    // Nếu URL có hash hợp lệ cho initialModule, lưu ngay vào storage của module đó
    const [initialHashBase, initialQueryString] = currentHash.split('?');
    const initialConfig = MODULE_SUBTABS_MAP[initialModule];
    const cleanInitialHash = normalizeSubtabId(initialHashBase.replace('#', ''));
    if (initialConfig && initialConfig.subtabs.some(s => s.id === cleanInitialHash)) {
        if (initialConfig.storageKey) sessionStorage.setItem(initialConfig.storageKey, cleanInitialHash);
    } else if (!window.location.hash) {
        const defaultHash = getTargetHashForModule(initialModule);
        if (defaultHash) {
            try {
                history.replaceState(null, '', defaultHash);
            } catch (e) {}
        }
    }

    if (initialQueryString) {
        handleEntityDeepLink(initialModule, cleanInitialHash, new URLSearchParams(initialQueryString));
    }

    loadModule(initialModule).then(() => {
        if (initialQueryString) {
            setTimeout(() => handleEntityDeepLink(initialModule, cleanInitialHash, new URLSearchParams(initialQueryString)), 200);
        }
    });
    
    // Lắng nghe thay đổi URL Hash liên phân hệ để chuyển module mượt mà
    window.addEventListener('hashchange', () => {
        if (access.isStaff()) {
            loadModule(resolveModuleFromHash(window.location.hash) || 'Dashboard');
            return;
        }
        const fullHash = window.location.hash || '';
        const [hashBase, queryString] = fullHash.split('?');
        const targetMod = resolveModuleFromHash(hashBase);
        const currentMod = sessionStorage.getItem('pawpal_admin_active_module');
        const rawCleanHash = (hashBase || '').replace('#', '');
        const cleanHash = normalizeSubtabId(rawCleanHash);
        const searchParams = new URLSearchParams(queryString || '');

        if (queryString) {
            handleEntityDeepLink(targetMod, cleanHash, searchParams);
        }

        if (targetMod && targetMod !== currentMod) {
            sidebarBtns.forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-title') === targetMod);
            });
            sessionStorage.setItem('pawpal_admin_active_module', targetMod);
            const cfg = MODULE_SUBTABS_MAP[targetMod];
            if (cfg && cfg.subtabs.some(s => s.id === cleanHash)) {
                if (cfg.storageKey) sessionStorage.setItem(cfg.storageKey, cleanHash);
            }
            loadModule(targetMod).then(() => {
                if (queryString) {
                    setTimeout(() => handleEntityDeepLink(targetMod, cleanHash, searchParams), 150);
                }
            });
        } else if (targetMod) {
            const cfg = MODULE_SUBTABS_MAP[targetMod];
            if (cfg && cfg.subtabs.some(s => s.id === cleanHash)) {
                if (cfg.storageKey) sessionStorage.setItem(cfg.storageKey, cleanHash);
            }
            renderHeaderSubtabsInstant(targetMod);
            // Dùng moduleWrapper từ DOM cache nếu có, không thì fallback contentArea
            const modEl = _moduleDomCache.get(targetMod) || contentArea;
            syncActiveSubtabPane(modEl, targetMod);
            window.dispatchEvent(new CustomEvent('admin:subtab-change', {
                detail: { module: targetMod, tabId: cleanHash }
            }));
            if (queryString) {
                setTimeout(() => handleEntityDeepLink(targetMod, cleanHash, searchParams), 50);
            }
        }
    });

    // Thu gọn / Mở rộng Sidebar & Lưu trạng thái vào localStorage
    const adminLayout = document.querySelector('.admin-layout');
    const btnToggleSidebar = document.getElementById('btnToggleSidebar');
    const btnMobileMenuToggle = document.getElementById('btnMobileMenuToggle');
    const adminSidebarOverlay = document.getElementById('adminSidebarOverlay');
    // Reflect existing shell state without changing navigation or access checks.
    const syncSidebarAccessibility = () => {
        if (!adminLayout) return;
        const mobile = window.innerWidth <= 768;
        const expanded = mobile ? adminLayout.classList.contains('mobile-sidebar-open') : !adminLayout.classList.contains('sidebar-collapsed');
        [btnToggleSidebar, btnMobileMenuToggle].forEach(button => {
            if (!button) return;
            button.setAttribute('aria-controls', 'adminSidebar');
            button.setAttribute('aria-expanded', String(expanded));
        });
    };
    if (adminLayout) new MutationObserver(syncSidebarAccessibility).observe(adminLayout, {attributes:true,attributeFilter:['class']});
    window.addEventListener('resize', syncSidebarAccessibility);
    syncSidebarAccessibility();


    // Nút mở Menu trên Mobile
    if (btnMobileMenuToggle && adminLayout) {
        btnMobileMenuToggle.addEventListener('click', () => {
            adminLayout.classList.toggle('mobile-sidebar-open');
        });
    }

    // Nhấp vào màn mờ backdrop để đóng Sidebar trên Mobile
    if (adminSidebarOverlay && adminLayout) {
        adminSidebarOverlay.addEventListener('click', () => {
            adminLayout.classList.remove('mobile-sidebar-open');
        });
    }

    // Đóng drawer khi nhấp vào nút chân sidebar
    document.querySelectorAll('.admin-sidebar-footer a, .admin-sidebar-footer button').forEach(el => {
        el.addEventListener('click', () => {
            if (adminLayout) adminLayout.classList.remove('mobile-sidebar-open');
        });
    });

    // Nút Đăng xuất ở chân Sidebar
    const btnSidebarLogout = document.getElementById('btnSidebarLogout');
    if (btnSidebarLogout) {
        btnSidebarLogout.addEventListener('click', async () => {
            try {
                sessionStorage.removeItem('pawpal_admin_active_module');
                sessionStorage.removeItem('pawpal_admin_user');
                sessionStorage.removeItem('pawpal_current_user');
                sessionStorage.removeItem('pawpal_user_role');
                localStorage.removeItem('pawpal_admin_user');
                localStorage.removeItem('pawpal_current_user');
                if (window.PawpalStorage && typeof window.PawpalStorage.remove === 'function') {
                    window.PawpalStorage.remove('pawpal_admin_user');
                    window.PawpalStorage.remove('pawpal_current_user');
                }
                const client = window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
                if (client && client.auth && typeof client.auth.signOut === 'function') {
                    await client.auth.signOut();
                }
            } catch (e) {}
            window.location.replace('/admin/login');
        });
    }

    // Khôi phục trạng thái sidebar đã lưu (chỉ trên màn hình desktop > 768px)
    const isSidebarCollapsed = localStorage.getItem('pawpal_admin_sidebar_collapsed') === 'true';
    if (isSidebarCollapsed && adminLayout && window.innerWidth > 768) {
        adminLayout.classList.add('sidebar-collapsed');
    }

    if (btnToggleSidebar && adminLayout) {
        btnToggleSidebar.addEventListener('click', () => {
            if (window.innerWidth <= 768) {
                adminLayout.classList.remove('mobile-sidebar-open');
                return;
            }
            adminLayout.classList.toggle('sidebar-collapsed');
            const collapsed = adminLayout.classList.contains('sidebar-collapsed');
            localStorage.setItem('pawpal_admin_sidebar_collapsed', collapsed ? 'true' : 'false');
            if (window.lucide) {
                lucide.createIcons();
            }
        });
    }

    // ====================================================================
    // CƠ CHẾ TỰ ĐỘNG GẮN VÀ ĐIỀU KHIỂN NÚT X XÓA TÌM KIẾM TOÀN HỆ THỐNG
    // Tự động kích hoạt trên mọi ô tìm kiếm (.search-box-wrapper)
    // ====================================================================
    document.addEventListener('input', (e) => {
        const input = e.target;
        if (!input || !input.matches('.search-box-wrapper input')) return;
        const wrapper = input.closest('.search-box-wrapper');
        if (!wrapper) return;
        
        let btn = wrapper.querySelector('.btn-clear-search, .btn-search-clear-x');
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-clear-search';
            btn.title = 'Xóa nội dung tìm kiếm';
            btn.setAttribute('aria-label', 'Xóa tìm kiếm');
            btn.textContent = '✕';
            wrapper.appendChild(btn);
        }
        btn.style.display = input.value.trim().length > 0 ? 'inline-flex' : 'none';
    });

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-clear-search, .btn-search-clear-x');
        if (!btn) return;
        const wrapper = btn.closest('.search-box-wrapper');
        if (!wrapper) return;
        const input = wrapper.querySelector('input');
        if (!input) return;
        
        e.preventDefault();
        input.value = '';
        btn.style.display = 'none';
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Chuẩn hóa Empty state cho mọi phân hệ có tìm kiếm/bộ lọc.
    const ensureEmptyStateReset = (root = document) => {
        root.querySelectorAll('td, .empty-state, [class*="empty-state"]').forEach(node => {
            if (node.querySelector('td, .empty-state, [class*="empty-state"]')) return;
            if (node.querySelector('button, a, .global-reset-filters')) return;
            const text = (node.textContent || '').toLowerCase();
            if (text.includes('xóa bộ lọc')) return;
            if (!text.includes('không tìm thấy') && !text.includes('không có dữ liệu')) return;
            const scope = node.closest('section, .admin-card, .module-content') || document;
            if (scope.querySelector('#btnServiceClearFilters')) return;
            if (scope.querySelector('.global-reset-filters')) return;
            const hasControls = scope.querySelector('input[type="search"], input[type="text"], select');
            if (!hasControls) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'global-reset-filters';
            button.textContent = 'Xóa bộ lọc';
            button.style.cssText = 'background:none;border:none;color:#236B48;font-weight:600;text-decoration:underline;cursor:pointer;padding:0 4px;font-size:13.5px;';
            button.addEventListener('click', () => {
                scope.querySelectorAll('input[type="search"], input[type="text"]').forEach(input => {
                    input.value = '';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                });
                scope.querySelectorAll('select').forEach(select => {
                    const all = Array.from(select.options).find(option => /tất cả|all/i.test(option.textContent) || option.value === 'ALL');
                    if (all) select.value = all.value;
                    select.dispatchEvent(new Event('change', { bubbles: true }));
                });
            });
            node.append(' ', button);
        });
    };
    const ensureToolbarReset = (root = document) => {
        root.querySelectorAll('.search-box-wrapper').forEach(searchBox => {
            if(searchBox.closest('#subtab-tab-complaint-orders, #subtab-tab-complaint-services'))return;
            const scope = searchBox.closest('section, .admin-card, .module-content') || searchBox.parentElement;
            if (!scope || scope.querySelector('.global-toolbar-reset, #btnServiceClearFilters')) return;
            const controls = scope.querySelectorAll('input[type="search"], input[type="text"], select');
            if (controls.length < 2) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'admin-btn-clear-filters global-toolbar-reset';
            button.textContent = 'Xóa bộ lọc';
            button.style.display = 'none';
            button.addEventListener('click', () => {
                controls.forEach(control => {
                    if (control.tagName === 'SELECT') {
                        const all = Array.from(control.options).find(option => /tất cả|all/i.test(option.textContent) || option.value === 'ALL');
                        if (all) control.value = all.value;
                    } else control.value = '';
                    control.dispatchEvent(new Event('input', { bubbles: true }));
                    control.dispatchEvent(new Event('change', { bubbles: true }));
                });
            });
            const host = searchBox.closest('.filter-row-bottom, .filter-row, .filter-controls, .toolbar-filters')
                || scope.querySelector('.filter-row-bottom, .filter-row, .filter-controls, .toolbar-filters')
                || searchBox.parentElement || scope;
            host.appendChild(button);
            const update = () => {
                const active = Array.from(controls).some(control => control.tagName === 'SELECT'
                    ? control.value && !/^ALL$/i.test(control.value)
                    : control.value.trim());
                button.style.display = active ? 'inline-flex' : 'none';
            };
            controls.forEach(control => control.addEventListener('input', update));
            controls.forEach(control => control.addEventListener('change', update));
            update();
        });
    };
    const tableHeaders = tbody => {
        const rows = Array.from(tbody.closest('table')?.tHead?.rows || []);
        const grid = [];
        for (const [rowIndex, row] of rows.entries()) {
            const slots = grid[rowIndex] ||= [];
            let column = 0;
            for (const header of row.cells) {
                while (slots[column]) column++;
                const span = Math.min(header.rowSpan || rows.length, rows.length - rowIndex);
                for (let offset = 0; offset < span; offset++) {
                    const covered = grid[rowIndex + offset] ||= [];
                    for (let slot = column; slot < column + header.colSpan; slot++) covered[slot] = header;
                }
                column += header.colSpan;
            }
        }
        return grid.at(-1) || [];
    };

    const renderTableSkeleton = (tbody, { columns = null, rows = 4 } = {}) => {
        if (!tbody) return;
        const headers = tableHeaders(tbody);
        const count = headers.length || columns || 1;
        tbody.dataset.loadingSkeleton = 'true';
        tbody.setAttribute('aria-busy', 'true');
        tbody.setAttribute('aria-label', 'Đang tải dữ liệu');
        const cells = Array.from({ length: count }, (_, index) => {
            const header = headers[index];
            const label = header?.textContent.trim();
            const photo = header?.matches('.customer-col-photo, .pet-col-photo') || label === 'Ảnh';
            const centered = photo || label === 'Thao tác' || header?.classList.contains('cell-center');
            const classes = [
                header?.matches('.customer-col-photo, .customer-col-code') ? header.className : '',
                centered ? 'admin-skeleton-cell-center' : ''
            ].join(' ').trim();
            const shape = photo ? 'skeleton-avatar' : label === 'Trạng thái' ? 'skeleton-badge' : 'skeleton-text';
            const width = centered ? 18 : 56 + (index * 23) % 72;
            return `<td class="${classes}"><span class="${shape}" style="--skeleton-width: ${width}px;"></span></td>`;
        }).join('');
        tbody.innerHTML = `<tr class="skeleton-row admin-auto-skeleton" aria-hidden="true">${cells}</tr>`.repeat(rows);
    };

    const renderBlockSkeleton = (container, label) => {
        if (!container) return;
        const placeholder = document.createElement('div');
        placeholder.className = 'admin-data-skeleton';
        placeholder.setAttribute('role', 'status');
        placeholder.setAttribute('aria-label', label);
        for (let index = 0; index < 3; index++) {
            const line = document.createElement('span');
            line.className = 'skeleton-text';
            line.setAttribute('aria-hidden', 'true');
            placeholder.append(line);
        }
        container.replaceChildren(placeholder);
    };
    window.PawpalAdmin = window.PawpalAdmin || {};
    Object.assign(window.PawpalAdmin, { renderTableSkeleton, renderBlockSkeleton,
        getNavigationMetrics: () => navigationMetrics.map(metric => ({
            ...metric, cache: metric.cache ? { ...metric.cache } : null
        })) });

    const ensureTableSkeleton = (root = document) => {
        root.querySelectorAll('table tbody').forEach(tbody => {
            const firstRow = tbody.rows[0];
            if (firstRow?.classList.contains('skeleton-row')) {
                const headers = tableHeaders(tbody);
                if (headers.length && Array.from(tbody.rows).some(row =>
                    row.classList.contains('skeleton-row') && row.cells.length !== headers.length)) {
                    renderTableSkeleton(tbody, { rows: tbody.rows.length });
                }
                return;
            }

            const cell = firstRow?.cells[0];
            const loadingMessage = tbody.rows.length === 1 && firstRow.cells.length === 1 &&
                (cell.colSpan > 1 || cell.matches('[role="status"]')) &&
                /^(?:đang (?:tải|nạp|kiểm tra)|loading\b)/i.test(cell.textContent.trim());
            if (loadingMessage || (!firstRow && tbody.hasAttribute('data-load-skeleton'))) {
                renderTableSkeleton(tbody);
                return;
            }
            if (tbody.getAttribute('aria-label') === 'Đang tải dữ liệu') {
                delete tbody.dataset.loadingSkeleton;
                tbody.removeAttribute('aria-busy');
                tbody.removeAttribute('aria-label');
            }
        });
    };
    ensureEmptyStateReset();
    ensureToolbarReset();
    ensureTableSkeleton();
    new MutationObserver(() => { ensureEmptyStateReset(); ensureToolbarReset(); ensureTableSkeleton(); }).observe(document.body, { childList: true, subtree: true });

    // Global Modal Handler: Tự động đóng modal toàn hệ thống khi bấm nút Đóng, Hủy bỏ, click outside hoặc phím ESC
    document.addEventListener('click', (e) => {
        const explicitClose = e.target.closest('[data-close-modal]');
        if (explicitClose) {
            const modal = document.getElementById(explicitClose.dataset.closeModal);
            if (modal?.classList.contains('admin-modal-overlay')) modal.classList.remove('active');
            return;
        }
        // 1. Click vào nút đóng header (.modal-btn-close-text, .modal-btn-close, .btn-close-modal, [data-dismiss="modal"])
        const closeBtn = e.target.closest('.modal-btn-close-text, .modal-btn-close, .btn-close-modal, [data-dismiss="modal"]');
        if (closeBtn) {
            const modal = closeBtn.closest('.admin-modal-overlay');
            if (modal) {
                modal.classList.remove('active');
            }
            return;
        }

        // 2. Click vào nút Hủy / Hủy bỏ ở footer modal
        const cancelBtn = e.target.closest('.modal-footer-clean .admin-btn-secondary, .modal-footer .admin-btn-secondary, .modal-footer-clean [id^="btnCancel"], .modal-footer [id^="btnCancel"]');
        if (cancelBtn) {
            const btnText = (cancelBtn.textContent || '').trim().toLowerCase();
            if (btnText === 'hủy bỏ' || btnText === 'hủy' || btnText === 'đóng' || cancelBtn.id.toLowerCase().includes('cancel') || cancelBtn.id.toLowerCase().includes('close')) {
                const modal = cancelBtn.closest('.admin-modal-overlay');
                if (modal) {
                    modal.classList.remove('active');
                }
                return;
            }
        }

        // 3. Click ngoài viền thẻ card (click vào chính overlay)
        if (e.target.classList.contains('admin-modal-overlay')) {
            e.target.classList.remove('active');
        }
    });

    // Nhấn phím Escape để đóng modal đang mở
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || e.key === 'Esc') {
            const activeModal = document.querySelector('.admin-modal-overlay.active');
            if (activeModal) {
                activeModal.classList.remove('active');
            }
        }
    });

    // Khởi tạo Lucide
    if (window.lucide) {
        lucide.createIcons();
    }
});
