import { normalizeAddress, validateAddress, addressKey } from '/scripts/shared/address-validation.mjs';
import { normalizeOrderStatus, getStatusLabel } from '/scripts/shared/order-status.mjs';
/**
 * modules/profile/profile.js - Module logic cho Quản lý tài khoản Pawpal
 * Chuẩn AGENTS.md: 9px radius, Flat Solid, Text-Only, Toast Notifications, Address Book
 */

import { API } from '/scripts/api/api.js';
import { getPets } from '/scripts/api/petService.js';
import { applyProfileSnapshot, saveCustomerProfile, loadCustomerProfileSnapshot } from '/scripts/shared/customer-profile.mjs';
import {mountCustomerAvatarEditor} from '/scripts/shared/customer-avatar.mjs';
let disposeAvatarEditor=()=>{};
import { loadCustomerMembership } from '/scripts/shared/customer-membership.mjs';

const CURRENT_USER_KEY = 'pawpal_current_user';
const PAWPAL_USERS_KEY = 'pawpal_users_db';

function normalizeProfileEmail(value) {
    if (typeof value !== 'string') return '';
    const email = value.trim();
    return /^(null|undefined)$/i.test(email) ? '' : email;
}

function getCurrentUser() {
    try {
        return JSON.parse(localStorage.getItem(CURRENT_USER_KEY)) || null;
    } catch (e) {
        return null;
    }
}

function setCurrentUser(user) {
    try {
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
        const users = JSON.parse(localStorage.getItem(PAWPAL_USERS_KEY) || '[]');
        const idx = users.findIndex(u => String(u.phone) === String(user.phone) || (u.id && u.id === user.id));
        if (idx !== -1) {
            users[idx] = { ...users[idx], ...user };
            localStorage.setItem(PAWPAL_USERS_KEY, JSON.stringify(users));
        }
    } catch (e) {}
}

function showToast(type, message, duration = 3000) {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container-custom';
        document.body.appendChild(container);
    }

    const toastColors = {
        success: { bg: '#236B48', label: 'Thành công' },
        error: { bg: '#8F2424', label: 'Lỗi' },
        info: { bg: '#20495E', label: 'Thông báo' },
        warning: { bg: '#734718', label: 'Lưu ý' }
    };
    const cfg = toastColors[type] || toastColors.success;

    const toast = document.createElement('div');
    toast.style.cssText = `
        background: #ffffff;
        border: 1px solid #E2ECE5;
        border-radius: 9px;
        padding: 10px 16px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
        min-width: 260px;
        max-width: 360px;
        color: #203A2C;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        opacity: 1;
        transition: opacity 0.25s ease;
    `;

    toast.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-weight: 700; font-size: 13px; color: ${cfg.bg};">${cfg.label}:</span>
            <span style="font-size: 13px; color: #203A2C;">${message}</span>
        </div>
        <button type="button" style="border: none; background: transparent; color: #4F7A65; font-size: 16px; cursor: pointer; padding: 0 4px;">&times;</button>
    `;

    toast.querySelector('button').addEventListener('click', () => toast.remove());
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 250);
    }, duration);
}

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const cleaned = String(text).replace(/\s*&\s*/g, ' và ');
    const div = document.createElement('div');
    div.textContent = cleaned;
    return div.innerHTML;
}

// 1. Helper lấy Supabase Client
function getSupabaseClient() {
    return window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
}

// Đồng bộ dữ liệu Profile từ Supabase Live Database
async function syncUserProfileFromSupabase(user, cache = true) {
    if (!user) return user;
    try {
        const client = getSupabaseClient();
        if (!client) throw new Error('Không thể kết nối dữ liệu hồ sơ.');

        let customerId = user.id;
        const phone = user.phone || user.phone_main || '';
        const snapshotRead = loadCustomerProfileSnapshot(client).catch(() => null);

        let custRecord = null;
        if (customerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) {
            const { data } = await client.from('customer')
                .select('id, customer_code, customer_status, contact_email')
                .eq('id', customerId)
                .maybeSingle();
            custRecord = data;
        }

        if (!custRecord && phone) {
            const cleanPhone = phone.replace(/[^0-9]/g, '');
            const phoneRow = await client.from('customer_phone')
                .select('customer_id')
                .eq('phone_number', cleanPhone)
                .limit(1)
                .maybeSingle();
            if (phoneRow.data?.customer_id) {
                const { data } = await client.from('customer')
                    .select('id, customer_code, customer_status, contact_email')
                    .eq('id', phoneRow.data.customer_id)
                    .maybeSingle();
                custRecord = data;
            }
        }

        if (custRecord) {
            customerId = custRecord.id;
            const [snapshot, memRes, pointRes] = await Promise.all([
                snapshotRead,
                client.from('customer_membership').select('membership_tier(tier_name, discount_percent)').eq('customer_id', customerId).maybeSingle(),
                client.from('customer_point_balance').select('total_paw_points').eq('customer_id', customerId).maybeSingle()
            ]);
            if (memRes.error || pointRes.error) throw new Error('Không thể tải hồ sơ mới nhất.');

            const hasSnapshot = snapshot?.id === customerId && snapshot.revision && Array.isArray(snapshot.addresses);
            const [profRes, addrRes, phoneRes] = hasSnapshot ? [{}, {}, {}] : await Promise.all([
                client.from('customer_profile').select('full_name').eq('customer_id', customerId).maybeSingle(),
                client.from('customer_address').select('id, receiver_name, receiver_phone, street_address, province, is_default').eq('customer_id', customerId).order('is_default', { ascending: false }),
                client.from('customer_phone').select('phone_number, is_primary').eq('customer_id', customerId)
            ]);
            if (profRes.error || addrRes.error || phoneRes.error) throw new Error('Không thể tải hồ sơ mới nhất.');
            const profile = profRes.data || {};
            const membership = memRes.data || {};
            const dbAddresses = (addrRes.data || []).map(a => ({
                id: a.id,
                street: a.street_address || '',
                rawStreet: a.street_address || '',
                ward: '',
                district: '',
                province: a.province || '',
                isDefault: Boolean(a.is_default),
                receiverName: a.receiver_name || '',
                receiverPhone: a.receiver_phone || ''
            }));

            const phones = phoneRes.data || [];
            const primaryPhone = phones.find(p => p.is_primary)?.phone_number || phones[0]?.phone_number || phone || '';
            const currentPoints = Number(pointRes.data?.total_paw_points || 0);

            const tierRecord = Array.isArray(membership.membership_tier)
                ? membership.membership_tier[0] : membership.membership_tier;
            const membershipTier = tierRecord?.tier_name || user.tier || user.membershipTier || 'Đồng';

            const rawStatus = custRecord.customer_status || 'active';
            const isAccountLockedState = ['tam_khoa', 'da_khoa', 'locked', 'LOCKED'].includes(rawStatus);

            const updatedUser = {
                ...user,
                id: customerId,
                name: profile.full_name || user.name || 'Khách hàng',
                fullName: profile.full_name || user.name || 'Khách hàng',
                phone: primaryPhone,
                email: normalizeProfileEmail(custRecord.contact_email) || normalizeProfileEmail(user.email),
                status: rawStatus,
                account_status: rawStatus,
                customer_status: rawStatus,
                isLocked: isAccountLockedState,
                points: currentPoints,
                pawPoints: currentPoints,
                membershipTier,
                tier: membershipTier,
                addresses: dbAddresses
            };

            const freshUser = hasSnapshot ? applyProfileSnapshot(updatedUser, snapshot) : updatedUser;
            if (cache && getCurrentUser()?.id === user.id) setCurrentUser(freshUser);
            return freshUser;
        }
    } catch (err) {
        console.warn('[Profile] Lỗi đồng bộ dữ liệu từ Supabase:', err);
        return user;
    }
    return user;
}

// 2. Tải và hiển thị dữ liệu Profile
async function loadProfileData(user) {
    if (!user) return;

    // Kiểm tra trạng thái tài khoản bị khóa trực tiếp từ Database
    let isAccountLocked = Boolean(user.isLocked || ['tam_khoa', 'da_khoa', 'LOCKED'].includes(user.status || user.account_status));
    const lockAlertEl = document.getElementById('userAccountLockAlert');
    if (lockAlertEl) {
        if (isAccountLocked) lockAlertEl.classList.remove('d-none');
        else lockAlertEl.classList.add('d-none');
    }

    const btnEditProfileEl = document.getElementById('btnEditProfile');
    if (btnEditProfileEl) {
        if (isAccountLocked) {
            btnEditProfileEl.disabled = true;
            btnEditProfileEl.title = 'Tài khoản đang bị tạm khóa hoặc đã khóa.';
        } else {
            btnEditProfileEl.disabled = false;
            btnEditProfileEl.removeAttribute('title');
        }
    }

    // Header stats
    const welcomeEl = document.getElementById('welcomeName');
    if (welcomeEl) welcomeEl.textContent = user.name || user.fullName || 'bạn';

    const pointsEl = document.getElementById('statPoints');
    if (pointsEl) pointsEl.textContent = (user.points || user.pawPoints || 0).toLocaleString('vi-VN');

    const tierEl = document.getElementById('statAccountType');
    if (tierEl) tierEl.textContent = user.membershipTier || user.tier || 'Thành viên';

    // Personal Info Card
    const nameEl = document.getElementById('profileName');
    if (nameEl) nameEl.textContent = user.name || user.fullName || '-';

    const emailEl = document.getElementById('profileEmail');
    if (emailEl) emailEl.textContent = normalizeProfileEmail(user.email) || 'Chưa cập nhật';

    const phoneEl = document.getElementById('profilePhone');
    if (phoneEl) phoneEl.textContent = user.phone || '-';

    const addressEl = document.getElementById('profileAddress');
    if (addressEl) {
        let defAddr = '';
        if (Array.isArray(user.addresses) && user.addresses.length > 0) {
            const foundDef = user.addresses.find(a => a.isDefault) || user.addresses[0];
            defAddr = foundDef.street || foundDef.address || '';
        } else if (user.address) {
            defAddr = user.address;
        }
        addressEl.textContent = defAddr || 'Chưa thiết lập địa chỉ mặc định';
    }

    // Modal Edit Form inputs
    // Realtime chỉ cập nhật phần xem; giữ bản nháp và revision lúc mở form.
    if (document.getElementById('profileEditModal')?.classList.contains('show')) return;
    const nameInput = document.getElementById('profileNameInput');
    if (nameInput) nameInput.value = user.name || user.fullName || '';

    const emailInput = document.getElementById('profileEmailInput');
    if (emailInput) emailInput.value = normalizeProfileEmail(user.email);

    const phoneInput = document.getElementById('profilePhoneInput');
    if (phoneInput) phoneInput.value = user.phone || '';
}

// 3. Tải danh sách thú cưng từ Supabase Live DB
function getPetDefaultAvatar(species) {
    const s = String(species || '').toLowerCase();
    if (s.includes('chó') || s.includes('dog')) return '/assets/images/publics/dogcute3.jpg';
    if (s.includes('mèo') || s.includes('cat')) return '/assets/images/publics/catcute5.jpg';
    if (s.includes('thỏ') || s.includes('rabbit')) return '/assets/images/publics/pet1.jpg';
    if (s.includes('hamster') || s.includes('chuột')) return '/assets/images/publics/hamster.jpg';
    return '/assets/images/publics/pet.png';
}

async function loadMyPets(user) {
    const container = document.getElementById('myPetsContainerHorizontal');
    if (!container) return;

    let pets = [];
    try {
        const allPets = await getPets(user?.id);
        pets = (allPets || []).filter(p => !p.isArchived && !p.archived);
    } catch (e) {
        console.warn('[Profile] Lỗi tải pet từ petService:', e);
        throw e;
    }

    if (getCurrentUser()?.id !== user.id || !container.isConnected) return;
    const petsCountEl = document.getElementById('statPetsCount');
    if (petsCountEl) petsCountEl.textContent = pets.length;

    if (pets.length === 0) {
        container.innerHTML = `
            <div class="p-3 text-muted">
                Bạn chưa đăng ký bé cưng nào.
                <a href="#pets?action=create" class="text-success ms-2 font-weight-bold">Thêm bé ngay</a>
            </div>
        `;
        return;
    }

    let html = '';
    pets.forEach(pet => {
        const petAvatar = pet.avatar || getPetDefaultAvatar(pet.species);
        const speciesLabel = pet.species === 'dog' ? 'Chó' : pet.species === 'cat' ? 'Mèo' : pet.species === 'rabbit' ? 'Thỏ' : 'Thú cưng';
        const fallbackSrc = getPetDefaultAvatar(pet.species);
        html += `
            <div class="pet-avatar-item pawpal-smooth-entrance">
                <a href="#pets?id=${encodeURIComponent(pet.id || pet._supabaseId)}" style="text-decoration: none;">
                    <img src="${petAvatar}" alt="${escapeHtml(pet.name || 'Bé cưng')}" class="pet-image-circle" onerror="this.onerror=null; this.src='${fallbackSrc}';">
                    <div class="pet-avatar-name">${escapeHtml(pet.name || 'Bé cưng')}</div>
                    <div class="pet-avatar-breed">${escapeHtml(pet.breed || speciesLabel)}</div>
                </a>
            </div>
        `;
    });

    html += `
        <div class="pet-avatar-item">
            <a href="#pets?action=create" style="text-decoration: none;">
                <div class="add-pet-circle">+</div>
                <div class="pet-avatar-name">Thêm mới</div>
                <div class="pet-avatar-breed">Đăng ký bé</div>
            </a>
        </div>
    `;

    container.innerHTML = html;
}

// 4. Tải lịch hẹn sắp tới từ Supabase Live DB
async function loadUpcomingBooking(user) {
    const container = document.getElementById('upcomingBookingCardContainer');
    if (!container) return;

    let upcomingBookings = [];
    try {
        const client = getSupabaseClient();
        if (client && user.id) {
            const nowIso = new Date().toISOString();
            const { data, error } = await client.from('appointment')
                .select(`
                    id,
                    appointment_code,
                    scheduled_start_at,
                    appointment_status,
                    pet_profile:pet_id (pet_name),
                    items:appointment_item (name_snapshot, is_primary)
                `)
                .eq('customer_id', user.id)
                .in('appointment_status', ['pending', 'confirmed', 'checked_in', 'in_progress'])
                .gte('scheduled_start_at', nowIso)
                .order('scheduled_start_at', { ascending: true })
                .limit(5);

            if (error) throw error;
            upcomingBookings = (data || []).map(b => {
                const pet = Array.isArray(b.pet_profile) ? b.pet_profile[0] : b.pet_profile;
                const items = b.items || [];
                const primaryItem = items.find(i => i.is_primary) || items[0];
                const d = b.scheduled_start_at ? new Date(b.scheduled_start_at) : null;
                return {
                    id: b.appointment_code || b.id,
                    date: d ? d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '',
                    month: d ? `Tháng ${new Intl.DateTimeFormat('en-US', { month: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(d)}` : '',
                    time: d ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '',
                    serviceName: primaryItem?.name_snapshot || 'Dịch vụ chăm sóc',
                    petName: pet?.pet_name || 'Bé cưng'
                };
            });
        }
    } catch (e) {
        console.warn('[Profile] Lỗi tải booking từ Supabase:', e);
        if (getCurrentUser()?.id !== user.id || !container.isConnected) return;
        container.innerHTML = '<p class="p-3 text-muted" role="status">Không thể tải lịch hẹn sắp tới. Vui lòng thử lại.</p>';
        return;
    }

    if (getCurrentUser()?.id !== user.id || !container.isConnected) return;
    if (!upcomingBookings.length) {
        container.innerHTML = `
            <div class="p-3 text-muted d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span>Bạn chưa có lịch hẹn dịch vụ nào sắp tới.</span>
                <a href="/pages/services/booking/booking.html" class="btn-booking-detail-action">Đặt lịch ngay</a>
            </div>
        `;
        return;
    }

    container.innerHTML = upcomingBookings.map(upcoming => {
    const dateDisplay = upcoming.date || 'Hôm nay';
    const monthDisplay = upcoming.month || 'LỊCH HẸN';

    const serviceName = String(upcoming.serviceName || 'Dịch vụ chăm sóc').replace(/\s*&\s*/g, ' và ');
    const timeVal = upcoming.time || 'Theo lịch hẹn';
    const petName = upcoming.petName || 'Bé cưng';

    return `
        <div class="upcoming-booking-card">
            <div class="booking-date-badge">
                <span class="badge-month">${escapeHtml(monthDisplay)}</span>
                <span class="badge-day">${escapeHtml(dateDisplay)}</span>
            </div>
            <div class="booking-info">
                <h4 class="booking-service-title">${escapeHtml(serviceName)}</h4>
                <div class="booking-meta-list">
                    <span class="booking-meta-item">Giờ hẹn: <strong>${escapeHtml(timeVal)}</strong></span>
                    <span class="booking-meta-item">Bé cưng: <strong>${escapeHtml(petName)}</strong></span>
                </div>
            </div>
            <div class="booking-actions">
                <a href="#booking-detail?id=${encodeURIComponent(upcoming.code || upcoming.id)}" class="btn-booking-detail-action">Xem chi tiết</a>
            </div>
        </div>
    `;
    }).join('');
}

// 5. Tải đơn hàng gần đây từ Supabase Live DB
async function loadRecentOrders(user) {
    const container = document.getElementById('recentOrdersContainer');
    if (!container) return;

    let orders = [];
    try {
        const client = getSupabaseClient();
        if (client && user.id) {
            const { data, error } = await client.from('sales_order')
                .select(`
                    id,
                    order_code,
                    order_status,
                    shipping_fee_snapshot,
                    created_at,
                    sales_order_detail (quantity, unit_price, discount_amount)
                `)
                .eq('customer_id', user.id)
                .order('created_at', { ascending: false })
                .limit(3);

            if (error) throw error;
            if (data && data.length > 0) {
                orders = data.map(o => {
                    const itemsTotal = (o.sales_order_detail || []).reduce((sum, it) => sum + ((Number(it.quantity) || 1) * (Number(it.unit_price) || 0) - (Number(it.discount_amount) || 0)), 0);
                    return {
                        code: o.order_code || o.id,
                        total: itemsTotal + Number(o.shipping_fee_snapshot || 0),
                        status: (o.order_status || 'cho_xac_nhan').toLowerCase(),
                        createdAt: o.created_at
                    };
                });
            }
        }
    } catch (e) {
        console.warn('[Profile] Lỗi tải đơn hàng từ Supabase:', e);
        if (getCurrentUser()?.id !== user.id || !container.isConnected) return;
        container.innerHTML = '<p class="text-muted p-3" role="status">Không thể tải đơn hàng gần đây. Vui lòng tải lại trang.</p>';
        return;
    }

    if (getCurrentUser()?.id !== user.id || !container.isConnected) return;
    if (!orders || orders.length === 0) {
        container.innerHTML = '<p class="text-muted p-3">Chưa có đơn hàng nào gần đây.</p>';
        return;
    }

    let html = '';
    orders.forEach(order => {
        const orderCode = order.code || '#ORD';
        const price = (order.total || 0).toLocaleString('vi-VN') + 'đ';
        const stKey = normalizeOrderStatus(order.status);
        const stConfig = { label: getStatusLabel(order.status), cls: `status-${stKey}` };
        const orderDate = order.createdAt ? new Date(order.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Gần đây';

        html += `
            <a href="#order-detail?id=${encodeURIComponent(order.code)}" class="order-item-card">
                <div>
                    <div class="order-code-title">${escapeHtml(orderCode)}</div>
                    <div class="order-date-text">Ngày đặt: ${escapeHtml(orderDate)}</div>
                </div>
                <div class="order-right-meta">
                    <span class="order-price-text">${escapeHtml(price)}</span>
                    <span class="order-status-badge ${stConfig.cls}">${escapeHtml(stConfig.label)}</span>
                </div>
            </a>
        `;
    });

    container.innerHTML = html;
}


// 6. Xử lý Modal Chỉnh sửa thông tin cá nhân và Sổ địa chỉ
let tempAddresses = [];

function renderAddressesList() {
    const listContainer = document.getElementById('addressesContainerList');
    if (!listContainer) return;

    if (tempAddresses.length === 0) {
        listContainer.innerHTML = '<p class="text-muted small mb-0">Chưa có địa chỉ nào trong sổ địa chỉ.</p>';
        return;
    }

    let html = '';
    tempAddresses.forEach((addr, idx) => {
        const isDef = !!addr.isDefault;
        html += `
            <div class="address-item-card ${isDef ? 'is-default' : ''}">
                <div class="address-item-left">
                    <input type="radio" name="defaultAddressRadio" class="address-radio-input" data-idx="${idx}" ${isDef ? 'checked' : ''}>
                    <div class="address-text-wrap">
                        <span title="${escapeHtml(addr.street || addr.address || '')}">${escapeHtml(addr.street || addr.address || '')}</span>
                        ${isDef ? '<span class="address-default-tag">Mặc định</span>' : ''}
                    </div>
                </div>
                ${!isDef ? `<button type="button" class="btn-delete-address" data-idx="${idx}">Xóa</button>` : ''}
            </div>
        `;
    });

    listContainer.innerHTML = html;

    listContainer.querySelectorAll('.address-radio-input').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const selectedIdx = parseInt(e.target.getAttribute('data-idx'), 10);
            tempAddresses.forEach((a, i) => { a.isDefault = (i === selectedIdx); });
            renderAddressesList();
        });
    });

    listContainer.querySelectorAll('.btn-delete-address').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const deleteIdx = parseInt(e.target.getAttribute('data-idx'), 10);
            tempAddresses.splice(deleteIdx, 1);
            if (tempAddresses.length > 0 && !tempAddresses.some(a => a.isDefault)) {
                tempAddresses[0].isDefault = true;
            }
            renderAddressesList();
        });
    });
}

function initProfileEditModal(user) {
    let editUser = user;
    const btnEdit = document.getElementById('btnEditProfile');
    const modalEl = document.getElementById('profileEditModal');
    const btnSave = document.getElementById('btnSaveProfile');
    const btnToggleAdd = document.getElementById('btnToggleAddAddressForm');
    const newAddressCollapse = document.getElementById('newAddressFormCollapse');
    const btnCancelAdd = document.getElementById('btnCancelAddAddress');
    const btnAddConfirm = document.getElementById('btnAddAddressConfirm');

    if (!btnEdit || !modalEl || !btnSave) return;
    document.getElementById('profileUpdateForm')?.addEventListener('submit', event => event.preventDefault());
    const nameInput = document.getElementById('profileNameInput');
    const nameError = document.getElementById('profileNameError');
    const setNameError = message => {
        if (nameError) {
            nameError.textContent = message;
            nameError.hidden = !message;
        }
        if (typeof nameInput?.setAttribute === 'function') {
            nameInput.setAttribute('aria-invalid', message ? 'true' : 'false');
        }
    };
    nameInput?.addEventListener?.('input', () => setNameError(''));
    const emailInput = document.getElementById('profileEmailInput');
    const emailError = document.getElementById('profileEmailError');
    const setEmailError = message => {
        if (emailError) {
            emailError.textContent = message;
            emailError.hidden = !message;
        }
        if (typeof emailInput?.setAttribute === 'function') {
            emailInput.setAttribute('aria-invalid', message ? 'true' : 'false');
        }
    };
    emailInput?.addEventListener?.('input', () => setEmailError(''));

    const addressFields = {
        street_address: ['newAddressStreetInput', 'newAddressStreetError'],
        district: ['newAddressDistrictInput', 'newAddressDistrictError'],
        province: ['newAddressCityInput', 'newAddressCityError']
    };
    const showAddressErrors = errors => {
        for (const [field, [inputId, errorId]] of Object.entries(addressFields)) {
            const input = document.getElementById(inputId);
            const error = document.getElementById(errorId);
            input?.setAttribute('aria-invalid', errors[field] ? 'true' : 'false');
            if (error) { error.textContent = errors[field] || ''; error.hidden = !errors[field]; }
        }
    };
    for (const [inputId, errorId] of Object.values(addressFields)) {
        document.getElementById(inputId)?.addEventListener('input', () => {
            document.getElementById(inputId)?.setAttribute('aria-invalid', 'false');
            const error = document.getElementById(errorId);
            if (error) { error.hidden = true; error.textContent = ''; }
        });
    }
    const saveError = document.getElementById('profileSaveError');
    const openModal = () => {
        if (modalEl.parentNode !== document.body) {
            document.body.appendChild(modalEl);
        }
        modalEl.classList.add('show');
        modalEl.style.display = 'flex';
        modalEl.removeAttribute('aria-hidden');
        document.body.classList.add('modal-open');
    };

    const closeModal = () => {
        modalEl.classList.remove('show');
        modalEl.style.display = 'none';
        modalEl.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('modal-open');
    };

    modalEl.querySelectorAll('[data-bs-dismiss="modal"], .btn-modal-close, .btn-modal-cancel').forEach(btn => {
        btn.addEventListener('click', closeModal);
    });

    modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) {
            closeModal();
        }
    });
    modalEl.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeModal();
        }
    });

    btnEdit.addEventListener('click', () => {
        const currentUser = getCurrentUser() || user;
        if (['tam_khoa', 'da_khoa', 'LOCKED'].includes(currentUser.status || currentUser.account_status) || currentUser.isLocked) {
            showToast('error', 'Tài khoản của bạn đang bị khóa, không thể chỉnh sửa hồ sơ.');
            return;
        }
        setNameError('');
        setEmailError('');
        showAddressErrors({});
        if (saveError) saveError.hidden = true;
        editUser = currentUser;
        const nameInput = document.getElementById('profileNameInput');
        const emailInput = document.getElementById('profileEmailInput');
        const phoneInput = document.getElementById('profilePhoneInput');

        if (nameInput) nameInput.value = currentUser.name || currentUser.fullName || '';
        if (emailInput) emailInput.value = normalizeProfileEmail(currentUser.email);
        if (phoneInput) phoneInput.value = currentUser.phone || '';

        // Clone addresses
        if (Array.isArray(currentUser.addresses) && currentUser.addresses.length > 0) {
            tempAddresses = JSON.parse(JSON.stringify(currentUser.addresses));
        } else if (currentUser.address) {
            tempAddresses = [{ id: 'addr-1', street: currentUser.address, isDefault: true }];
        } else {
            tempAddresses = [];
        }

        renderAddressesList();
        if (newAddressCollapse) newAddressCollapse.classList.add('d-none');
        
        openModal();
    });

    if (btnToggleAdd && newAddressCollapse) {
        btnToggleAdd.addEventListener('click', () => {
            newAddressCollapse.classList.toggle('d-none');
            showAddressErrors({});
            const streetIn = document.getElementById('newAddressStreetInput');
            const distIn = document.getElementById('newAddressDistrictInput');
            const cityIn = document.getElementById('newAddressCityInput');
            if (streetIn) streetIn.value = '';
            if (distIn) distIn.value = '';
            if (cityIn) cityIn.value = '';
            if (!newAddressCollapse.classList.contains('d-none') && streetIn) {
                streetIn.focus();
            }
        });
    }

    if (btnCancelAdd && newAddressCollapse) {
        btnCancelAdd.addEventListener('click', () => {
            newAddressCollapse.classList.add('d-none');
        });
    }

    if (btnAddConfirm) {
        btnAddConfirm.addEventListener('click', () => {
            const address = normalizeAddress({
                street_address: document.getElementById('newAddressStreetInput')?.value,
                district: document.getElementById('newAddressDistrictInput')?.value,
                province: document.getElementById('newAddressCityInput')?.value
            });
            const errors = validateAddress(address);
            if (!Object.keys(errors).length && tempAddresses.some(a => addressKey({
                street_address: a.rawStreet ?? a.street, ward: a.ward, district: a.district, province: a.province
            }) === addressKey(address))) errors.street_address = 'Địa chỉ này đã có trong sổ địa chỉ.';
            showAddressErrors(errors);
            if (Object.keys(errors).length) {
                document.getElementById(addressFields[Object.keys(errors)[0]][0])?.focus();
                return;
            }
            const { street_address: street, district, province: city } = address;
            const fullStreet = [street, district, city].join(', ');
            const isFirst = tempAddresses.length === 0;
            tempAddresses.push({
                id: 'addr-' + Date.now(),
                street: fullStreet,
                rawStreet: street,
                province: city || '',
                district: district || '',
                isDefault: isFirst
            });

            renderAddressesList();
            if (newAddressCollapse) newAddressCollapse.classList.add('d-none');
            if (saveError) saveError.hidden = true;
        });
    }

    btnSave.addEventListener('click', async () => {
        if (saveError) saveError.hidden = true;
        const nameVal = document.getElementById('profileNameInput')?.value.trim();
        const emailVal = document.getElementById('profileEmailInput')?.value.trim();
        const phoneVal = document.getElementById('profilePhoneInput')?.value.trim();

        if (!nameVal || nameVal.length < 2 || nameVal.length > 150) {
            setNameError(!nameVal || nameVal.length < 2 ? 'Vui lòng nhập họ và tên từ 2 ký tự.' : 'Họ và tên không được vượt quá 150 ký tự.');
            nameInput?.focus();
            return;
        }
        setNameError('');
        if (!phoneVal) {
            showToast('error', 'Vui lòng nhập số điện thoại');
            return;
        }

        if (emailVal && (emailVal.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal))) {
            setEmailError(emailVal.length > 254 ? 'Email không được vượt quá 254 ký tự.' : 'Vui lòng nhập email đúng định dạng, ví dụ an@example.com.');
            emailInput?.focus();
            return;
        }
        setEmailError('');

        const currentUser = editUser;
        if (['tam_khoa', 'da_khoa', 'LOCKED'].includes(currentUser.status || currentUser.account_status) || currentUser.isLocked) {
            showToast('error', 'Tài khoản đang bị khóa, không thể lưu thay đổi.');
            return;
        }

        if (phoneVal !== currentUser.phone) {
            showToast('error', 'Không thể thay số điện thoại đăng nhập tại đây');
            return;
        }
        if (btnSave.disabled) return;
        btnSave.disabled = true;
        const saveGeneration = profileGeneration;
        try {
            const updatedUser = await saveCustomerProfile(getSupabaseClient(), currentUser, {
                name: nameVal, email: emailVal, addresses: tempAddresses
            });
            if (getCurrentUser()?.id !== currentUser.id || saveGeneration !== profileGeneration) return;
            setCurrentUser(updatedUser);
            user = updatedUser;
            tempAddresses = updatedUser.addresses.map(a => ({ ...a }));
            loadProfileData(updatedUser);
            closeModal();
            showToast('success', 'Cập nhật thông tin cá nhân thành công');
        } catch (error) {
            if (getCurrentUser()?.id !== currentUser.id || saveGeneration !== profileGeneration) return;
            showToast('error', error.message || 'Không thể lưu hồ sơ. Vui lòng thử lại.');
            if (/email/i.test(error.message || '')) {
                setEmailError(error.message);
                emailInput?.focus();
            } else {
                if (saveError) { saveError.textContent = error.message || 'Không thể lưu hồ sơ. Vui lòng thử lại.'; saveError.hidden = false; }
            }
        } finally {
            btnSave.disabled = false;
        }
    });
}

let isInitRunning = false;
let profileGeneration = 0;
let profileChannel;
let profileClient;
let stopProfileWatch = () => {};
let profileModal;

export function dispose() {
    disposeAvatarEditor();
    ++profileGeneration;
    stopProfileWatch();
    if (profileModal?.parentNode === document.body) profileModal.remove();
    document.body.classList.remove('modal-open');
}

function watchProfile(user) {
    stopProfileWatch();
    profileClient = getSupabaseClient();
    if (!profileClient?.channel) return;
    const client = profileClient;
    let stopped = false;
    let running = false;
    let timer;
    const dirty = new Set();
    const active = () => !stopped && getCurrentUser()?.id === user.id;
    const flush = async () => {
        timer = null;
        if (!active() || document.hidden || running || !dirty.size) return;
        const resources = new Set(dirty);
        dirty.clear();
        running = true;
        try {
            if (resources.has('profile')) {
                const fresh = await syncUserProfileFromSupabase(user, false);
                if (!active()) return;
                user = fresh;
                setCurrentUser(fresh);
                await loadProfileData(fresh);
            }
            if (!active()) return;
            await Promise.allSettled([
                resources.has('bookings') ? loadUpcomingBooking(user) : null,
                resources.has('pets') ? loadMyPets(user) : null,
                resources.has('orders') ? loadRecentOrders(user) : null
            ]);
        } finally {
            running = false;
            if (dirty.size) schedule();
        }
    };
    const schedule = () => {
        if (!active() || document.hidden || running || timer) return;
        timer = setTimeout(flush, 200);
    };
    const refresh = resource => {
        if (!active()) return;
        dirty.add(resource);
        schedule();
    };
    const onVisible = () => { if (!document.hidden) schedule(); };
    const onAuth = () => { if (!active()) stop(); };
    const onStorage = event => { if (!event.key || event.key === CURRENT_USER_KEY) onAuth(); };
    const stop = () => {
        if (stopped) return;
        stopped = true;
        clearTimeout(timer);
        dirty.clear();
        client.removeChannel(channel);
        document.removeEventListener('visibilitychange', onVisible);
        document.removeEventListener('auth_state_changed', onAuth);
        window.removeEventListener('storage', onStorage);
        if (profileChannel === channel) profileChannel = null;
    };
    const channel = client.channel(`customer-profile-${user.id}`);
    profileChannel = channel;
    const resources = {
        customer_profile: 'profile', customer_address: 'profile', customer_phone: 'profile',
        customer_membership: 'profile', paw_point_transaction: 'profile',
        appointment: 'bookings', pet_profile: 'pets', sales_order: 'orders'
    };
    for (const [table, resource] of Object.entries(resources)) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `customer_id=eq.${user.id}` }, () => refresh(resource));
    }
    let subscribedBefore = false;
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'customer', filter: `id=eq.${user.id}` }, () => refresh('profile')).subscribe(status => {
        if (status !== 'SUBSCRIBED' || !active()) return;
        // A reconnect may have missed changes. Refresh once, with the same coalescing/visibility guards.
        if (subscribedBefore) {
            for (const resource of ['profile', 'bookings', 'pets', 'orders']) refresh(resource);
        }
        subscribedBefore = true;
    });
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('auth_state_changed', onAuth);
    window.addEventListener('storage', onStorage);
    stopProfileWatch = stop;
}

// Hàm khởi tạo chính của module Profile
export async function init() {
    if (isInitRunning) return;
    const generation = ++profileGeneration;
    isInitRunning = true;
    try {
        let user = getCurrentUser();
        if (!user) {
            const overview = document.getElementById('paneOverview');
            if (overview) overview.innerHTML = '<p class="text-muted py-4" role="status">Vui lòng đăng nhập để xem tổng quan tài khoản.</p>';
            return;
        }

        if (typeof window.setUserSubBreadcrumb === 'function') {
            window.setUserSubBreadcrumb('', 'profile');
        }

        const current = () => generation === profileGeneration && getCurrentUser()?.id === user.id;
        const petsCount = document.getElementById('statPetsCount');
        const petsPanel = document.getElementById('myPetsContainerHorizontal');
        const ordersPanel = document.getElementById('recentOrdersContainer');
        const panelsReady = Promise.allSettled([
            loadMyPets(user).catch(error => {
                if (!current()) return;
                console.warn('[Profile] Lỗi tải thú cưng:', error);
                if (petsCount) petsCount.textContent = '—';
                if (petsPanel) petsPanel.textContent = 'Không thể tải danh sách bé cưng.';
            }).finally(() => petsCount?.classList.add('profile-data-ready')),
            loadUpcomingBooking(user),
            loadRecentOrders(user).finally(() => {
                ordersPanel?.setAttribute('aria-busy', 'false');
                ordersPanel?.classList.add('profile-data-ready');
            })
        ]);

        // Đồng bộ thời gian thực từ Supabase Live Database trước khi render để tránh giật giao diện
        if (window.getSupabaseClient || window.SupabaseClient) {
            try {
                const freshUser = await syncUserProfileFromSupabase(user);
                if (freshUser) user = freshUser;
            } catch (syncErr) {
                console.warn('[Profile] Lỗi đồng bộ Supabase trong init:', syncErr);
            }
        }

        if (generation !== profileGeneration || getCurrentUser()?.id !== user.id) return;
        // Tải và hiển thị dữ liệu chuẩn một lần duy nhất
        await loadProfileData(user);
        disposeAvatarEditor();
        if(document.getElementById('accountAvatarEditor'))disposeAvatarEditor=mountCustomerAvatarEditor(document.getElementById('accountAvatarEditor'));
        initProfileEditModal(user);
        profileModal = document.getElementById('profileEditModal');
        ['welcomeName', 'statPoints', 'statAccountType', 'profileName', 'profileEmail', 'profilePhone', 'profileAddress'].forEach(id => document.getElementById(id)?.classList.add('profile-data-ready'));
        // Side panels own their loading state and capture their mounted containers.
        void panelsReady.then(() => { if (current()) watchProfile(user); });
    } finally {
        isInitRunning = false;
    }
}

export const initProfile = init;
window.initProfile = init;
