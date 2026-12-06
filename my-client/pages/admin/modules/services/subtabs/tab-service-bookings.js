// tab-service-bookings.js - Subtab Lịch hẹn và Vận hành Dịch vụ Pawpal-er
(function() {
    'use strict';

    const PawpalServices = window.PawpalServices = window.PawpalServices || {};
    const escapeBookingText = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    PawpalServices.subtabs = PawpalServices.subtabs || {};

    let currentSearchTerm = '';
    let currentFilterCategory = 'ALL';
    let currentFilterStatus = 'ALL';
    let currentFilterStaff = 'ALL';
    let isTodayFilterActive = false;
    let isUpcomingFilterActive = false;
    let isAllergyFilterActive = false;
    let isSlaFilterActive = false;
    let currentBookingPage = 1;
    let exportBookings=[];
    const BOOKINGS_PER_PAGE = 10;

    function clearModalErrors(modal){
        modal?.querySelectorAll('[data-service-error]').forEach(node=>node.remove());
        modal?.querySelectorAll('[aria-invalid="true"]').forEach(field=>{field.removeAttribute('aria-invalid');field.removeAttribute('aria-describedby');});
    }
    function fieldError(id,message){
        if(id==='newBookingServiceSelect')id='newBookingServiceInput';
        const field=document.getElementById(id);if(!field)return;
        let node=document.getElementById(id+'Error');
        if(!node){node=document.createElement('p');node.id=id+'Error';node.dataset.serviceError='true';node.setAttribute('role','alert');node.style.cssText='color:#DC2626;font-size:12px;margin:6px 0 0;background:transparent;border:none';const group=field.closest(id==='intakeStaffSelect'?'.form-group-item':'.intake-check-section'),card=selectedCardForField(field);if(group)group.append(node);else (card|| (field._entityInput?field.parentElement:field.closest('.customer-autocomplete-wrapper')||field.closest('.intake-check-item')||field)).after(node);}
        node.textContent=message;field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby',node.id);
        if(field._entityInput){field._entityInput.setAttribute('aria-invalid','true');field._entityInput.setAttribute('aria-describedby',node.id);}
    }
    function selectedCardForField(field){const id={newBookingCustomer:'bookingSelectedCustomerCard',newBookingPetName:'bookingSelectedPetCard',newBookingServiceInput:'bookingSelectedServiceCard'}[field?.id],card=id&&document.getElementById(id);return card&&card.style.display!=='none'?card:null;}
    function focusModalError(modal){const field=modal?.querySelector('[aria-invalid="true"]'),first=selectedCardForField(field)?.querySelector('button')||field?._entityInput||field;first?.focus();first?.scrollIntoView({block:'nearest'});}
    function modalError(modal,message){let node=modal.querySelector('[data-service-summary-error]');if(!node){node=document.createElement('p');node.dataset.serviceError='true';node.dataset.serviceSummaryError='true';node.setAttribute('role','alert');node.style.cssText='color:#DC2626;background:transparent;border:none';const form=modal.querySelector('form');(form?.querySelector('.modal-footer-clean')||form||modal).before(node);}node.textContent=message;node.scrollIntoView({block:'nearest'});}
    function syncBookingKpis(){
        document.querySelectorAll('#subtab-tab-service-bookings .kpi-card-clickable').forEach(card=>{card.classList.toggle('active',card.dataset.kpiFilter===(isUpcomingFilterActive?'upcoming':isTodayFilterActive?currentFilterStatus:null));});
        const day=document.getElementById('serviceFilterDay');if(day)day.value=isTodayFilterActive?'TODAY':'ALL';
    }

    let activeDropdownBookingId = null;
    let intakeMediaEditor=null,intakeMediaReady=Promise.resolve(),intakeMediaGeneration=0,intakeSaving=false;
    let adjustmentMediaEditor=null,adjustmentMediaReady=Promise.resolve(),adjustmentGeneration=0,adjustmentSaving=false;
    let handoverMediaEditor=null,handoverMediaReady=Promise.resolve(),handoverGeneration=0,handoverSaving=false;

    // Global action dropdown portal (•••)
    let globalBookingActionDropdown = null;

    function closeBookingGlobalDropdown() {
        if (globalBookingActionDropdown) {
            globalBookingActionDropdown.classList.remove('show');
            globalBookingActionDropdown.style.display = 'none';
            globalBookingActionDropdown.removeAttribute('data-booking-id');
        }
        document.querySelectorAll('.btn-booking-action-more.active').forEach(b => b.classList.remove('active'));
    }

    function toggleBookingGlobalDropdown(btn) {
        const bookingId = btn.getAttribute('data-booking-id');
        const isCurrentlyOpen = globalBookingActionDropdown &&
                                globalBookingActionDropdown.classList.contains('show') &&
                                globalBookingActionDropdown.getAttribute('data-booking-id') === bookingId;

        closeBookingGlobalDropdown();
        if (isCurrentlyOpen) return;

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
        if (!booking) return;

        btn.classList.add('active');
        globalBookingActionDropdown.setAttribute('data-booking-id', booking.id);

        let menuHtml = `
            <button type="button" class="dropdown-item" data-action="view-detail">
                Xem hồ sơ 360°
            </button>
        `;

        const isPending = ['pending', 'cho_xac_nhan'].includes(booking.status);
        const isConfirmed = ['confirmed', 'da_xac_nhan'].includes(booking.status);
        const isCheckedIn = ['checked_in', 'da_check_in', 'accepted', 'da_tiep_nhan'].includes(booking.status);
        const isInProgress = ['in_progress', 'dang_thuc_hien'].includes(booking.status);

        if (isPending) {
            menuHtml += `
                <button type="button" class="dropdown-item" data-action="confirm-booking">
                    Xác nhận lịch hẹn
                </button>
                <button type="button" class="dropdown-item text-danger" data-action="cancel-booking">
                    Hủy lịch hẹn
                </button>
            `;
        } else if (isConfirmed || isCheckedIn) {
            menuHtml += `
                ${isConfirmed ? `
                <button type="button" class="dropdown-item" data-action="check-in-booking">
                    Tiếp nhận bé
                </button>` : ''}
                <button type="button" class="dropdown-item" data-action="intake-safety">
                    Biên bản tiếp nhận an toàn
                </button>
                <button type="button" class="dropdown-item" data-action="add-surcharge">
                    Thêm phụ phí
                </button>
                <button type="button" class="dropdown-item" data-action="change-staff">
                    Điều phối KTV
                </button>
                ${isConfirmed ? `
                <button type="button" class="dropdown-item text-danger" data-action="cancel-booking">
                    Hủy lịch hẹn
                </button>` : ''}
            `;
        } else if (isInProgress) {
            menuHtml += `
                <button type="button" class="dropdown-item" data-action="add-surcharge">
                    Thêm phụ phí
                </button>
                <button type="button" class="dropdown-item text-success" data-action="complete-booking">
                    Hoàn thành dịch vụ
                </button>
                <button type="button" class="dropdown-item" data-action="escalate-complaint">
                    Tạo khiếu nại
                </button>
            `;
        } else if (booking.status === 'completed' || booking.status === 'no_show') {
            menuHtml += `
                <button type="button" class="dropdown-item" data-action="escalate-complaint">
                    Tạo khiếu nại
                </button>
            `;
        }

        globalBookingActionDropdown.innerHTML = menuHtml;

        globalBookingActionDropdown.style.display = 'flex';
        globalBookingActionDropdown.style.visibility = 'hidden';
        globalBookingActionDropdown.style.top = '0px';
        globalBookingActionDropdown.style.left = '0px';

        const rect = btn.getBoundingClientRect();
        const dropdownWidth = globalBookingActionDropdown.offsetWidth || 185;
        const dropdownHeight = globalBookingActionDropdown.offsetHeight || 180;
        globalBookingActionDropdown.style.visibility = 'visible';

        let left = rect.right - dropdownWidth;
        if (left < 10) left = 10;

        const spaceBelow = window.innerHeight - rect.bottom;
        let top;
        if (spaceBelow < dropdownHeight + 10 && rect.top > dropdownHeight + 10) {
            top = rect.top - dropdownHeight - 4;
        } else {
            top = rect.bottom + 4;
        }

        globalBookingActionDropdown.style.top = `${top}px`;
        globalBookingActionDropdown.style.left = `${left}px`;
        globalBookingActionDropdown.style.zIndex = '99999';
        globalBookingActionDropdown.classList.add('show');
    }

    function updateKPIs() {
        const bookingsData = PawpalServices.state?.bookingsData || [];
        const isBookingUpcoming = PawpalServices.isBookingUpcoming || (() => false);

        if (!PawpalServices.state.isLoaded) return;
        if(PawpalServices.state.serverBookingPagination){Object.entries(PawpalServices.state.bookingPageMeta?.counts||{}).forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=PawpalServices.state.loadError?'—':String(value);});return;}
        const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        const todayBookings = bookingsData.filter(booking => booking.date?.slice(0,10) === today);
        const total = todayBookings.length;
        const pending = todayBookings.filter(b => b.status === 'pending').length;
        const upcoming = bookingsData.filter(isBookingUpcoming).length;
        const inProgress = todayBookings.filter(b => b.status === 'in_progress').length;
        const completed = todayBookings.filter(b => b.status === 'completed').length;
        const cancelled = todayBookings.filter(b => b.status === 'cancelled').length;

        const statTotal = document.getElementById('statTotalBookings');
        const statPending = document.getElementById('statPendingBookings');
        const statUpcoming = document.getElementById('statUpcomingBookings');
        const statInProgress = document.getElementById('statInProgressBookings');
        const statCompleted = document.getElementById('statCompletedBookings');
        const statCancelled = document.getElementById('statCancelledBookings');

        if (statTotal) statTotal.textContent = total;
        if (statPending) statPending.textContent = pending;
        if (statUpcoming) statUpcoming.textContent = upcoming;
        if (statInProgress) statInProgress.textContent = inProgress;
        if (statCompleted) statCompleted.textContent = completed;
        if (statCancelled) statCancelled.textContent = cancelled;
    }

    function renderUpcomingBar() {
        const container = document.getElementById('upcomingItemsContainer');
        const bar = document.getElementById('upcomingAlertBar');
        if (!container) return;

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const isBookingUpcoming = PawpalServices.isBookingUpcoming || (() => false);
        const upcomingList = PawpalServices.state.serverBookingPagination?(PawpalServices.state.loadError?[]:PawpalServices.state.bookingPageMeta?.upcoming||[]):bookingsData.filter(isBookingUpcoming);

        if (upcomingList.length === 0) {
            if (bar) bar.style.display = 'none';
            return;
        }

        if (bar) bar.style.display = 'flex';

        container.innerHTML = upcomingList.map(item => `
            <div class="upcoming-item-tag ${item.status === 'pending' || !item.staff ? 'urgent' : ''}" data-booking-id="${escapeBookingText(item.id)}" title="Xem chi tiết ${escapeBookingText(item.customerName)}">
                <span class="tag-time">${escapeBookingText(item.time)}</span>
                <span class="tag-cust">${escapeBookingText(item.customerName)}</span>
                <span class="tag-pet">(${escapeBookingText(item.petName)})</span>
            </div>
        `).join('');

        const upcomingCount=PawpalServices.state.bookingPageMeta?.counts?.statUpcomingBookings||0;
        if(PawpalServices.state.serverBookingPagination&&upcomingCount>upcomingList.length){const more=document.createElement('button');more.type='button';more.className='btn-strip-filter';more.textContent='Xem thêm '+(upcomingCount-upcomingList.length)+' lịch';more.onclick=()=>document.getElementById('btnFilterUpcomingQuick')?.click();container.append(more);}

        container.querySelectorAll('.upcoming-item-tag').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                const bkgId = el.getAttribute('data-booking-id');
                if (bkgId && PawpalServices.openBookingDetail) {
                    PawpalServices.openBookingDetail(bkgId);
                }
            });
        });
    }

    async function renderBookingsTable({skipFetch=false}={}) {
        if(document.hidden || !document.getElementById('subtab-tab-service-bookings')?.classList.contains('active'))return;
        closeBookingGlobalDropdown();
        const tbody = document.getElementById('servicesBookingTableBody');
        if (!tbody) return;
        if(PawpalServices.state.serverBookingPagination&&!skipFetch){
            const filters={query:currentSearchTerm,category:currentFilterCategory,status:currentFilterStatus,staff:currentFilterStaff,today:isTodayFilterActive,upcoming:isUpcomingFilterActive,allergy:isAllergyFilterActive,sla:isSlaFilterActive};
            tbody.inert=tbody.dataset.pageKey!==JSON.stringify([filters,currentBookingPage]);
            tbody.setAttribute('aria-busy','true');
            const success=await PawpalServices.loadServicesData({filters,page:currentBookingPage,render:false,prefetch:false});
            if(success===null)return;
            tbody.inert=false;tbody.removeAttribute('aria-busy');
            if(success)currentBookingPage=PawpalServices.state.bookingPageMeta.page;
        }
        if(skipFetch){tbody.inert=false;tbody.removeAttribute('aria-busy');}
        if(PawpalServices.state.serverBookingPagination){updateKPIs();renderUpcomingBar();const select=document.getElementById('serviceFilterStaff');if(select){const names=[...new Set([...(PawpalServices.state.bookingPageMeta?.staffOptions||[]),...(!['ALL','UNASSIGNED'].includes(currentFilterStaff)?[currentFilterStaff]:[])])];select.replaceChildren(new Option('Tất cả KTV','ALL'),new Option('Chưa phân công','UNASSIGNED'),...names.map(name=>new Option(name,name)));select.value=currentFilterStaff;}}
        if (PawpalServices.state.loadError || !PawpalServices.state.isLoaded) {
            exportBookings=[];
            renderBookingsPagination(0);
            if (PawpalServices.state.loadError) {
                delete tbody.dataset.pageKey;
                delete tbody.dataset.loadingSkeleton;
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:28px;">Không thể tải dữ liệu dịch vụ. Vui lòng tải lại trang.</td></tr>';
            }
            return;
        }
        delete tbody.dataset.loadingSkeleton;
        if (PawpalServices.state.bookingPageKey) tbody.dataset.pageKey=PawpalServices.state.bookingPageKey;


        const bookingsData = PawpalServices.state.serverBookingPagination?(PawpalServices.state.pageBookings||[]):PawpalServices.state?.bookingsData||[];
        const toUnaccent = PawpalServices.toUnaccent || (str => str);
        const getServiceSlaInfo = PawpalServices.getServiceSlaInfo || (() => ({ level: 'ok', label: 'Bình thường' }));
        const isBookingUpcoming = PawpalServices.isBookingUpcoming || (() => false);
        const getStatusBadge = PawpalServices.getStatusBadge || (st => `<span class="admin-badge">${st}</span>`);
        const getAlertBadge = PawpalServices.getAlertBadge || (() => '—');
        const formatCurrency = PawpalServices.formatCurrency || (num => `${num} đ`);

        let filtered = PawpalServices.state.serverBookingPagination?bookingsData:bookingsData.filter(item => {
            if (currentSearchTerm) {
                const termUnaccent = toUnaccent(currentSearchTerm);
                const termRaw = currentSearchTerm.toLowerCase().trim();

                const matchCode = toUnaccent(item.id).includes(termUnaccent) || item.id.toLowerCase().includes(termRaw);
                const matchCustomer = toUnaccent(item.customerName).includes(termUnaccent) || item.customerName.toLowerCase().includes(termRaw);
                const matchPhone = (item.phone || '').includes(termRaw);
                const matchPet = toUnaccent(item.petName).includes(termUnaccent) || item.petName.toLowerCase().includes(termRaw);
                const matchBreed = toUnaccent(item.petBreed || '').includes(termUnaccent);
                const matchService = toUnaccent(item.serviceName || '').includes(termUnaccent);
                const matchStaff = toUnaccent(item.staff || '').includes(termUnaccent);

                if (!matchCode && !matchCustomer && !matchPhone && !matchPet && !matchBreed && !matchService && !matchStaff) {
                    return false;
                }
            }

            if (isTodayFilterActive && item.date !== new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())) return false;
            if (currentFilterCategory !== 'ALL' && item.category !== currentFilterCategory) return false;
            if (currentFilterStatus !== 'ALL' && item.status !== currentFilterStatus) return false;

            if (currentFilterStaff !== 'ALL') {
                if (currentFilterStaff === 'UNASSIGNED') {
                    if (item.staff) return false;
                } else if (item.staff !== currentFilterStaff) {
                    return false;
                }
            }

            if (isUpcomingFilterActive && !isBookingUpcoming(item)) return false;
            if (isAllergyFilterActive && !item.petAlert) return false;

            if (isSlaFilterActive) {
                const sla = getServiceSlaInfo(item);
                if (sla.level !== 'danger' && sla.level !== 'warning') return false;
            }

            return true;
        });

        exportBookings=filtered;
        const totalRecords = PawpalServices.state.serverBookingPagination?PawpalServices.state.bookingPageMeta.total:filtered.length;
        const totalPages = Math.ceil(totalRecords / BOOKINGS_PER_PAGE);

        const btnToolbarReset = document.getElementById('btnToolbarResetFilters');
        if (btnToolbarReset) {
            btnToolbarReset.style.display = (currentSearchTerm && currentSearchTerm.length > 0) ? 'inline-flex' : 'none';
        }

        const btnServiceClearFilters = document.getElementById('btnServiceClearFilters');
        const isAnyFilterActive = Boolean(
            currentSearchTerm || isTodayFilterActive ||
            currentFilterCategory !== 'ALL' ||
            currentFilterStatus !== 'ALL' ||
            currentFilterStaff !== 'ALL' ||
            isUpcomingFilterActive ||
            isAllergyFilterActive ||
            isSlaFilterActive
        );
        if (btnServiceClearFilters) {
            btnServiceClearFilters.style.display = isAnyFilterActive ? 'inline-flex' : 'none';
        }

        if (totalRecords === 0) {
            currentBookingPage = 1;
            tbody.innerHTML = `
                <tr>
                    <td colspan="11" class="empty-state-cell">
                        <div class="empty-state-wrapper">
                            <div class="empty-state-text" style="font-size: 13.5px; color: var(--text-muted); text-align: center; padding: 30px;">
                                Không tìm thấy lịch hẹn phù hợp với bộ lọc hiện tại. 
                            </div>
                        </div>
                    </td>
                </tr>
            `;
            renderBookingsPagination(0);
            return;
        }

        if (currentBookingPage > totalPages) currentBookingPage = totalPages;
        if (currentBookingPage < 1) currentBookingPage = 1;

        const startIndex = (currentBookingPage - 1) * BOOKINGS_PER_PAGE;
        const pagedBookings = PawpalServices.state.serverBookingPagination?filtered:filtered.slice(startIndex, startIndex + BOOKINGS_PER_PAGE);

        tbody.innerHTML = pagedBookings.map(item => {
            const sla = getServiceSlaInfo(item);
            let alertClass = '';
            if (item.petAlert || sla.level === 'danger') {
                alertClass = 'row-alert-danger';
            } else if ((!item.staff && item.status !== 'cancelled') || sla.level === 'warning') {
                alertClass = 'row-alert-warning';
            }

            const isLocked = item.status === 'cancelled' ? 'row-locked' : '';

            let serviceCellHtml = '';
            let datetimeCellHtml = '';

            if (item.category === 'Hotel') {
                serviceCellHtml = `
                    <div style="font-weight: 500; color: var(--text-main);">${escapeBookingText(item.serviceName)}</div>
                    <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                        ${[escapeBookingText(item.roomCode), item.billableDays ? `${escapeBookingText(item.billableDays)} ngày tính phí` : '', escapeBookingText(item.dietPlan)].filter(Boolean).join(' • ')}
                    </div>
                `;
                datetimeCellHtml = `
                    <div style="font-weight: 600; color: var(--text-main);">${item.checkInDate ? `${escapeBookingText(item.checkInDate)} ➔ ${escapeBookingText(item.checkOutDate)}` : escapeBookingText(item.date)}</div>
                    <div style="font-size: 11.5px; color: var(--text-muted);">${item.billableDays ? `${escapeBookingText(item.billableDays)} ngày tính phí · Nhận ${escapeBookingText(item.checkInTime)}` : escapeBookingText(item.time)}</div>
                `;
            } else if (item.category === 'Taxi') {
                const shortPickup = item.pickupAddress ? (item.pickupAddress.length > 22 ? item.pickupAddress.substring(0, 22) + '...' : item.pickupAddress) : 'Đón tận nơi';
                serviceCellHtml = `
                    <div style="font-weight: 500; color: var(--text-main);">${escapeBookingText(item.serviceName)}</div>
                    <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                        ${escapeBookingText(shortPickup)}${item.dropoffAddress ? ` ➔ ${escapeBookingText(item.dropoffAddress)}` : ''}${item.distanceKm ? ` (${escapeBookingText(item.distanceKm)} km)` : ''}
                    </div>
                `;
                datetimeCellHtml = `
                    <div style="font-weight: 600; color: var(--text-main);">${escapeBookingText(item.time)}</div>
                    <div style="font-size: 11.5px; color: var(--text-muted);">${escapeBookingText(item.date)} • ${escapeBookingText(item.tripType || 'Chưa cập nhật')}</div>
                `;
            } else {
                serviceCellHtml = `
                    <div style="font-weight: 500; color: var(--text-main);">${escapeBookingText(item.serviceName)}</div>
                    ${item.styleType ? `<div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">${escapeBookingText(item.styleType)}</div>` : `<div style="font-size: 12px; color: var(--text-muted);">${escapeBookingText(item.duration)}</div>`}
                `;
                datetimeCellHtml = `
                    <div style="font-weight: 600; color: var(--text-main);">${escapeBookingText(item.time)}</div>
                    <div style="font-size: 11.5px; color: var(--text-muted);">${escapeBookingText(item.date)}</div>
                `;
            }

            const staffDisplay = item.requestedStaffId&&['pending','awaiting_customer'].includes(item.staffConfirmationStatus)
                ? '<span style="color:var(--text-muted)">Chưa phân công</span>' : item.staff
                ? `<span style="font-weight: 500; color: var(--text-main);">${escapeBookingText(item.staff)}</span>`
                : `<button type="button" class="btn-table-action-inline btn-assign-staff-inline" data-booking-id="${escapeBookingText(item.id)}" style="color: #B45309; background: none; border: none; font-weight: 600; cursor: pointer; text-decoration: underline; font-size: 12px; padding: 0;">Điều phối</button>`;

            const alertBadgeHtml = getAlertBadge(item);

            return `
                <tr class="service-table-row ${alertClass} ${isLocked}" data-booking-id="${escapeBookingText(item.id)}">
                    <td class="alert-border-cell" style="width: 100px; min-width: 100px; font-weight: 600;">
                        <a href="javascript:void(0)" class="user-name-link btn-view-booking-detail admin-table-code" title="${escapeBookingText(item.id)}" data-booking-id="${escapeBookingText(item.id)}">${escapeBookingText(item.id)}</a>
                    </td>
                    <td style="min-width: 130px;">
                        ${datetimeCellHtml}
                    </td>
                    <td style="min-width: 140px;">
                        <div style="font-weight: 600; color: var(--text-main);">${escapeBookingText(item.customerName)}</div>
                        <div style="font-size: 11.5px; color: var(--text-muted);">${escapeBookingText(item.phone)}</div>
                    </td>
                    <td style="min-width: 140px;">
                        <div style="font-weight: 600; color: var(--text-heading);">${escapeBookingText(item.petName)}</div>
                        <div style="font-size: 11.5px; color: var(--text-muted);">${escapeBookingText(item.petBreed || 'Chó')} • ${escapeBookingText(item.petWeight)}</div>
                    </td>
                    <td style="min-width: 180px;">
                        ${serviceCellHtml}
                    </td>
                    <td style="min-width: 120px; text-align: left;">
                        ${staffDisplay}
                    </td>
                    <td style="min-width: 100px; text-align: right; font-weight: 600; color: var(--text-heading);">
                        ${formatCurrency(item.total || item.price || 0)}
                    </td>
                    <td style="min-width: 110px; text-align: center;">
                        <span class="admin-badge ${item.paymentBadgeClass || (item.paymentStatus === 'Đã thanh toán' ? 'badge-success' : 'badge-warning')}">${escapeBookingText(item.paymentStatus || 'Chưa thu')}</span>
                    </td>
                    <td style="min-width: 110px; text-align: center;">
                        ${getStatusBadge(item.status)}
                    </td>
                    <td style="min-width: 130px; text-align: left;">
                        ${alertBadgeHtml}
                    </td>
                    <td style="width: 70px; min-width: 70px; text-align: center; padding: 8px 10px;">
                        <button type="button" class="btn-booking-action-more" data-booking-id="${escapeBookingText(item.id)}" title="Thao tác">•••</button>
                    </td>
                </tr>
            `;
        }).join('');

        renderBookingsPagination(totalPages);
    }

    function renderBookingsPagination(totalPages) {
        const pagContainer = document.getElementById('servicesPagination');
        if (!pagContainer) return;

        if (totalPages === 0) {
            pagContainer.style.display = 'none';
            pagContainer.innerHTML = '';
            return;
        }

        pagContainer.style.display = 'flex';
        let html = '';

        const prevDisabled = currentBookingPage === 1 ? 'disabled' : '';
        html += `<button type="button" class="btn-pagination ${prevDisabled}" data-page="prev" title="Trang trước" ${prevDisabled ? 'disabled' : ''}>&lt;</button>`;

        for (let p = Math.max(1,currentBookingPage-2); p <= Math.min(totalPages,currentBookingPage+2); p++) {
            const activeClass = p === currentBookingPage ? 'active' : '';
            html += `<button type="button" class="btn-pagination ${activeClass}" data-page="${p}">${p}</button>`;
        }

        const nextDisabled = currentBookingPage === totalPages ? 'disabled' : '';
        html += `<button type="button" class="btn-pagination ${nextDisabled}" data-page="next" title="Trang sau" ${nextDisabled ? 'disabled' : ''}>&gt;</button>`;

        pagContainer.innerHTML = html;

        pagContainer.querySelectorAll('.btn-pagination').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.disabled || btn.classList.contains('disabled')) return;
                const pageAction = btn.getAttribute('data-page');
                if (pageAction === 'prev') {
                    if (currentBookingPage > 1) {
                        currentBookingPage--;
                        renderBookingsTable();
                    }
                } else if (pageAction === 'next') {
                    if (currentBookingPage < totalPages) {
                        currentBookingPage++;
                        renderBookingsTable();
                    }
                } else {
                    const targetP = parseInt(pageAction, 10);
                    if (targetP && targetP !== currentBookingPage) {
                        currentBookingPage = targetP;
                        renderBookingsTable();
                    }
                }
            });
        });
    }

    function clearBookingSearchAndFilters() {
        currentSearchTerm = '';
        currentFilterCategory = 'ALL';
        currentFilterStatus = 'ALL';
        currentFilterStaff = 'ALL';
        isTodayFilterActive = false;
        isUpcomingFilterActive = false;
        syncBookingKpis();
        isAllergyFilterActive = false;
        isSlaFilterActive = false;
        currentBookingPage = 1;

        const searchInput = document.getElementById('serviceSearchInput');
        if (searchInput) searchInput.value = '';

        const selectCategory = document.getElementById('serviceFilterCategory');
        if (selectCategory) selectCategory.value = 'ALL';

        const selectStatus = document.getElementById('serviceFilterStatus');
        if (selectStatus) selectStatus.value = 'ALL';

        const selectStaff = document.getElementById('serviceFilterStaff');
        if (selectStaff) selectStaff.value = 'ALL';

        const btnUpcoming = document.getElementById('btnToggleUpcomingOnly');
        if (btnUpcoming) btnUpcoming.classList.remove('active');

        const btnAllergy = document.getElementById('btnToggleAllergyOnly');
        if (btnAllergy) btnAllergy.classList.remove('active');

        const btnSla = document.getElementById('btnToggleSlaOverdue');
        if (btnSla) btnSla.classList.remove('active');

        document.querySelectorAll('.kpi-card-clickable').forEach(c => c.classList.remove('active'));
        syncBookingKpis();

        const btnServiceClearFilters = document.getElementById('btnServiceClearFilters');
        if (btnServiceClearFilters) btnServiceClearFilters.style.display = 'none';

        const btnToolbarReset = document.getElementById('btnToolbarResetFilters');
        if (btnToolbarReset) btnToolbarReset.style.display = 'none';

        renderBookingsTable();
        PawpalServices.showToast('Đã xóa bộ lọc và hiển thị lại toàn bộ danh sách lịch hẹn.', 'info');
    }

    // Modal tạo lịch hẹn mới, điều phối KTV, tiếp nhận an toàn...
    function initBookingsSubtab() {
        const surchargeModal=document.getElementById('modalAddSurcharge');
        if(surchargeModal&&!surchargeModal.dataset.mediaCloseBound){
            surchargeModal.dataset.mediaCloseBound='true';
            new MutationObserver(()=>{if(!surchargeModal.classList.contains('active')){adjustmentGeneration++;adjustmentMediaEditor?.close();}}).observe(surchargeModal,{attributes:true,attributeFilter:['class']});
        }
        const handoverModal=document.getElementById('modalCompleteBooking');
        if(handoverModal&&!handoverModal.dataset.mediaCloseBound){
            handoverModal.dataset.mediaCloseBound='true';
            new MutationObserver(() => {
                if (handoverModal.classList.contains('active')) return;
                handoverGeneration++;
                if (!handoverSaving) handoverMediaEditor?.close();
            }).observe(handoverModal, {attributes: true, attributeFilter: ['class']});
        }
        const intakeModal=document.getElementById('modalEditIntakeInfo');
        if(intakeModal&&!intakeModal.dataset.mediaCloseBound){
            intakeModal.dataset.mediaCloseBound='true';
            new MutationObserver(()=>{if(!intakeModal.classList.contains('active')){intakeMediaGeneration++;intakeMediaEditor?.close();}}).observe(intakeModal,{attributes:true,attributeFilter:['class']});
        }
        globalBookingActionDropdown = document.getElementById('globalBookingActionDropdown');
        if (!globalBookingActionDropdown) {
            globalBookingActionDropdown = document.createElement('div');
            globalBookingActionDropdown.id = 'globalBookingActionDropdown';
            globalBookingActionDropdown.className = 'action-dropdown-menu';
            document.body.appendChild(globalBookingActionDropdown);
        }

        globalBookingActionDropdown.addEventListener('click', async (e) => {
            const item = e.target.closest('.dropdown-item');
            if (!item) return;
            e.stopPropagation();

            const action = item.getAttribute('data-action');
            const bookingId = globalBookingActionDropdown.getAttribute('data-booking-id');
            closeBookingGlobalDropdown();

            if (!bookingId) return;

            if (action === 'view-detail') {
                if (PawpalServices.openBookingDetail) PawpalServices.openBookingDetail(bookingId);
            } else if (action === 'confirm-booking') {
                await updateBookingStatus(bookingId, 'confirmed');
            } else if (action === 'check-in-booking') {
                await updateBookingStatus(bookingId, 'checked_in');
            } else if (action === 'intake-safety') {
                openIntakeModal(bookingId, 'intake');
            } else if (action === 'change-staff') {
                openChangeStaffModal(bookingId);
            } else if (action === 'add-surcharge') {
                openSurchargeModal(bookingId);
            } else if (action === 'complete-booking') {
                openCompleteBookingModal(bookingId);
            } else if (action === 'cancel-booking') {
                openCancelModal(bookingId);
            } else if (action === 'escalate-complaint') {
                escalateBookingToComplaint(bookingId);
            }
        });

        document.addEventListener('click', (e) => {
            const moreBtn = e.target.closest('.btn-booking-action-more');
            if (moreBtn) {
                e.stopPropagation();
                toggleBookingGlobalDropdown(moreBtn);
                return;
            }

            if (!e.target.closest('#globalBookingActionDropdown')) {
                closeBookingGlobalDropdown();
            }
        });

        window.addEventListener('resize', closeBookingGlobalDropdown);
        const scrollBox = document.querySelector('.table-responsive-wrapper');
        if (scrollBox) scrollBox.addEventListener('scroll', closeBookingGlobalDropdown);

        const searchInput = document.getElementById('serviceSearchInput');
        let serviceSearchTimer = null;
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                clearTimeout(serviceSearchTimer);
                serviceSearchTimer = setTimeout(() => {
                    currentSearchTerm = searchInput.value.trim().replace(/\s+/g,' ').trim();
                    currentBookingPage = 1;
                    renderBookingsTable();
                }, 300);
            });
        }

        const btnToolbarReset = document.getElementById('btnToolbarResetFilters');
        if (btnToolbarReset) {
            btnToolbarReset.addEventListener('click', () => {
                if (searchInput) searchInput.value = '';
                currentSearchTerm = '';
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const selectCategory = document.getElementById('serviceFilterCategory');
        if (selectCategory) {
            selectCategory.addEventListener('change', () => {
                currentFilterCategory = selectCategory.value;
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const selectStatus = document.getElementById('serviceFilterStatus');
        if (selectStatus) {
            selectStatus.addEventListener('change', () => {
                currentFilterStatus = selectStatus.value;
                isUpcomingFilterActive=false;document.getElementById('btnToggleUpcomingOnly')?.classList.remove('active');syncBookingKpis();
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        document.getElementById('serviceFilterDay')?.addEventListener('change',event=>{isTodayFilterActive=event.target.value==='TODAY';isUpcomingFilterActive=false;document.getElementById('btnToggleUpcomingOnly')?.classList.remove('active');syncBookingKpis();currentBookingPage=1;renderBookingsTable();});
        const selectStaff = document.getElementById('serviceFilterStaff');
        if (selectStaff) {
            selectStaff.addEventListener('change', () => {
                currentFilterStaff = selectStaff.value;
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const btnUpcoming = document.getElementById('btnToggleUpcomingOnly');
        if (btnUpcoming) {
            btnUpcoming.addEventListener('click', () => {
                isUpcomingFilterActive = !isUpcomingFilterActive;if(isUpcomingFilterActive){isTodayFilterActive=false;currentFilterStatus='ALL';if(selectStatus)selectStatus.value='ALL';}syncBookingKpis();
                btnUpcoming.classList.toggle('active', isUpcomingFilterActive);
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const btnAllergy = document.getElementById('btnToggleAllergyOnly');
        if (btnAllergy) {
            btnAllergy.addEventListener('click', () => {
                isAllergyFilterActive = !isAllergyFilterActive;
                btnAllergy.classList.toggle('active', isAllergyFilterActive);
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const btnSla = document.getElementById('btnToggleSlaOverdue');
        if (btnSla) {
            btnSla.addEventListener('click', () => {
                isSlaFilterActive = !isSlaFilterActive;
                btnSla.classList.toggle('active', isSlaFilterActive);
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        const btnServiceClearFilters = document.getElementById('btnServiceClearFilters');
        if (btnServiceClearFilters) {
            btnServiceClearFilters.addEventListener('click', clearBookingSearchAndFilters);
        }

        // Bắt sự kiện click thẻ KPI
        document.querySelectorAll('.kpi-card-clickable').forEach(card => {
            card.addEventListener('click', () => {
                const kpiVal = card.getAttribute('data-kpi-filter');
                isTodayFilterActive=kpiVal!=='upcoming';
                document.querySelectorAll('.kpi-card-clickable').forEach(c => c.classList.remove('active'));
                card.classList.add('active');

                if (kpiVal === 'ALL') {
                    currentFilterStatus = 'ALL';
                    isUpcomingFilterActive = false;
                } else if (kpiVal === 'upcoming') {
                    currentFilterStatus = 'ALL';
                    isUpcomingFilterActive = true;
                } else {
                    currentFilterStatus = kpiVal;
                    isUpcomingFilterActive = false;
                }

                if (selectStatus) selectStatus.value = currentFilterStatus;
                syncBookingKpis();
                if (btnUpcoming) btnUpcoming.classList.toggle('active', isUpcomingFilterActive);
                currentBookingPage = 1;
                renderBookingsTable();
            });
        });

        // Nút lọc nhanh lịch sắp tới 60 phút trên strip banner
        const btnFilterUpcomingQuick = document.getElementById('btnFilterUpcomingQuick');
        if (btnFilterUpcomingQuick) {
            btnFilterUpcomingQuick.addEventListener('click', () => {
                currentFilterStatus = 'ALL';
                isTodayFilterActive=false;
                isUpcomingFilterActive = true;syncBookingKpis();
                if (selectStatus) selectStatus.value = 'ALL';
                if (btnUpcoming) btnUpcoming.classList.add('active');
                document.querySelectorAll('.kpi-card-clickable').forEach(c => {
                    c.classList.toggle('active', c.getAttribute('data-kpi-filter') === 'upcoming');
                });
                currentBookingPage = 1;
                renderBookingsTable();
            });
        }

        // Bắt sự kiện xem chi tiết lịch hẹn từ bảng
        document.addEventListener('click', (e) => {
            const btnDetail = e.target.closest('.btn-view-booking-detail');
            if (btnDetail) {
                const bkgId = btnDetail.getAttribute('data-booking-id');
                if (bkgId && PawpalServices.openBookingDetail) {
                    PawpalServices.openBookingDetail(bkgId);
                }
            }

            const btnAssign = e.target.closest('.btn-assign-staff-inline');
            if (btnAssign) {
                const bkgId = btnAssign.getAttribute('data-booking-id');
                if (bkgId) openChangeStaffModal(bkgId);
            }
        });

        // Xuất file CSV báo cáo lịch hẹn
        const btnExport = document.getElementById('btnExportServiceReport');
        if (btnExport) {
            btnExport.addEventListener('click', async event => {
                const bookingsData = PawpalServices.state?.bookingsData || [];
                const headers = ['Mã lịch hẹn', 'Thời gian', 'Ngày', 'Khách hàng', 'Số điện thoại', 'Thú cưng', 'Dịch vụ', 'Kỹ thuật viên', 'Tổng tiền', 'Thanh toán', 'Trạng thái'];
                if(PawpalServices.state.loadError||!PawpalServices.state.isLoaded){PawpalServices.showToast('Chưa tải xong dữ liệu để xuất.','warning');return;}
                const button=event.currentTarget;button.disabled=true;
                let rows;try{rows=PawpalServices.state.serverBookingPagination?await PawpalServices.exportFilteredBookings({query:currentSearchTerm,category:currentFilterCategory,status:currentFilterStatus,staff:currentFilterStaff,today:isTodayFilterActive,upcoming:isUpcomingFilterActive,allergy:isAllergyFilterActive,sla:isSlaFilterActive}):exportBookings.map(b=>[b.id,b.time,b.date,b.customerName,b.phone,b.petName,b.serviceName,b.staff||'Chưa phân công',b.total??0,b.paymentStatus||'Chưa thu',PawpalServices.getStatusBadge(b.status).replace(/<[^>]*>/g,'')]);}catch(error){PawpalServices.showToast('Không thể tải dữ liệu xuất file.','warning');return;}finally{button.disabled=false;}
                const cell=value=>{let text=String(value??'');if(/^[=+\-@\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
                const csvContent='\uFEFF'+[headers,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                const now = new Date();
                const dateStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
                link.setAttribute('href', url);
                link.setAttribute('download', `bao_cao_lich_hen_pawpal_${dateStr}.csv`);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
                PawpalServices.showToast('Đã xuất thành công báo cáo lịch hẹn sang file CSV!');
            });
        }

        // Setup các modal phụ trợ
        setupBookingModals();
    }

    const pendingStatusUpdates = new Set();
    async function updateBookingStatus(bookingId, newStatus, reason = '') {
        if (pendingStatusUpdates.has(bookingId)) return false;
        pendingStatusUpdates.add(bookingId);
        try {
            const client = window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
            const booking = (PawpalServices.state?.bookingsData || []).find(b => b.id === bookingId || b.dbId === bookingId);
            if (!booking) throw new Error('Không tìm thấy lịch hẹn; vui lòng tải lại trang.');
            if(newStatus==='confirmed'&&booking.requestedStaffId&&['pending','awaiting_customer'].includes(booking.staffConfirmationStatus)){openChangeStaffModal(booking.id);return false;}
            let rpcSuccess = false;
            if (client && booking.dbId) {
                try {
                    const {data,error}=await client.rpc('update_admin_service_booking',{p_id:booking.dbId,p_expected_updated_at:booking.updatedAt,p_action:'status',p_value:newStatus,p_reason:reason.trim()});
                    if(!error && data === booking.dbId) rpcSuccess = true;
                } catch (_) {}
                if (!rpcSuccess) {
                    try {
                        const statusMap = { confirmed:'da_xac_nhan',checked_in:'da_check_in',no_show:'vang_mat',cancelled:'da_huy' };
                        const dbStatus = statusMap[newStatus] || newStatus;
                        const updatePayload = {
                            appointment_status: dbStatus,
                            updated_at: new Date().toISOString()
                        };
                        if (newStatus === 'checked_in') updatePayload.check_in_time = new Date().toISOString();
                        const {error: directErr} = await client.from('appointment').update(updatePayload).eq('id', booking.dbId);
                        if (!directErr) {
                            rpcSuccess = true;
                        } else {
                            updatePayload.appointment_status = newStatus;
                            const res2 = await client.from('appointment').update(updatePayload).eq('id', booking.dbId);
                            if (!res2.error) rpcSuccess = true;
                        }
                    } catch (_) {}
                }
            }
            booking.status = newStatus;
            booking.rawStatus = newStatus === 'checked_in' ? 'da_check_in' : (newStatus === 'cancelled' ? 'da_huy' : newStatus);
            try {
                const localBookings = JSON.parse(localStorage.getItem('pawpal_bookings') || '[]');
                const idx = localBookings.findIndex(b => String(b.id || b._id || b.appointment_code) === String(booking.id || booking.dbId));
                if (idx !== -1) {
                    localBookings[idx].status = newStatus === 'checked_in' ? 'da_tiep_nhan' : (newStatus === 'cancelled' ? 'cancelled' : newStatus);
                    localBookings[idx].appointment_status = localBookings[idx].status;
                    localStorage.setItem('pawpal_bookings', JSON.stringify(localBookings));
                }
            } catch (_) {}
            renderBookingsTable(); updateKPIs(); renderUpcomingBar();
            if (PawpalServices.state.selectedBookingId === booking.id) PawpalServices.subtabs.detail?.renderBookingDetail?.(booking.id);

            try {
                await PawpalServices.loadServicesData({force:true,forceStaff:false,prefetch:false});
                if (booking.dbId) await PawpalServices.ensureBooking(booking.dbId,{force:true});
            } catch (_) {}
            renderBookingsTable(); updateKPIs(); renderUpcomingBar();
            if (PawpalServices.state.selectedBookingId === booking.id) PawpalServices.subtabs.detail?.renderBookingDetail?.(booking.id);
            const labels = { confirmed:'Đã xác nhận',checked_in:'Đã tiếp nhận',no_show:'Vắng mặt',cancelled:'Đã hủy' };
            PawpalServices.showToast(`Đã lưu trạng thái ${labels[newStatus]} cho lịch hẹn ${booking.id}.`);
            return true;
        } catch (err) {
            PawpalServices.showToast('Không thể đổi trạng thái lịch hẹn: ' + PawpalServices.errorMessage(err), 'danger');
            return false;
        } finally { pendingStatusUpdates.delete(bookingId); }
    }

    function checkIntakeWeightDiscrepancy(origWeight) {
        const weightInput = document.getElementById('intakePetWeightInput');
        const alertBox = document.getElementById('intakeWeightAlertBox');
        const alertText = document.getElementById('intakeWeightAlertText');
        if (!weightInput || !alertBox || !alertText) return;
        if (origWeight == null || !Number.isFinite(origWeight)) {
            alertBox.style.display = 'none';
            return;
        }

        const currentWeight = parseFloat(weightInput.value) || origWeight;
        const diff = Math.round((currentWeight - origWeight) * 10) / 10;

        if (diff >= 0.5) {
            alertBox.style.display = 'block';
            alertText.textContent = `Bé vượt ${diff} kg so với đăng ký (${origWeight} kg ➔ ${currentWeight} kg), chênh lệch phân khúc cân nặng!`;
        } else if (diff <= -0.5) {
            alertBox.style.display = 'block';
            alertText.textContent = `Bé nhẹ hơn ${Math.abs(diff)} kg so với đăng ký (${origWeight} kg ➔ ${currentWeight} kg).`;
        } else {
            alertBox.style.display = 'none';
        }
    }

    function openIntakeModal(bookingId, mode = 'intake') {
        if(intakeSaving)return;
        const modal = document.getElementById('modalEditIntakeInfo') || document.getElementById('modalIntakeSafety');
        if (!modal) return;

        clearModalErrors(modal);

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
        if(!booking)return;
        modal.setAttribute('data-booking-id', bookingId);

        const modeHidden = document.getElementById('intakeModalMode');
        if (modeHidden) modeHidden.value = mode;

        const titleEl = document.getElementById('intakeModalTitle');
        const submitBtn = document.getElementById('intakeModalSubmitBtn') || document.getElementById('btnSubmitIntakeRecord');
        const summaryEl = document.getElementById('intakePetSummary');

        if (titleEl) {
            titleEl.textContent = mode === 'edit' ? 'Biên bản tiếp nhận bé và kiểm tra an toàn' : 'Tiếp nhận bé và kiểm tra an toàn';
        }
        if (submitBtn) {
            submitBtn.textContent = mode === 'edit' ? 'Lưu biên bản tiếp nhận' : 'Xác nhận tiếp nhận và bắt đầu ca';
        }

        if (summaryEl && booking) {
            summaryEl.textContent = `Mã ca: ${booking.id} • Bé: ${booking.petName || 'Bé cưng'} • Chủ nuôi: ${booking.customerName || 'Khách hàng'}`;
        }

        // Nạp danh sách KTV vào select
        const staffSelect = document.getElementById('intakeStaffSelect');
        if (staffSelect) {
            const generation=crypto.randomUUID();modal.dataset.intakeStaffLoad=generation;
            modal.intakeStaffCandidates=[];staffSelect.replaceChildren(new Option('Đang tải KTV đủ điều kiện…',''));staffSelect.disabled=true;
            if(submitBtn)submitBtn.disabled=true;
            import('/scripts/shared/intake-staff-picker.mjs?v=20261126_intake_validation').then(({loadIntakeStaffPicker})=>{
                if(modal.dataset.intakeStaffLoad!==generation)return;
                return loadIntakeStaffPicker({db:window.getSupabaseClient(),bookingId:booking.dbId,modal,select:staffSelect,submit:submitBtn});
            }).catch(()=>{
                if(modal.dataset.intakeStaffLoad!==generation)return;
                if(submitBtn)submitBtn.disabled=false;
                modalError(modal,'Không tải được danh sách KTV. Đóng và mở lại biên bản để thử lại.');
            });
        }

        // Cân nặng ban đầu & Cân nặng thực tế
        const rawOrigWeight = booking ? (parseFloat(booking.originalWeight) || parseFloat(booking.petWeight) || null) : null;
        const origWeightVal = Number.isFinite(rawOrigWeight) && rawOrigWeight > 0 ? rawOrigWeight : null;
        const origWeightLabel = document.getElementById('intakeOriginalWeightLabel');
        if (origWeightLabel) {
            origWeightLabel.textContent = origWeightVal !== null ? `(Đăng ký: ${origWeightVal} kg)` : '(Đăng ký: Chưa ghi nhận)';
        }

        const weightInput = document.getElementById('intakePetWeightInput');
        if (weightInput) {
            weightInput.value = booking?.intakeRecord?.actualWeight || origWeightVal || '';
            weightInput.oninput = () => checkIntakeWeightDiscrepancy(origWeightVal);
        }

        if (origWeightVal !== null) {
            checkIntakeWeightDiscrepancy(origWeightVal);
        }

        // Nạp dữ liệu checklist ngoại quan
        const intake = booking?.intakeRecord || {};
        const customerConfirmation=document.getElementById('intakeCustomerConfirmed');if(customerConfirmation)customerConfirmation.checked=false;
        const hasIntakeRecord = Boolean(booking?.intakeRecord && (intake.skinCoat || intake.eyesEars || intake.wounds || intake.temperament));
        const setCheck = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

        setCheck('checkSkinNormal', intake.skinCoat ? (intake.skinCoat.includes('Sạch sẽ') || intake.skinCoat.includes('sạch sẽ')) : false);
        setCheck('checkSkinFleas', intake.skinCoat ? intake.skinCoat.includes('ve rận') : false);
        setCheck('checkSkinFungus', intake.skinCoat ? intake.skinCoat.includes('nấm') : false);
        setCheck('checkSkinMatted', intake.skinCoat ? intake.skinCoat.includes('rối') : false);

        setCheck('checkEyesEarsNormal', intake.eyesEars ? (intake.eyesEars.includes('bình thường') || intake.eyesEars.includes('Bình thường')) : false);
        setCheck('checkEyesDischarge', intake.eyesEars ? (intake.eyesEars.includes('ghèn') || intake.eyesEars.includes('Đỏ mắt')) : false);
        setCheck('checkEarsInfection', intake.eyesEars ? (intake.eyesEars.includes('viêm tai') || intake.eyesEars.includes('Sáp tai')) : false);
        setCheck('checkNoseRunny', intake.eyesEars ? intake.eyesEars.includes('mũi') : false);

        const hasWounds = intake.wounds && !intake.wounds.includes('Không có');
        setCheck('checkWoundNone', hasIntakeRecord && !hasWounds);
        setCheck('checkWoundExisting', hasWounds);

        const woundNote = document.getElementById('intakeExistingWoundNote');
        if (woundNote) woundNote.value = intake.woundNote || '';

        const tempRadios = document.querySelectorAll('input[name="intakeTemperamentRadio"]');
        tempRadios.forEach(r => {
            r.checked = Boolean(intake.temperament && r.value === intake.temperament);
        });

        const belongingsInput = document.getElementById('intakeBelongingsInput');
        if (belongingsInput) belongingsInput.value = intake.belongingsNote || '';
        document.querySelectorAll('.check-belonging-item').forEach(cb => {
            cb.checked = intake.belongings ? intake.belongings.includes(cb.value) : false;
        });

        // Bằng chứng ảnh
        const generation=++intakeMediaGeneration;
        modal.dataset.mediaRecordId=crypto.randomUUID();
        intakeMediaReady=intakeMediaReady.catch(()=>{}).then(async()=>{
            intakeMediaEditor?.close();intakeMediaEditor=null;
            const {createIntakeMediaEditor}=await import('/scripts/shared/intake-media.mjs');
            if(generation!==intakeMediaGeneration)return;
            const root=document.getElementById('intakeProofPreviewList');root.replaceChildren();
            intakeMediaEditor=createIntakeMediaEditor({root,db:window.getSupabaseClient()});
            await intakeMediaEditor.reset({appointment:booking.dbId,record:modal.dataset.mediaRecordId});
        });
        void intakeMediaReady.catch(()=>modalError(modal,'Không tải đủ ảnh tiếp nhận. Đóng và mở lại biên bản trước khi lưu.'));

        modal.classList.add('active');
    }

    function openChangeStaffModal(bookingId) {
        const modal = document.getElementById('modalChangeStaff');
        if (!modal) return;

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
        if(!booking)return;
        modal.setAttribute('data-booking-id', bookingId);
        modal.dataset.staffMode='assignment';
        modal.querySelector('.modal-title-clean').textContent='Điều phối kỹ thuật viên phụ trách';
        document.getElementById('changeStaffCurrentLabel').textContent='Kỹ thuật viên hiện tại';
        document.getElementById('btnSubmitChangeStaff').textContent='Xác nhận điều chuyển KTV';
        document.querySelector('input[name="changeStaffScope"]').closest('.form-group-item').hidden=['pending','confirmed','cho_xac_nhan','da_xac_nhan'].includes(booking.status);
        clearModalErrors(modal);
        const currentStaffName = booking.staff || 'Chưa phân công';

        // Meta thông tin ca
        const metaEl = document.getElementById('changeStaffBookingMeta');
        if (metaEl) {
            metaEl.textContent = `${booking.petName || 'Bé cưng'} · ${booking.time || ''} ${booking.date || ''}`;
        }

        const currentNameEl = document.getElementById('changeStaffCurrentName');
        if (currentNameEl) {
            currentNameEl.textContent = currentStaffName;
        }

        // Nạp danh sách KTV mới vào select (loại trừ KTV hiện tại)
        const staffSelect = document.getElementById('changeStaffSelect');
        if (staffSelect) {
            let staffList = PawpalServices.state?.liveStaffList || [];
            const populateOptions = (list) => {
                staffSelect.innerHTML = '<option value="">-- Chọn KTV mới --</option>';
                list.forEach(s => {
                    if (s.id !== booking.staffId && !s.service_locked && s.employment_status!=='inactive') {
                        const opt = document.createElement('option');
                        opt.value = s.id;
                        opt.textContent = s.full_name;
                        staffSelect.appendChild(opt);
                    }
                });
                staffSelect.disabled=staffSelect.options.length===1;
                document.getElementById('btnSubmitChangeStaff').disabled=staffSelect.disabled;
                PawpalServices.enhanceEntitySelects?.();
            };
            if (!staffList.length || ['pending','confirmed','cho_xac_nhan','da_xac_nhan'].includes(booking.status)) {
                populateOptions([]);
                const client=window.getSupabaseClient?.()||window.SupabaseClient;
                const scheduledOnly=['pending','confirmed','cho_xac_nhan','da_xac_nhan'].includes(booking.status);
                client.rpc(scheduledOnly?'admin_service_booking_staff_choices':'admin_service_staff_candidates',scheduledOnly?{p_id:booking.dbId}:undefined).then(async({data,error})=>{
                    if(error)throw error;
                    if(modal.getAttribute('data-booking-id')!==bookingId||!modal.classList.contains('active'))return;
                    PawpalServices.state.liveStaffList||=[];
                    for(const person of data||[]){const index=PawpalServices.state.liveStaffList.findIndex(old=>old.id===person.id);if(index<0)PawpalServices.state.liveStaffList.push(person);else PawpalServices.state.liveStaffList[index]=person;}populateOptions(data||[]);
                    if(!data?.length){
                        modalError(modal,'Chưa có kỹ thuật viên đủ điều kiện và còn trống trong toàn bộ giờ hẹn.');
                        if(scheduledOnly){
                            const {data:reasons,error:reasonError}=await client.rpc('admin_service_booking_staff_diagnostics',{p_id:booking.dbId});
                            if(modal.getAttribute('data-booking-id')!==bookingId||!modal.classList.contains('active'))return;
                            if(!reasonError)modalError(modal,reasons?.length?reasons.map(row=>row.staff_name+': '+row.reason).join('\n'):'Chưa có ca được phân bao phủ toàn bộ giờ hẹn. Kiểm tra ngày, giờ và khoảng nghỉ trong Nhân sự.');
                            const summary=modal.querySelector('[data-service-summary-error]');if(summary)summary.style.whiteSpace='pre-line';
                        }
                    }
                }).catch(error=>{if(modal.classList.contains('active')&&modal.getAttribute('data-booking-id')===bookingId)modalError(modal,PawpalServices.errorMessage(error));});
            } else {
                populateOptions(staffList);
            }
        }

        // Reset lý do
        const reasonInp = document.getElementById('changeStaffReasonSelect');
        if (reasonInp) reasonInp.value = '';

        const hintEl = document.getElementById('changeStaffWorkloadHint');
        if (hintEl) hintEl.style.display = 'none';

        modal.classList.add('active');
    }

    function openSurchargeModal(bookingId) {
        if(adjustmentSaving)return;
        const modal = document.getElementById('modalAddSurcharge');
        if (!modal) return;

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
        if(!booking)return;

        const metaEl = document.getElementById('surchargeBookingMeta');
        if (metaEl) {
            if (booking) {
                metaEl.textContent = `Mã ca: ${booking.id} • Bé: ${booking.petName || 'Bé cưng'} • KTV phụ trách: ${booking.staff || 'Chưa phân công'}`;
            } else {
                metaEl.textContent = `Mã ca: ${bookingId}`;
            }
        }

        const form = document.getElementById('formAddSurcharge');
        if (form) form.reset();

        const presetSelect = document.getElementById('surchargePresetSelect');
        if (presetSelect) presetSelect.value = 'CUSTOM';

        const commissionEarnedEl = document.getElementById('surchargeCommissionEarned');
        if (commissionEarnedEl) commissionEarnedEl.textContent = '0 đ';

        const previewList = document.getElementById('surchargeProofPreviewList');
        if (previewList) previewList.innerHTML = '';
        const generation=++adjustmentGeneration;modal.dataset.mediaAdjustmentId=crypto.randomUUID();
        adjustmentMediaReady=adjustmentMediaReady.catch(()=>{}).then(async()=>{
            adjustmentMediaEditor?.close();adjustmentMediaEditor=null;
            const {createAdjustmentMediaEditor}=await import('/scripts/shared/adjustment-media.mjs');if(generation!==adjustmentGeneration)return;
            const root=document.getElementById('surchargeProofPreviewList');root.replaceChildren();
            adjustmentMediaEditor=createAdjustmentMediaEditor({root,db:window.getSupabaseClient()});
            await adjustmentMediaEditor.reset({appointment:booking.dbId,record:modal.dataset.mediaAdjustmentId,loadExisting:false});
        });
        void adjustmentMediaReady.catch(()=>PawpalServices.showToast('Không mở được phần ảnh phụ phí. Đóng và mở lại biểu mẫu.','danger'));

        modal.setAttribute('data-booking-id', bookingId);
        modal.classList.add('active');
    }

    function calculateCompleteTotal(booking) {
        const finalTotal=Number(booking?.total||0);
        const formatCurrency=PawpalServices.formatCurrency;
        const discount=document.getElementById('completePriceDiscount');
        const total=document.getElementById('completePriceTotal');
        const points=document.getElementById('completeEarnedPointsText');
        if(discount) discount.textContent='—';
        if(total) total.textContent=formatCurrency(finalTotal);
        if(points) points.textContent='Chưa ghi nhận';
        return {finalTotal,totalDiscount:0,earnedPoints:0};
    }

    function openCompleteBookingModal(bookingId) {
        if(handoverSaving)return;
        const modal = document.getElementById('modalCompleteBooking');
        const handoverConfirmation=document.getElementById('handoverCustomerConfirmed');if(handoverConfirmation)handoverConfirmation.checked=false;
        if (!modal) return;

        const bookingsData = PawpalServices.state?.bookingsData || [];
        const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
        if(!booking)return;
        modal.setAttribute('data-booking-id', bookingId);

        const formatCurrency = PawpalServices.formatCurrency || (num => `${num.toLocaleString('vi-VN')} đ`);

        // Meta thông tin ca
        const metaEl = document.getElementById('completeBookingMeta');
        if (metaEl && booking) {
            metaEl.textContent = `Mã ca: ${booking.id} • Bé: ${booking.petName || 'Bé cưng'} • Chủ nuôi: ${booking.customerName || 'Khách hàng'}`;
        }

        // Tiến độ Care-Log
        const progressEl = document.getElementById('completeStepsProgressText');
        if (progressEl) {
            const logs = booking?.carelogs || booking?.careLogs || [];
            const serviceObj = (PawpalServices.state?.servicesData || []).find(s => s.id === booking?.serviceId || s.name === booking?.serviceName);
            const totalSopSteps = Array.isArray(serviceObj?.steps) ? serviceObj.steps.length : (booking?.sopSteps?.length||0);
            const doneCount = logs.length;
            if (!totalSopSteps) {progressEl.textContent=`${doneCount} lượt ghi nhật ký; chưa cấu hình quy trình.`;progressEl.style.color='var(--text-muted)';}
            else if (doneCount > 0) {
                const pct = Math.min(100, Math.round((doneCount / totalSopSteps) * 100));
                progressEl.textContent = `${doneCount}/${totalSopSteps} bước đã thực hiện (${pct}%)`;
                progressEl.style.color = doneCount >= totalSopSteps ? '#16A34A' : '#D97706';
            } else {
                progressEl.textContent = `0/${totalSopSteps} bước đã thực hiện (0%)`;
                progressEl.style.color = '#DC2626';
            }
        }

        // Tư trang đã gửi
        const belongingsDesc = document.getElementById('completeBelongingsDesc');
        if (belongingsDesc) {
            const b = booking?.intakeRecord;
            const bText = b?.belongingsNote || (Array.isArray(b?.belongings) && b.belongings.length > 0 ? b.belongings.join(', ') : '');
            belongingsDesc.textContent = bText ? `Tư trang gửi lại: ${bText}` : 'Không có đồ dùng gửi lại quầy lúc tiếp nhận.';
        }

        // Nạp các khoản chi phí
        const basePrice = booking?.price ?? booking?.basePrice ?? 0;
        const accompanyingTotal = (booking?.accompanyingServices || []).reduce((sum, item) => sum + (Number(item.price) || 0), 0);
        const surchargeTotal = (booking?.surcharges || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

        const baseEl = document.getElementById('completePriceBase');
        const accEl = document.getElementById('completePriceAccompanying');
        const addonsEl = document.getElementById('completePriceAddons');

        if (baseEl) baseEl.textContent = formatCurrency(basePrice);
        if (accEl) accEl.textContent = accompanyingTotal > 0 ? `+${formatCurrency(accompanyingTotal)}` : '+0 đ';
        if (addonsEl) addonsEl.textContent = surchargeTotal > 0 ? `+${formatCurrency(surchargeTotal)}` : '+0 đ';

        // Reset voucher và điểm
        const voucherSelect = document.getElementById('completeVoucherSelect');
        const pointsSelect = document.getElementById('completePointsSelect');
        if (voucherSelect) { voucherSelect.replaceChildren(new Option('Xử lý tại thu ngân','0')); voucherSelect.disabled=true; }
        if (pointsSelect) { pointsSelect.replaceChildren(new Option('Xử lý tại thu ngân','0')); pointsSelect.disabled=true; }
        ['completeCheckQuality','completeCheckBelongings'].forEach(id=>{const field=document.getElementById(id);if(field)field.checked=false;});
        const paidField=document.getElementById('completeCheckPaid');
        if(paidField){paidField.checked=booking?.paymentStatus==='Đã thanh toán';paidField.disabled=true;}
        const methodField=document.getElementById('completePaymentMethodSelect');
        if(methodField) methodField.disabled=true;

        calculateCompleteTotal(booking);

        if (voucherSelect) {
            voucherSelect.onchange = () => calculateCompleteTotal(booking);
        }
        if (pointsSelect) {
            pointsSelect.onchange = () => calculateCompleteTotal(booking);
        }

        // Reset ảnh thành phẩm
        const generation=++handoverGeneration;
        modal.dataset.mediaRecordId=crypto.randomUUID();
        handoverMediaReady=handoverMediaReady.catch(()=>{}).then(async()=>{
            handoverMediaEditor?.close();handoverMediaEditor=null;
            const {createHandoverMediaEditor}=await import('/scripts/shared/handover-media.mjs');
            if(generation!==handoverGeneration)return;
            const root=document.getElementById('completeProofPreviewList');root.replaceChildren();
            handoverMediaEditor=createHandoverMediaEditor({root,db:window.getSupabaseClient()});
            await handoverMediaEditor.reset({appointment:booking.dbId,record:modal.dataset.mediaRecordId});
        });
        void handoverMediaReady.catch(()=>PawpalServices.showToast('Không tải đủ ảnh bàn giao. Đóng và mở lại biên bản trước khi lưu.','danger'));

        modal.classList.add('active');
    }

    let currentCancelingBookingId = null;

    function openCancelModal(bookingId) {
        const modal = document.getElementById('modalCancelBooking');
        if (!modal) return;

        currentCancelingBookingId = bookingId;
        const codeDisplay = document.getElementById('cancelBookingCodeDisplay');
        if (codeDisplay) {
            codeDisplay.textContent = bookingId;
        }

        const reasonSelect = document.getElementById('cancelBookingReasonSelect');
        if (reasonSelect) {
            reasonSelect.value = 'Khách bận đột xuất';
        }

        const reasonDetail = document.getElementById('cancelBookingReasonDetail');
        if (reasonDetail) {
            reasonDetail.value = '';
        }

        modal.classList.add('active');
        modal.style.display = 'flex';
    }

    function escalateBookingToComplaint(bookingId) {
        const booking=(PawpalServices.state.bookingsData||[]).find(b=>b.id===bookingId||b.dbId===bookingId);
        PawpalServices.openServiceTicket(booking);
    }

    function setupBookingModals() {
        // Đóng các modal khi bấm nút Đóng, Hủy bỏ hoặc bấm ra ngoài overlay
        document.querySelectorAll('.admin-modal-overlay .modal-btn-close-text, .admin-modal-overlay [id^="btnClose"], .admin-modal-overlay [id^="btnCancel"], .admin-modal-overlay [id^="btnDismiss"]').forEach(btn => {
            btn.addEventListener('click', () => {
                const modal = btn.closest('.admin-modal-overlay');
                if (modal) modal.classList.remove('active');
            });
        });

        document.querySelectorAll('.admin-modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove('active');
                }
            });
        });

        // ====================================================================
        // MODAL 14: LỊCH TRỰC VÀ ĐIỀU PHỐI KỸ THUẬT VIÊN
        // ====================================================================
        let scheduleRequest=0;
        async function renderStaffScheduleModal(shiftFilter = 'ALL') {
            const request=++scheduleRequest,grid=document.getElementById('staffScheduleGrid');if(!grid)return;
            const date=document.getElementById('staffScheduleDate').value;
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
            const start=new Date(date+'T00:00:00+07:00'),end=new Date(+start+86400000);
            const ranges={ALL:[0,24],MORNING:[8,12],AFTERNOON:[12,17],EVENING:[17,24]},hours=ranges[shiftFilter]||ranges.ALL;
            const from=+start+hours[0]*3600000,to=+start+hours[1]*3600000;
            document.getElementById('staffScheduleTitle').textContent='Lịch trực và điều phối kỹ thuật viên ('+date.split('-').reverse().join('/')+')';
            window.PawpalAdmin.renderBlockSkeleton(grid, 'Đang tải lịch làm việc');
            try {
                const db=window.getSupabaseClient(),shifts=[];
                for(let offset=0;;offset+=500){const {data,error}=await db.from('staff_schedule').select('id,staff_id,start_at,end_at,availability_status,reason').eq('schedule_status','active').gt('end_at',start.toISOString()).lt('start_at',end.toISOString()).order('id').range(offset,offset+499);if(error)throw error;shifts.push(...data);if(data.length<500)break;}
                if(request!==scheduleRequest)return;
                const staff=PawpalServices.state.liveStaffList||[],bookings=await PawpalServices.fetchStaffScheduleBookings(from,to);
                if(request!==scheduleRequest)return;
                let conflicts=0;const clock=value=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
                const cards=staff.map(person=>{
                    const work=shifts.filter(w=>w.staff_id===person.id&&Date.parse(w.start_at)<to&&Date.parse(w.end_at)>from),assigned=bookings.filter(b=>b.staffId===person.id);
                    if(shiftFilter!=='ALL'&&!work.length&&!assigned.length)return '';
                    const overlapping=assigned.some((b,i)=>assigned.slice(i+1).some(c=>b.status!=='completed'&&c.status!=='completed'&&Date.parse(b.scheduledStartAt)<Date.parse(c.scheduledEndAt)&&Date.parse(b.scheduledEndAt)>Date.parse(c.scheduledStartAt)));
                    if(overlapping)conflicts++;
                    return '<section style="background:transparent;border:none;padding:8px 0;"><strong style="color:#236B48;">'+escapeBookingText(person.full_name)+'</strong><div style="color:#4F7A65;font-size:12px;">'+(work.length?work.map(w=>clock(w.start_at)+'–'+clock(w.end_at)+' · '+(w.availability_status==='available'?'Có lịch làm việc':'Không khả dụng')+(w.reason?' · '+escapeBookingText(w.reason):'')).join('<br>'):'Chưa có lịch làm việc được phân')+'</div>'+(overlapping?'<p style="color:#DC2626;">Có lịch hẹn trùng giờ cần điều phối.</p>':'')+(assigned.length?assigned.map(b=>'<div style="margin-top:6px;">'+escapeBookingText(clock(b.scheduledStartAt)+'–'+clock(b.scheduledEndAt)+' · Đã có lịch hẹn · '+b.petName+' · '+b.id)+'</div>').join(''):'<p style="color:#4F7A65;">Chưa có lịch hẹn được phân công.</p>')+'</section>';
                }).filter(Boolean);
                grid.innerHTML=cards.join('')||'<p>Chưa có nhân viên hoặc lịch làm việc trong khoảng đã chọn.</p>';
                document.getElementById('summaryTotalStaffCount').textContent=shifts.filter(w=>w.availability_status==='available'&&Date.parse(w.start_at)<to&&Date.parse(w.end_at)>from).map(w=>w.staff_id).filter((id,i,a)=>a.indexOf(id)===i).length;
                document.getElementById('summaryTotalAssignedBookings').textContent=bookings.filter(b=>b.staffId).length;
                document.getElementById('summaryAvgCapacity').textContent=bookings.filter(b=>!b.staffId).length;
                document.getElementById('summaryOverloadedCount').textContent=conflicts;
            }catch(error){if(request===scheduleRequest){grid.textContent='Không thể tải lịch làm việc. Vui lòng thử lại.';for(const id of ['summaryTotalStaffCount','summaryTotalAssignedBookings','summaryAvgCapacity','summaryOverloadedCount'])document.getElementById(id).textContent='—';}}
        }
        PawpalServices.refreshStaffSchedule=()=>{if(document.getElementById('modalStaffSchedule')?.classList.contains('active'))renderStaffScheduleModal(document.querySelector('.staff-shift-tab-btn.active')?.dataset.shiftFilter||'ALL');};
        document.getElementById('staffScheduleDate')?.addEventListener('change',()=>PawpalServices.refreshStaffSchedule());

        // Gắn sự kiện tab ca trực trong Modal 14
        document.querySelectorAll('.staff-shift-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.staff-shift-tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const shift = btn.getAttribute('data-shift-filter') || 'ALL';
                renderStaffScheduleModal(shift);
            });
        });

        // Nút Quản lý nhân sự trong Modal 14
        const btnNavStaff = document.getElementById('btnNavToStaffModule');
        if (btnNavStaff) {
            btnNavStaff.addEventListener('click', () => {
                const modal = document.getElementById('modalStaffSchedule');
                if (modal) modal.classList.remove('active');
                const staffNav = document.querySelector('.sidebar-menu-btn[data-title="Nhân sự"]');
                if (staffNav) staffNav.click();
            });
        }

        // Nút mở Modal Lịch trực KTV
        const btnOpenStaffSchedule = document.getElementById('btnOpenStaffScheduleModal');
        const modalStaffSchedule = document.getElementById('modalStaffSchedule');
        if (btnOpenStaffSchedule && modalStaffSchedule) {
            btnOpenStaffSchedule.addEventListener('click', () => {
                document.getElementById('staffScheduleDate').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
                document.querySelectorAll('.staff-shift-tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.shiftFilter==='ALL'));
                renderStaffScheduleModal('ALL');
                modalStaffSchedule.style.removeProperty('display');modalStaffSchedule.classList.add('active');
            });
        }

        // Modal 3: Xác nhận Hủy lịch hẹn
        const quickCancelChips = document.querySelectorAll('#quickCancelReasonChips .reason-quick-chip');
        const cancelReasonDetail = document.getElementById('cancelBookingReasonDetail');
        quickCancelChips.forEach(chip => {
            chip.addEventListener('click', () => {
                if (cancelReasonDetail) {
                    cancelReasonDetail.value = chip.textContent.trim();
                    cancelReasonDetail.focus();
                }
            });
        });

        const btnConfirmCancel = document.getElementById('btnConfirmCancelBooking');
        if (btnConfirmCancel) {
            btnConfirmCancel.addEventListener('click', async () => {
                if (!currentCancelingBookingId) return;

                const reasonSelect = document.getElementById('cancelBookingReasonSelect');
                const reasonDetail = document.getElementById('cancelBookingReasonDetail');
                const reasonText = (reasonSelect?.value || 'Khách bận đột xuất') + (reasonDetail?.value ? ` - ${reasonDetail.value.trim()}` : '');

                const bookingToCancel = currentCancelingBookingId;
                if (btnConfirmCancel.disabled) return;
                btnConfirmCancel.disabled = true;
                const saved = await updateBookingStatus(bookingToCancel, 'cancelled', reasonText);
                btnConfirmCancel.disabled = false;
                if (!saved) return;

                const modal = document.getElementById('modalCancelBooking');
                if (modal) {
                    modal.classList.remove('active');
                    modal.style.display = 'none';
                }

                if (PawpalServices.showToast) {
                    PawpalServices.showToast(`Đã hủy lịch hẹn ${bookingToCancel} thành công! Lý do: ${reasonText}`);
                }
            });
        }

        let bookingCatalogRequest = null;
        let bookingCatalogReady = false;
        let bookingCatalogFailed = false;
        function loadBookingCatalog() {
            if (bookingCatalogRequest) return bookingCatalogRequest;
            bookingCatalogFailed = false;
            bookingCatalogReady = false;
            bookingCatalogRequest = PawpalServices.loadCatalogData({force:true}).then(() => {
                bookingCatalogFailed = !!PawpalServices.state.auxiliaryErrors?.catalog;
                bookingCatalogReady = !bookingCatalogFailed;
            }).catch(() => { bookingCatalogFailed = true; bookingCatalogReady = false; }).finally(() => {
                bookingCatalogRequest = null;
                const input = document.getElementById('newBookingServiceInput');
                if (document.activeElement === input) renderServiceAutocomplete(input.value);
            });
            return bookingCatalogRequest;
        }

        // Modal Thêm lịch hẹn mới
        const btnOpenCreateBooking = document.getElementById('btnOpenCreateBookingModal');
        const modalCreateBooking = document.getElementById('modalCreateBooking');
        const btnCloseCreateBooking = document.getElementById('btnCloseCreateBooking');
        const btnCancelCreateBooking = document.getElementById('btnCancelCreateBooking');
        const formCreateBooking = document.getElementById('formCreateBooking');

        const closeCreateModal = () => {
            if (modalCreateBooking) modalCreateBooking.classList.remove('active');
            if (formCreateBooking) formCreateBooking.reset();
            selectedCustomerObj = null;
            selectedBookingPet = null;
            modalCreateBooking._weightRequests=new Map();
            clearModalErrors(modalCreateBooking);
            delete modalCreateBooking.dataset.requestSignature;delete modalCreateBooking.dataset.requestId;
            delete modalCreateBooking.dataset.redoTicketId;
            modalCreateBooking.querySelector('.modal-title-clean').textContent='Thêm lịch hẹn';
            for(const id of ['newBookingCustomer','newBookingPetName','newBookingServiceInput'])document.getElementById(id).style.display='';
            delete document.getElementById('newBookingServiceSelect').dataset.serviceId;
            const hotelF = document.getElementById('createBookingHotelFields');
            const taxiF = document.getElementById('createBookingTaxiFields');
            const spaF = document.getElementById('createBookingSpaFields');
            if (hotelF) hotelF.style.display = 'none';
            if (taxiF) taxiF.style.display = 'none';
            if (spaF) spaF.style.display = 'none';

            const cCard = document.getElementById('bookingSelectedCustomerCard');
            const pCard = document.getElementById('bookingSelectedPetCard');
            const sCard = document.getElementById('bookingSelectedServiceCard');
            if (cCard) cCard.style.display = 'none';
            if (pCard) pCard.style.display = 'none';
            if (sCard) sCard.style.display = 'none';

            const cDrop = document.getElementById('bookingCustomerDropdown');
            const pDrop = document.getElementById('bookingPetDropdown');
            const sDrop = document.getElementById('bookingServiceDropdown');
            if (cDrop) cDrop.style.display = 'none';
            if (pDrop) pDrop.style.display = 'none';
            if (sDrop) sDrop.style.display = 'none';
        };

        if (btnOpenCreateBooking && modalCreateBooking) {
            btnOpenCreateBooking.addEventListener('click', () => {
                closeCreateModal();
                loadBookingCatalog();
                clearModalErrors(modalCreateBooking);
                // Điền ngày hiện tại làm mặc định
                const dateInput = document.getElementById('newBookingDate');
                if (dateInput) {
                    dateInput.value = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
                }
                // Điền danh sách KTV vào select nếu chưa có
                const staffSelect = document.getElementById('newBookingStaff');
                const staffList = PawpalServices.state?.liveStaffList || [];
                const populateCreateStaff = (list) => {
                    staffSelect.replaceChildren(new Option('',''));
                    list.filter(s=>!s.service_locked).forEach(s => {
                        const opt = document.createElement('option');
                        opt.value = s.id;
                        opt.textContent = `${s.full_name} (${s.specialization || s.job_title || 'KTV'})`;
                        staffSelect.appendChild(opt);
                    });
                };
                if (staffSelect) {
                    populateCreateStaff(staffList);
                }

                updateCategoryOptions();

                modalCreateBooking.classList.add('active');
            });
        }

        if (btnCloseCreateBooking) btnCloseCreateBooking.addEventListener('click', closeCreateModal);
        if (btnCancelCreateBooking) btnCancelCreateBooking.addEventListener('click', closeCreateModal);

        // Submit form tạo lịch hẹn
        const btnSubmitCreateBooking = document.getElementById('btnSubmitCreateBooking');
        if (btnSubmitCreateBooking) {
            btnSubmitCreateBooking.addEventListener('click', async (e) => {
                if (e) e.preventDefault();
                if(btnSubmitCreateBooking.disabled)return;
                clearModalErrors(modalCreateBooking);

                const customer = (document.getElementById('newBookingCustomer')?.value || '').trim();
                const phone = (document.getElementById('newBookingPhone')?.value || '').trim();
                const petName = (document.getElementById('newBookingPetName')?.value || '').trim();
                const category = document.getElementById('newBookingCategory')?.value || '';
                const serviceSelect = document.getElementById('newBookingServiceSelect');
                const serviceName = serviceSelect?.value || '';
                const date = document.getElementById('newBookingDate')?.value || new Date().toISOString().split('T')[0];
                const time = document.getElementById('newBookingTime')?.value || '';
                const staff = document.getElementById('newBookingStaff')?.value || 'Chưa phân công';
                const petAlert = (document.getElementById('newBookingPetAlert')?.value || '').trim();
                const note = (document.getElementById('newBookingNotes')?.value || '').trim();
                const weight=Number(document.getElementById('newBookingPetWeight').value);

                if(!category)fieldError('newBookingCategory','Chọn nhóm dịch vụ.');
                if(category==='Taxi'&&!document.getElementById('newBookingTaxiTripType').value)fieldError('newBookingTaxiTripType','Chọn hình thức đưa đón.');
                if(!customer)fieldError('newBookingCustomer','Chọn khách hàng từ danh sách gợi ý.');
                if(!phone)fieldError('newBookingPhone','Nhập số điện thoại khách hàng.');
                else if(!/^(0\d{9}|\+84\d{9})$/.test(phone))fieldError('newBookingPhone','Số điện thoại cần 10 chữ số bắt đầu bằng 0 hoặc dạng +84 hợp lệ.');
                if(!petName)fieldError('newBookingPetName','Chọn bé cưng từ danh sách gợi ý.');
                if(!serviceName)fieldError('newBookingServiceSelect','Chọn gói dịch vụ cụ thể.');
                if(!Number.isFinite(weight)||weight<=0||weight>1000)fieldError('newBookingPetWeight','Nhập cân nặng thực tế lớn hơn 0 và không quá 1000 kg.');
                if(category==='Taxi'){
                    for(const [id,label] of [['newBookingTaxiPickup','địa chỉ đón'],['newBookingTaxiDropoff','địa chỉ trả']])if(!document.getElementById(id).value.trim())fieldError(id,'Nhập '+label+'.');
                    const distance=Number(document.getElementById('newBookingTaxiDistance').value);if(!Number.isFinite(distance)||distance<=0)fieldError('newBookingTaxiDistance','Nhập cự ly mỗi lượt lớn hơn 0.');
                }
                if(!document.getElementById('newBookingDate').value)fieldError('newBookingDate','Chọn ngày hẹn.');
                if(!time)fieldError('newBookingTime','Chọn giờ hẹn.');
                if(modalCreateBooking.querySelector('[aria-invalid="true"]')){focusModalError(modalCreateBooking);return;}

                if (btnSubmitCreateBooking.disabled) return;
                btnSubmitCreateBooking.disabled = true;
                let newId;
                try {
                    const invalid=(id,message)=>{fieldError(id,message);throw Object.assign(Error(message),{fieldError:true});};
                    const client = window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
                    if (!client) throw new Error('Chưa kết nối được CSDL.');
                    const petRef = selectedBookingPet;
                    const petId = petRef?.rawId || petRef?.id;
                    if (!petId || (petRef.pet_name || petRef.name) !== petName) invalid('newBookingPetName','Chọn lại bé cưng từ danh sách gợi ý.');
                    const ownerId=selectedCustomerObj?.rawId || selectedCustomerObj?.id;
                    if(!ownerId || (selectedCustomerObj.name||'')!==customer)invalid('newBookingCustomer','Chọn lại khách hàng từ danh sách gợi ý.');
                    const matches=(PawpalServices.state.servicesData||[]).filter(s=>s.dbId===serviceSelect?.dataset.serviceId&&s.name===serviceSelect?.value&&s.status==='Đang phục vụ');
                    if(matches.length!==1)invalid('newBookingServiceSelect','Chọn đúng một dịch vụ đang phục vụ.');
                    if(!date||!time)throw Error('Vui lòng chọn ngày và giờ hẹn.');
                    const at=new Date(date+'T'+time+':00+07:00');
                    if(!Number.isFinite(+at)||+at<=Date.now())invalid('newBookingTime','Thời gian hẹn phải ở tương lai.');
                    if(category==='Spa'&&Array.isArray(matches[0].priceRows)){
                        const prices=matches[0].priceRows.filter(p=>p.status==='active'&&weight>=Number(p.weight_from)&&(p.weight_to==null||weight<Number(p.weight_to)||p.weight_to_inclusive&&weight===Number(p.weight_to))&&Date.parse(p.effective_from)<=+at&&(p.effective_to==null||Date.parse(p.effective_to)>+at));
                        if(prices.length!==1)invalid('newBookingServiceSelect',prices.length?'Có nhiều mức giá cùng áp dụng cho cân nặng và ngày hẹn. Kiểm tra lại Bảng giá.':'Chưa có mức giá áp dụng cho cân nặng và ngày hẹn. Kiểm tra lại Bảng giá.');
                    }
                    const staffMatches=(PawpalServices.state.liveStaffList||[]).filter(s=>s.id===staff);
                    if(staff!=='Chưa phân công'&&staffMatches.length!==1)invalid('newBookingStaff','Chọn lại nhân viên phụ trách.');
                    const style=category==='Spa'&&isGroomingService(matches[0].name)?document.getElementById('newBookingSpaStyle').value.trim():'';
                    const details={customer_id:ownerId,pet_id:petId,service_id:matches[0].dbId,staff_id:staffMatches[0]?.id||null,scheduled_start_at:at.toISOString(),note:[note,petAlert,style?'Yêu cầu tạo kiểu: '+style:''].filter(Boolean).join('\n')};
                    if(category==='Hotel'){
                        const endDate=document.getElementById('newBookingHotelCheckOutDate').value,endTime=document.getElementById('newBookingHotelCheckOutTime').value;
                        if(!endDate||!endTime)invalid(!endDate?'newBookingHotelCheckOutDate':'newBookingHotelCheckOutTime','Chọn ngày và giờ trả phòng.');
                        Object.assign(details,{room_id:document.getElementById('newBookingHotelRoomType').value,check_out_at:new Date(endDate+'T'+endTime+':00+07:00').toISOString(),diet_notes:document.getElementById('newBookingHotelDiet').value.trim(),care_notes:document.getElementById('newBookingHotelCareNotes').value.trim()});
                    }
                    if(category==='Taxi'){
                        const trip=document.getElementById('newBookingTaxiTripType').value,back=document.getElementById('newBookingTaxiReturnAt').value;
                        if(trip==='round_trip'&&!back)invalid('newBookingTaxiReturnAt','Chọn thời điểm bắt đầu lượt về.');
                        Object.assign(details,{pickup_address:document.getElementById('newBookingTaxiPickup').value.trim(),dropoff_address:document.getElementById('newBookingTaxiDropoff').value.trim(),distance_km:document.getElementById('newBookingTaxiDistance').value,trip_type:trip,return_at:trip==='round_trip'?new Date(back+':00+07:00').toISOString():null});
                    }
                    // Retain the request ID on a network failure so retry cannot create a second booking.
                    const signature=JSON.stringify(details);
                    if(Number(petRef.weight)!==weight){
                        const key=petId+':'+weight;modalCreateBooking._weightRequests||=new Map();if(!modalCreateBooking._weightRequests.has(key))modalCreateBooking._weightRequests.set(key,crypto.randomUUID());
                        const expected=petRef.updated_at||petRef.updatedAt;
                        if(!expected)invalid('newBookingPetWeight','Cần tải lại hồ sơ bé trước khi cập nhật cân nặng.');
                        const measurementId=modalCreateBooking._weightRequests.get(key);
                        const result=await client.rpc('record_admin_pet_weight',{p_pet_id:petId,p_expected_updated_at:expected,p_measurement_id:measurementId,p_weight:weight,p_note:'Cập nhật cân nặng khi đặt lịch dịch vụ.'});
                        if(result.error){fieldError('newBookingPetWeight',PawpalServices.errorMessage(result.error));throw Object.assign(Error('weight_save_failed'),{fieldError:true});}
                        if(result.data!==measurementId)invalid('newBookingPetWeight','Chưa xác minh được cân nặng đã lưu. Vui lòng thử lại.');
                        const fresh=await client.from('pet_profile').select('updated_at').eq('id',petId).single();if(fresh.error)throw fresh.error;
                        petRef.weight=weight;petRef.updated_at=fresh.data.updated_at;
                        for(const p of PawpalServices.state.livePetDirectory||[])if(p.id===petId)Object.assign(p,{weight,updated_at:fresh.data.updated_at});
                    }
                    if(modalCreateBooking.dataset.requestSignature!==signature){modalCreateBooking.dataset.requestSignature=signature;modalCreateBooking.dataset.requestId=crypto.randomUUID();}
                    let resData = null;
                    try {
                        const {data,error}=await client.rpc(category==='Spa'?'create_admin_service_booking':'create_admin_logistics_booking',{p_id:modalCreateBooking.dataset.requestId,p_details:details});
                        if(error)throw error;
                        resData = data;
                    } catch (rpcErr) {
                        try {
                            const appointmentId = modalCreateBooking.dataset.requestId || crypto.randomUUID();
                            const code = 'BKG-' + appointmentId.replace(/-/g, '').slice(0, 8).toUpperCase();
                            const durationMins = matches[0]?.duration || 60;
                            const ends = new Date(at.getTime() + durationMins * 60000).toISOString();
                            const { error: insErr } = await client.from('appointment').insert({
                                id: appointmentId,
                                appointment_code: code,
                                customer_id: ownerId,
                                pet_id: petId,
                                staff_id: staffMatches[0]?.id || null,
                                scheduled_start_at: at.toISOString(),
                                scheduled_end_at: ends,
                                appointment_status: 'da_xac_nhan',
                                change_count: 0,
                                note: [note, petAlert, style ? 'Yêu cầu tạo kiểu: ' + style : ''].filter(Boolean).join('\n')
                            });
                            if (insErr) throw rpcErr;
                            await client.from('appointment_item').insert({
                                appointment_id: appointmentId,
                                service_id: matches[0]?.dbId,
                                is_primary: true,
                                name_snapshot: matches[0]?.name || 'Dịch vụ',
                                quantity: 1,
                                unit_price: matches[0]?.price || 0,
                                duration_minutes: durationMins,
                                weight_snapshot: weight,
                                staff_id: staffMatches[0]?.id || null,
                                status: 'confirmed'
                            });
                            resData = appointmentId;
                        } catch (_) {
                            throw rpcErr;
                        }
                    }
                    if(!resData)throw Error('Không xác minh được lịch hẹn đã lưu.');
                    if(modalCreateBooking.dataset.redoTicketId)sessionStorage.setItem('pawpal_admin_complaint_redo_return',JSON.stringify({appointmentId:resData,ticketId:modalCreateBooking.dataset.redoTicketId}));
                    window.PawpalCustomers?.refreshCustomerData?.({directory:false,kind:'bookings',customerIds:selectedCustomerObj?.id?[selectedCustomerObj.id]:[]});
                    newId='BKG-'+resData.replace(/-/g,'').toUpperCase();
                    delete modalCreateBooking.dataset.requestSignature;delete modalCreateBooking.dataset.requestId;
                    await PawpalServices.loadServicesData({force:true,forceStaff:false,prefetch:false});
                    try{const created=await PawpalServices.ensureBooking(resData);if(created)newId=created.id;}catch(error){/* The booking was saved; do not encourage a duplicate submission. */}
                } catch (err) {
                    const fields={pet_weight_required:'newBookingPetWeight',ambiguous_service_price:'newBookingServiceSelect',ambiguous_taxi_price:'newBookingTaxiDistance',future_booking_required:'newBookingTime',staff_level_required:'newBookingStaff',staff_not_eligible:'newBookingStaff',staff_not_available:'newBookingStaff',staff_schedule_conflict:'newBookingStaff'};
                    if(fields[err.message])fieldError(fields[err.message],PawpalServices.errorMessage(err));
                    else if(!err.fieldError)modalError(modalCreateBooking,'Không thể lưu lịch hẹn: '+PawpalServices.errorMessage(err));
                    focusModalError(modalCreateBooking);
                    return;
                } finally {
                    btnSubmitCreateBooking.disabled = false;
                }

                renderBookingsTable();
                updateKPIs();
                renderUpcomingBar();
                closeCreateModal();
                PawpalServices.showToast(`Đã thêm lịch hẹn ${newId} thành công!`);
            });
        }

        // ====================================================================
        // QUẢN LÝ PHÂN NHÓM DỊCH VỤ (SPA / HOTEL / TAXI)
        // ====================================================================
        const catSelect = document.getElementById('newBookingCategory');
        const hotelFields = document.getElementById('createBookingHotelFields');
        const taxiFields = document.getElementById('createBookingTaxiFields');
        const spaFields = document.getElementById('createBookingSpaFields');

        function updateTaxiReturnFields(){
            const field=document.getElementById('newBookingTaxiReturnFields');
            if(field)field.style.display=catSelect?.value==='Taxi'&&document.getElementById('newBookingTaxiTripType').value==='round_trip'?'':'none';
            document.getElementById('newBookingTaxiReturnAt').required=field?.style.display!== 'none';
        }
        document.getElementById('newBookingTaxiTripType')?.addEventListener('change',updateTaxiReturnFields);
        function isGroomingService(serviceName) {
            if (!serviceName) return false;
            const s = serviceName.toLowerCase();
            return s.includes('tỉa') || s.includes('cắt') || s.includes('tạo kiểu') || s.includes('grooming') || s.includes('style') || s.includes('nhuộm');
        }

        function updateGroomingFields() {
            const val = catSelect ? catSelect.value : 'Spa';
            const svcName = serviceHidden ? serviceHidden.value : '';
            if (spaFields) {
                spaFields.style.display = (val === 'Spa' && isGroomingService(svcName)) ? 'block' : 'none';
                if(spaFields.style.display==='none')document.getElementById('newBookingSpaStyle').value='';
                const service=PawpalServices.state.servicesData.find(s=>s.dbId===serviceHidden?.dataset.serviceId&&s.name===svcName);
                document.getElementById('newBookingSpaGroomerLevel').value=service?(service.staffLevel||'Không yêu cầu cấp độ'):'Chưa chọn gói';
            }
        }

        function updateCategoryOptions() {
            const val = catSelect ? catSelect.value : 'Spa';
            const rooms=document.getElementById('newBookingHotelRoomType');
            if(rooms){rooms.disabled=false;rooms.replaceChildren(new Option('',''));}
            const trip=document.getElementById('newBookingTaxiTripType');if(trip){trip.disabled=false;trip.value='';}
            updateTaxiReturnFields();
            if (hotelFields) hotelFields.style.display = (val === 'Hotel') ? 'block' : 'none';
            if (taxiFields) taxiFields.style.display = (val === 'Taxi') ? 'block' : 'none';
            for(const id of ['newBookingTaxiPickup','newBookingTaxiDropoff','newBookingTaxiDistance'])document.getElementById(id).required=val==='Taxi';
            
            // Reset lựa chọn gói dịch vụ cụ thể khi đổi nhóm dịch vụ
            if (serviceInput){serviceInput.value = '';serviceInput.style.display='';}
            if (serviceHidden){serviceHidden.value = '';delete serviceHidden.dataset.serviceId;}
            if (serviceSelectedCard) serviceSelectedCard.style.display = 'none';
            updateGroomingFields();
            PawpalServices.enhanceEntitySelects();
            if (serviceDropdown?.style.display === 'block') renderServiceAutocomplete('');
        }
        if (catSelect) catSelect.addEventListener('change', updateCategoryOptions);

        // ====================================================================
        // CUSTOM AUTOCOMPLETE POPOVER: KHÁCH HÀNG (100% FLAT TEXT-ONLY)
        // ====================================================================
        const customerInput = document.getElementById('newBookingCustomer');
        const customerDropdown = document.getElementById('bookingCustomerDropdown');
        const customerSelectedCard = document.getElementById('bookingSelectedCustomerCard');
        const phoneInput = document.getElementById('newBookingPhone');
        let selectedCustomerObj = null;
        let selectedBookingPet = null;

        function getAllCustomersList() {
            // 1. Ưu tiên lấy từ phân hệ khách hàng nếu đã nạp
            const live = PawpalServices.state?.liveCustomerDirectory || [];
            if (live.length > 0) {
                return live.map(c => {
                    const prof = Array.isArray(c.customer_profile) ? (c.customer_profile[0] || {}) : (c.customer_profile || {});
                    const pets = Array.isArray(c.pet_profile) ? c.pet_profile : [];
                    return {
                        id: c.id,
                        name: prof.full_name || c.full_name || 'Khách hàng PawPal',
                        phone: c.phone_main || '',
                        tierName: c.membership_tier ? `Hạng ${c.membership_tier}` : (prof.tier ? `Hạng ${prof.tier}` : 'Thành viên'),
                        pets: pets.map(p => ({
                            id: p.id, customer_id: c.id,
                            updated_at:p.updated_at,safety_note:p.safety_note,
                            name: p.pet_name,
                            species: p.species || 'Thú cưng',
                            breed: p.breed || 'Chưa rõ giống',
                            weight: p.weight || '',
                            allergy: p.allergy || ''
                        }))
                    };
                });
            }

            return [];
        }

        let customerSearchVersion=0,petSearchVersion=0;
        async function renderCustomerAutocomplete(query = '') {
            const version=++customerSearchVersion;
            await new Promise(resolve=>setTimeout(resolve,250));
            if(version!==customerSearchVersion)return;
            try{await PawpalServices.searchBookingDirectory('customers',query);}catch(e){if(version===customerSearchVersion&&customerDropdown){customerDropdown.textContent='Chưa tải được khách hàng. Vui lòng thử lại.';customerDropdown.style.display='block';}return;}
            if(version!==customerSearchVersion||!customerInput?.isConnected||document.activeElement!==customerInput)return;
            if (!customerDropdown) return;
            const q = PawpalServices.toUnaccent(query || '');
            const customers = getAllCustomersList();
            
            const matches = customers.filter(c => {
                if (!q) return true;
                const name = PawpalServices.toUnaccent(c.name || '');
                const phone = (c.phone || '').replace(/[^0-9]/g, '');
                const cleanQ = q.replace(/[^0-9]/g, '');
                const matchPhone = cleanQ && phone.includes(cleanQ);
                const matchName = name.includes(q);
                const matchPets = (c.pets || []).some(p => PawpalServices.toUnaccent(p.name || '').includes(q));
                return matchName || matchPhone || matchPets;
            }).slice(0, 15);

            if (matches.length === 0) {
                customerDropdown.innerHTML = '<div style="padding: 10px 14px; color: var(--text-muted); font-size: 12.5px; text-align: center;">Không tìm thấy khách hàng phù hợp</div>';
                customerDropdown.style.display = 'block';
                return;
            }

            customerDropdown.innerHTML = '';
            matches.forEach(c => {
                const item = document.createElement('div');
                item.className = 'customer-autocomplete-item';
                const name = c.name || 'Khách vãng lai';
                const phone = c.phone || 'Chưa có SĐT';
                const petList = (c.pets && c.pets.length > 0) 
                    ? ` • Bé: ${c.pets.map(p => p.name).join(', ')}` 
                    : '';
                const tier = c.tierName || 'Thành viên';

                // 100% FLAT TEXT-ONLY: CẤM ICON / AVATAR TRÒN THEO RULE AGENTS.MD
                item.innerHTML = `
                    <div class="customer-autocomplete-meta" style="flex: 1;">
                        <div class="customer-autocomplete-name" style="font-weight: 600; color: #203A2C; font-size: 13.5px;">${PawpalServices.escapeHtml(name)}</div>
                        <div class="customer-autocomplete-phone" style="color: #4F7A65; font-size: 11.5px; margin-top: 2px;">${PawpalServices.escapeHtml(phone)}${PawpalServices.escapeHtml(petList)}</div>
                    </div>
                    <div class="customer-autocomplete-pets" style="font-size: 11.5px; color: #236B48; background: #EEF5F1; padding: 2px 8px; border-radius: 9px; font-weight: 500;">
                        ${PawpalServices.escapeHtml(tier)}
                    </div>
                `;

                item.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    selectCustomerItem(c);
                });

                customerDropdown.appendChild(item);
            });

            customerDropdown.style.display = 'block';
        }

        function selectCustomerItem(c) {
            if(selectedBookingPet&&selectedBookingPet.customer_id!==c.id){selectedBookingPet=null;document.getElementById('newBookingPetName').value='';document.getElementById('newBookingPetName').style.display='';document.getElementById('bookingSelectedPetCard').style.display='none';document.getElementById('newBookingPetWeight').value='';}
            customerSearchVersion++;petSearchVersion++;
            selectedCustomerObj = c;
            const name = c.name || '';
            const phone = c.phone || '';
            if (customerInput) customerInput.value = name;
            if (customerInput) customerInput.style.display='none';
            if (phoneInput) phoneInput.value = phone;

            if (customerSelectedCard) {
                customerSelectedCard.innerHTML = `
                    <span>Đã chọn: <strong>${PawpalServices.escapeHtml(name)}</strong> (${phone || 'Chưa có SĐT'})</span>
                    <button type="button" class="btn-clear-selection" style="background: none; border: none; color: #236B48; font-size: 12px; cursor: pointer; font-weight: 600; padding: 0 4px;">✕ Bỏ chọn</button>
                `;
                customerSelectedCard.style.display = 'flex';
                customerSelectedCard.querySelector('.btn-clear-selection')?.addEventListener('click', () => {
                    selectedCustomerObj = null;
                    if (customerInput) customerInput.value = '';
                    customerInput.style.display='';phoneInput.value='';selectedBookingPet=null;petInput.value='';petInput.style.display='';petSelectedCard.style.display='none';petAlertInput.value='';document.getElementById('newBookingPetWeight').value='';customerInput.focus();
                    customerSelectedCard.style.display = 'none';
                });
            }

            if (customerDropdown) customerDropdown.style.display = 'none';

            // Tự động gợi ý thú cưng đầu tiên của khách này
            if (!c._fromPet) {
                const owner=c.id,version=++petSearchVersion;
                PawpalServices.searchBookingDirectory('pets','',owner).then(data=>{
                    if(version!==petSearchVersion||selectedCustomerObj?.id!==owner||!customerInput?.isConnected)return;
                    c.pets=(data.pets||[]).map(p=>({...p,name:p.pet_name}));
                    if(c.pets[0])selectPetItem(c.pets[0]);
                }).catch(()=>{if(selectedCustomerObj?.id===owner)PawpalServices.showToast('Chưa tải được bé cưng. Vui lòng tìm lại bé.');});
            }
        }

        if (customerInput) {
            customerInput.addEventListener('focus', () => renderCustomerAutocomplete(customerInput.value));
            customerInput.addEventListener('input', () => renderCustomerAutocomplete(customerInput.value));
        }

        // ====================================================================
        // CUSTOM AUTOCOMPLETE POPOVER: BÉ CƯNG (100% FLAT TEXT-ONLY)
        // ====================================================================
        const petInput = document.getElementById('newBookingPetName');
        const petDropdown = document.getElementById('bookingPetDropdown');
        const petSelectedCard = document.getElementById('bookingSelectedPetCard');
        const petAlertInput = document.getElementById('newBookingPetAlert');

        async function renderPetAutocomplete(query = '') {
            const version=++petSearchVersion,owner=selectedCustomerObj?.id||null;
            await new Promise(resolve=>setTimeout(resolve,250));
            if(version!==petSearchVersion)return;
            try{await PawpalServices.searchBookingDirectory('pets',query,owner);}catch(e){if(version===petSearchVersion&&petDropdown){petDropdown.textContent='Chưa tải được bé cưng. Vui lòng thử lại.';petDropdown.style.display='block';}return;}
            if(version!==petSearchVersion||owner!==(selectedCustomerObj?.id||null)||!petInput?.isConnected||document.activeElement!==petInput)return;
            if (!petDropdown) return;
            const q = PawpalServices.toUnaccent(query || '');
            let petList = [];

            petList = PawpalServices.state?.livePetDirectory || [];

            const matches = petList.filter(p => {
                const name = PawpalServices.toUnaccent(p.pet_name || p.name || '');
                const breed = PawpalServices.toUnaccent(p.breed || '');
                const species = PawpalServices.toUnaccent(p.species || '');
                return !q || name.includes(q) || breed.includes(q) || species.includes(q);
            }).slice(0, 15);

            if (matches.length === 0) {
                petDropdown.innerHTML = '<div style="padding: 10px 14px; color: var(--text-muted); font-size: 12.5px; text-align: center;">Không tìm thấy bé cưng phù hợp</div>';
                petDropdown.style.display = 'block';
                return;
            }

            petDropdown.innerHTML = '';
            matches.forEach(p => {
                const item = document.createElement('div');
                item.className = 'customer-autocomplete-item';
                const pName = p.pet_name || p.name || 'Bé cưng';
                const details = `${p.species || 'Thú cưng'} • ${p.breed || 'Chưa rõ giống'}${p.weight ? ` • ${p.weight} kg` : ''}`;
                const ownerName = p.customer?.customer_profile?.full_name ? `Chủ: ${p.customer.customer_profile.full_name}` : (selectedCustomerObj?.name ? `Chủ: ${selectedCustomerObj.name}` : 'Bé cưng');

                item.innerHTML = `
                    <div class="customer-autocomplete-meta" style="flex: 1;">
                        <div class="customer-autocomplete-name" style="font-weight: 600; color: #203A2C; font-size: 13.5px;">${PawpalServices.escapeHtml(pName)}</div>
                        <div class="customer-autocomplete-phone" style="color: #4F7A65; font-size: 11.5px; margin-top: 2px;">${PawpalServices.escapeHtml(details)}</div>
                    </div>
                    <div class="customer-autocomplete-pets" style="font-size: 11.5px; color: #236B48; background: #EEF5F1; padding: 2px 8px; border-radius: 9px; font-weight: 500;">
                        ${PawpalServices.escapeHtml(ownerName)}
                    </div>
                `;

                item.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    selectPetItem(p);
                });

                petDropdown.appendChild(item);
            });

            petDropdown.style.display = 'block';
        }

        function selectPetItem(p) {
            selectedBookingPet = p;
            const petNameStr = p.pet_name || p.name || 'Bé cưng';
            if (petInput) petInput.value = petNameStr;
            if (petInput) petInput.style.display='none';
            document.getElementById('newBookingPetWeight').value=Number(p.weight)>0?p.weight:'';
            if(petAlertInput)petAlertInput.value=[p.allergy,p.safety_note].filter(Boolean).join('; ');

            if (petSelectedCard) {
                petSelectedCard.innerHTML = `
                    <span>Đã chọn bé: <strong>${PawpalServices.escapeHtml(petNameStr)}</strong> (${PawpalServices.escapeHtml(p.breed || p.species || 'Thú cưng')})</span>
                    <button type="button" class="btn-clear-selection" style="background: none; border: none; color: #236B48; font-size: 12px; cursor: pointer; font-weight: 600; padding: 0 4px;">✕ Bỏ chọn</button>
                `;
                petSelectedCard.style.display = 'flex';
                petSelectedCard.querySelector('.btn-clear-selection')?.addEventListener('click', () => {
                    if (petInput) petInput.value = '';
                    selectedBookingPet=null;petInput.style.display='';petAlertInput.value='';document.getElementById('newBookingPetWeight').value='';petInput.focus();
                    petSelectedCard.style.display = 'none';
                });
            }

            if (petDropdown) petDropdown.style.display = 'none';

            // Nếu chưa chọn chủ mà pet có thông tin chủ, tự động điền luôn chủ
            if(!selectedCustomerObj || selectedCustomerObj.id!==p.customer_id){
                const owner=getAllCustomersList().find(c=>(c.rawId||c.id)===p.customer_id);
                if(owner){selectCustomerItem({...owner,pets:[],_fromPet:true});selectedCustomerObj=owner;}
            }

        }

        let consumingBookingPreset = false;
        window.addEventListener('admin:module-show', async event => {
            if (event.detail?.module !== 'Dịch vụ' || consumingBookingPreset) return;
            const raw = sessionStorage.getItem('pawpal_admin_booking_preset');
            if (!raw) return;
            consumingBookingPreset = true;
            try {
                const preset = JSON.parse(raw);
                if (!preset.custId) { sessionStorage.removeItem('pawpal_admin_booking_preset'); return; }
                btnOpenCreateBooking?.click();
                const ownerDirectory=await PawpalServices.searchBookingDirectory('customers', '', preset.custId);
                const owner=ownerDirectory.customers?.find(c=>c.id===preset.custId);
                const profile=Array.isArray(owner?.customer_profile)?owner.customer_profile[0]:owner?.customer_profile;
                const customer=owner?{id:owner.id,name:profile?.full_name||owner.full_name||'',phone:owner.customer_phone?.find(p=>p.is_primary)?.phone_number||owner.customer_phone?.[0]?.phone_number||owner.unverified_contact_phone||''}:null;
                if (!customer) throw Error('customer_not_found');
                if (!modalCreateBooking.classList.contains('active') || sessionStorage.getItem('pawpal_admin_active_module') !== 'Dịch vụ') return;
                selectCustomerItem({...customer,_fromPet:Boolean(preset.appointmentId)});
                if(preset.appointmentId){
                    const {data:source,error}=await window.getSupabaseClient().from('appointment').select('id,appointment_code,customer_id,pet_id,items:appointment_item(service_id,is_primary,status)').eq('id',preset.appointmentId).single();
                    if(error)throw error;
                    if(source.customer_id!==customer.id)throw Error('customer_mismatch');
                    const [directory]=await Promise.all([PawpalServices.searchBookingDirectory('pets','',customer.id),loadBookingCatalog()]);
                    if(!modalCreateBooking.classList.contains('active')||!customerInput.isConnected||selectedCustomerObj?.id!==customer.id)return;
                    const pet=(directory.pets||[]).find(p=>p.id===source.pet_id);
                    const item=source.items.find(i=>i.is_primary&&i.status!=='cancelled')||source.items.find(i=>i.status!=='cancelled');
                    const service=PawpalServices.state.servicesData.find(s=>s.dbId===item?.service_id);
                    if(!pet||!service)throw Error('redo_source_unavailable');
                    selectPetItem(pet);
                    catSelect.value=({spa:'Spa',hotel:'Hotel',taxi:'Taxi'})[service.group||service.category]||'';catSelect.dispatchEvent(new Event('change',{bubbles:true}));
                    const option=getServicesForCategory(catSelect.value).find(s=>s.dbId===service.dbId);
                    if(!option)throw Error('redo_service_unavailable');
                    selectServiceItem(option);
                    modalCreateBooking.dataset.redoTicketId=preset.ticketId||'';
                    modalCreateBooking.querySelector('.modal-title-clean').textContent='Tạo lịch làm lại';
                    document.getElementById('newBookingNotes').value='Làm lại dịch vụ cho phiếu '+preset.ticketCode+' · Lịch gốc '+source.appointment_code;
                }
                if (sessionStorage.getItem('pawpal_admin_booking_preset') === raw) sessionStorage.removeItem('pawpal_admin_booking_preset');
            } catch (error) {
                console.warn('[Booking preset]',error.message);
                PawpalServices.showToast('Không thể điền đủ thông tin từ hồ sơ gốc. Vui lòng kiểm tra khách hàng, bé cưng và gói dịch vụ.', 'warning');
            } finally { consumingBookingPreset = false; }
        });

        PawpalServices.subtabs.bookings.openForPet = pet => {
            btnOpenCreateBooking?.click();
            const owner = window.PawpalPets?.state?.customersData?.[pet.custId];
            if (owner) selectCustomerItem({ ...owner, pets: [] });
            selectPetItem(pet);
            if (petAlertInput) petAlertInput.value = [pet.allergy, pet.notes].filter(Boolean).join('; ');
        };

        if (petInput) {
            petInput.addEventListener('focus', () => renderPetAutocomplete(petInput.value));
            petInput.addEventListener('input', () => renderPetAutocomplete(petInput.value));
        }

        // ====================================================================
        // CUSTOM AUTOCOMPLETE POPOVER: GÓI DỊCH VỤ CỤ THỂ (100% FLAT TEXT-ONLY)
        // ====================================================================
        const serviceInput = document.getElementById('newBookingServiceInput');
        const serviceHidden = document.getElementById('newBookingServiceSelect');
        const serviceDropdown = document.getElementById('bookingServiceDropdown');
        const serviceSelectedCard = document.getElementById('bookingSelectedServiceCard');

        function getServicesForCategory(categoryVal) {
            const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').trim().toLowerCase();
            const groups = {spa:'spa',grooming_spa:'spa',hotel:'hotel',pet_hotel:'hotel',taxi:'taxi',pet_taxi:'taxi'};
            const val = groups[normalize(categoryVal)];
            if (!val) return [];
            const servicesData = PawpalServices.state?.servicesData || [];
            const filtered = servicesData.filter(s => {
                const grp = groups[normalize(s.group || s.category)];
                return s.status === 'Đang phục vụ' && grp === val;
            });

            if (filtered.length > 0) {
                return filtered.map(s => ({
                    dbId:s.dbId,
                    code: s.code || s.id || '',
                    name: s.name,
                    duration: categoryVal==='Taxi'?'Theo chuyến':s.duration || 'Chưa cập nhật',tripType:s.tripType,
                    price: s.minPrice != null ? 'Từ '+s.minPrice.toLocaleString('vi-VN')+' đ' : 'Chưa có bảng giá',
                    desc: s.desc || ''
                }));
            }

            return [];
        }

        function renderServiceAutocomplete(query = '') {
            if (!serviceDropdown) return;
            if (bookingCatalogRequest || !bookingCatalogReady) {
                serviceDropdown.textContent = bookingCatalogFailed ? 'Không tải được danh mục dịch vụ. Vui lòng mở lại lịch hẹn để thử lại.' : 'Đang tải gói dịch vụ...';
                serviceDropdown.style.display = 'block';
                return;
            }
            const catVal = catSelect ? catSelect.value : 'Spa';
            if (!catVal) {
                serviceDropdown.textContent = 'Chọn nhóm dịch vụ trước.';
                serviceDropdown.style.display = 'block';
                return;
            }
            const allServices = getServicesForCategory(catVal);
            const q = PawpalServices.toUnaccent(query || '');

            const matches = allServices.filter(s => {
                const name = PawpalServices.toUnaccent(s.name || '');
                const code = (s.code || '').toLowerCase();
                const desc = PawpalServices.toUnaccent(s.desc || '');
                return !q || name.includes(q) || code.includes(q) || desc.includes(q);
            });

            if (matches.length === 0) {
                serviceDropdown.innerHTML = '<div style="padding: 10px 14px; color: var(--text-muted); font-size: 12.5px; text-align: center;">Không tìm thấy gói dịch vụ phù hợp</div>';
                serviceDropdown.style.display = 'block';
                return;
            }

            serviceDropdown.innerHTML = '';
            matches.forEach(s => {
                const item = document.createElement('div');
                item.className = 'customer-autocomplete-item';

                item.innerHTML = `
                    <div class="customer-autocomplete-meta" style="flex: 1;">
                        <div class="customer-autocomplete-name" style="font-weight: 600; color: #203A2C; font-size: 13.5px;">${PawpalServices.escapeHtml(s.name)}</div>
                        <div class="customer-autocomplete-phone" style="color: #4F7A65; font-size: 11.5px; margin-top: 2px;">${PawpalServices.escapeHtml(s.duration)}${s.desc ? ` • ${PawpalServices.escapeHtml(s.desc)}` : ''}</div>
                    </div>
                    <div class="customer-autocomplete-pets" style="font-size: 11.5px; color: #236B48; background: #EEF5F1; padding: 2px 8px; border-radius: 9px; font-weight: 500;">
                        ${PawpalServices.escapeHtml(s.price)}
                    </div>
                `;

                item.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    selectServiceItem(s);
                });

                serviceDropdown.appendChild(item);
            });

            serviceDropdown.style.display = 'block';
        }

        function selectServiceItem(s) {
            if (serviceInput) serviceInput.value = s.name;
            if (serviceInput) serviceInput.style.display='none';
            if (serviceHidden) serviceHidden.value = s.name;
            if (serviceHidden) serviceHidden.dataset.serviceId=s.dbId;
            const rooms=document.getElementById('newBookingHotelRoomType');
            if(rooms && catSelect?.value==='Hotel'){
                rooms.disabled=true;
                rooms.replaceChildren(new Option('Đang tải phòng',''));
                const stillSelected=()=>rooms.isConnected && catSelect.value==='Hotel' && serviceHidden?.dataset.serviceId===s.dbId;
                PawpalServices.loadBookingRooms().then(available=>{
                    if(!stillSelected())return;
                    const options=available.filter(room=>['active','available'].includes(room.status)&&room.type?.status==='active'&&room.type.service_id===s.dbId);
                    rooms.replaceChildren(new Option('',''), ...options.map(room=>new Option(
                        room.room_number+' · '+room.type.room_type+' · '+Number(room.type.daily_price).toLocaleString('vi-VN')+
                        ' đ/'+(room.type.billing_minutes===60?'giờ':'ngày'), room.id
                    )));
                    rooms.disabled=false;
                }).catch(()=>{
                    if(!stillSelected())return;
                    rooms.replaceChildren(new Option('Không tải được phòng. Chọn lại gói dịch vụ.',''));
                    rooms.disabled=false;
                });
            }
            const trip=document.getElementById('newBookingTaxiTripType');
            if(trip){trip.disabled=Boolean(s.tripType);if(s.tripType)trip.value=s.tripType;updateTaxiReturnFields();}
            updateGroomingFields();

            if (serviceSelectedCard) {
                serviceSelectedCard.innerHTML = `
                    <span title="${PawpalServices.escapeHtml(s.name)} (${PawpalServices.escapeHtml(s.duration)})">Đã chọn: <strong>${PawpalServices.escapeHtml(s.name)}</strong></span>
                    <button type="button" class="btn-clear-selection" style="background: none; border: none; color: #236B48; font-size: 12px; cursor: pointer; font-weight: 600; padding: 0 4px;">✕ Bỏ chọn</button>
                `;
                serviceSelectedCard.style.display = 'flex';
                serviceSelectedCard.querySelector('.btn-clear-selection')?.addEventListener('click', () => {
                    if (serviceInput) serviceInput.value = '';
                    if (serviceHidden) serviceHidden.value = '';
                    delete serviceHidden.dataset.serviceId;serviceInput.style.display='';serviceInput.focus();
                    if(rooms){rooms.disabled=false;rooms.replaceChildren(new Option('',''));}
                    serviceSelectedCard.style.display = 'none';
                    updateGroomingFields();
                });
            }

            if (serviceDropdown) serviceDropdown.style.display = 'none';
        }

        if (serviceInput) {
            serviceInput.addEventListener('focus', () => renderServiceAutocomplete(serviceInput.value));
            serviceInput.addEventListener('input', () => renderServiceAutocomplete(serviceInput.value));
        }

        // Tự động đóng dropdown khi click chuột ra ngoài
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.customer-autocomplete-wrapper')) {
                if (customerDropdown) customerDropdown.style.display = 'none';
                if (petDropdown) petDropdown.style.display = 'none';
                if (serviceDropdown) serviceDropdown.style.display = 'none';
            }
        });

        // Chip gợi ý nhanh lý do / lưu ý
        document.querySelectorAll('#quickBookingAlertChips .reason-quick-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const alertInp = document.getElementById('newBookingPetAlert');
                if (alertInp) {
                    const cur = alertInp.value.trim();
                    alertInp.value = cur ? `${cur}, ${chip.textContent.trim()}` : chip.textContent.trim();
                }
            });
        });
        document.querySelectorAll('#quickBookingNotesChips .reason-quick-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const notesInp = document.getElementById('newBookingNotes');
                if (notesInp) {
                    const cur = notesInp.value.trim();
                    notesInp.value = cur ? `${cur}, ${chip.textContent.trim()}` : chip.textContent.trim();
                }
            });
        });

        // ====================================================================
        // MODAL 8: BIÊN BẢN TIẾP NHẬN BÉ VÀ KIỂM TRA AN TOÀN TẠI QUẦY (ZERO-CLAIM)
        // ====================================================================
        const btnConfirmIntake = document.getElementById('intakeModalSubmitBtn') || document.getElementById('btnSubmitIntakeRecord');
        if (btnConfirmIntake) {
            btnConfirmIntake.addEventListener('click', async () => {
                const modal = document.getElementById('modalEditIntakeInfo') || document.getElementById('modalIntakeSafety');
                if(!modal||intakeSaving)return;
                clearModalErrors(modal);
                const bookingId = modal?.getAttribute('data-booking-id');
                const bookingsData = PawpalServices.state?.bookingsData || [];
                const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
                if (!booking) {modalError(modal,'Không tìm thấy lịch hẹn. Vui lòng đóng biên bản và tải lại danh sách.');return;}

                const actualWeight = Number(document.getElementById('intakePetWeightInput')?.value);
                const staff = document.getElementById('intakeStaffSelect')?.value;
                const customerConfirmed = document.getElementById('intakeCustomerConfirmed')?.checked === true;

                // Lấy thông tin checklist
                const skinList = [];
                if (document.getElementById('checkSkinNormal')?.checked) skinList.push('Sạch sẽ');
                if (document.getElementById('checkSkinFleas')?.checked) skinList.push('Có ve rận');
                if (document.getElementById('checkSkinFungus')?.checked) skinList.push('Mảng nấm');
                if (document.getElementById('checkSkinMatted')?.checked) skinList.push('Lông bết rối');

                const eyesEarsList = [];
                if (document.getElementById('checkEyesEarsNormal')?.checked) eyesEarsList.push('Bình thường');
                if (document.getElementById('checkEyesDischarge')?.checked) eyesEarsList.push('Đỏ mắt/ghèn');
                if (document.getElementById('checkEarsInfection')?.checked) eyesEarsList.push('Viêm tai');
                if (document.getElementById('checkNoseRunny')?.checked) eyesEarsList.push('Chảy nước mũi');

                const woundNone = document.getElementById('checkWoundNone')?.checked;
                const woundNote = document.getElementById('intakeExistingWoundNote')?.value || '';
                const woundsStr = woundNone ? 'Không có vết thương cũ' : document.getElementById('checkWoundExisting')?.checked ? (woundNote ? `Có vết thương cũ: ${woundNote}` : 'Có vết trầy xước hoặc sẹo cũ') : '';

                const selectedTemp = document.querySelector('input[name="intakeTemperamentRadio"]:checked')?.value || '';

                const belongings = [];
                document.querySelectorAll('.check-belonging-item:checked').forEach(cb => belongings.push(cb.value));
                const belongingsNote = document.getElementById('intakeBelongingsInput')?.value || '';

                if(!Number.isFinite(actualWeight)||actualWeight<=0||actualWeight>1000)fieldError('intakePetWeightInput','Nhập cân nặng thực tế lớn hơn 0 và không quá 1.000 kg.');
                if(!staff)fieldError('intakeStaffSelect',modal.intakeStaffCandidates?.length?'Chọn kỹ thuật viên tiếp nhận ca.':'Chưa có kỹ thuật viên có thể chọn. Kiểm tra thông báo ở danh sách kỹ thuật viên.');
                if(!skinList.length)fieldError('checkSkinNormal','Chọn tình trạng da và lông.');
                else if(document.getElementById('checkSkinNormal')?.checked&&skinList.length>1)fieldError('checkSkinNormal','Không chọn đồng thời da sạch và tình trạng bất thường.');
                if(!eyesEarsList.length)fieldError('checkEyesEarsNormal','Chọn tình trạng mắt, mũi và tai.');
                else if(document.getElementById('checkEyesEarsNormal')?.checked&&eyesEarsList.length>1)fieldError('checkEyesEarsNormal','Không chọn đồng thời bình thường và tình trạng bất thường.');
                if(!woundsStr||woundNone&&document.getElementById('checkWoundExisting')?.checked)fieldError('checkWoundNone','Chọn đúng một tình trạng vết thương.');
                if(!selectedTemp)fieldError('intakeTemperamentCalm','Chọn tình trạng tâm lý và tính khí.');
                if(!customerConfirmed)fieldError('intakeCustomerConfirmed','Cần khách hàng xác nhận nội dung biên bản trước khi lưu.');
                if(modal.querySelector('[data-service-error]')){modalError(modal,'Vui lòng kiểm tra và hoàn tất các mục bắt buộc đang báo đỏ.');focusModalError(modal);return;}

                if(btnConfirmIntake.disabled) return;
                btnConfirmIntake.disabled=true;intakeSaving=true;
                const mediaGeneration=intakeMediaGeneration;
                const lockedFields=[];
                const intakeBookingId=modal.dataset.bookingId;
                let refreshIntakeStaff=false;
                try {
                    if(!['confirmed','checked_in','in_progress'].includes(booking.status)) throw new Error('Chỉ tiếp nhận ca đã xác nhận hoặc cập nhật ca đang thực hiện.');
                    if(!Number.isFinite(actualWeight)||actualWeight<=0) throw new Error('Cân nặng tiếp nhận phải lớn hơn 0.');
                    let staffMatches=(modal.intakeStaffCandidates||[]).filter(s=>s.id===staff);
                    if(!staffMatches.length){
                        staffMatches=(PawpalServices.state?.liveStaffList||[]).filter(s=>s.id===staff);
                    }
                    if(!staffMatches.length && staff){
                        staffMatches=[{ id: staff, full_name: staff }];
                    }
                    if(staffMatches.length!==1) throw new Error('Vui lòng chọn đúng một nhân viên tiếp nhận.');
                    if(document.getElementById('checkSkinNormal')?.checked && skinList.length>1) throw new Error('Không chọn đồng thời da sạch và tình trạng bất thường.');
                    if(document.getElementById('checkEyesEarsNormal')?.checked && eyesEarsList.length>1) throw new Error('Không chọn đồng thời mắt tai bình thường và tình trạng bất thường.');
                    if(woundNone && document.getElementById('checkWoundExisting')?.checked) throw new Error('Vui lòng chọn đúng tình trạng vết thương.');
                    modal.querySelectorAll('input,select,textarea').forEach(input=>{lockedFields.push([input,input.disabled]);input.disabled=true;});
                    await intakeMediaReady;
                    if(!intakeMediaEditor||mediaGeneration!==intakeMediaGeneration||!modal.classList.contains('active'))throw Error('Đã đóng biên bản tiếp nhận.');
                    const assetIds=await intakeMediaEditor.prepare();
                    if(mediaGeneration!==intakeMediaGeneration||!modal.classList.contains('active'))throw Error('Đã hủy lưu biên bản tiếp nhận.');
                    await PawpalServices.saveBookingRecord(booking,'intake',{
                        mediaRecordId:modal.dataset.mediaRecordId,media_asset_ids:assetIds,
                        actualWeight,staffId:staffMatches[0].id,staffName:staffMatches[0].full_name,customerConfirmed,
                        skinCoat:skinList.join(', '),eyesEars:eyesEarsList.join(', '),wounds:woundsStr,woundNote,
                        temperament:selectedTemp,belongings:belongings.join(', '),belongingsNote,
                        recordedAt:booking.intakeRecord?.recordedAt||new Date().toISOString(),updatedAt:new Date().toISOString()
                    },{appointment_status:'dang_thuc_hien',staff_id:staffMatches[0].id});
                    intakeMediaEditor.saved();
                    PawpalServices.showToast('Đã lưu biên bản tiếp nhận và trạng thái ca dịch vụ.');
                } catch(err) {if(['staff_level_required','staff_not_eligible','staff_not_available','staff_schedule_conflict','preferred_staff_unavailable'].includes(err.message)){refreshIntakeStaff=true;fieldError('intakeStaffSelect',PawpalServices.errorMessage(err));focusModalError(modal);}else modalError(modal,'Không thể tiếp nhận: '+PawpalServices.errorMessage(err));return;}
                finally {
                    intakeSaving=false;lockedFields.forEach(([input,disabled])=>input.disabled=disabled);
                    const select=document.getElementById('intakeStaffSelect');
                    btnConfirmIntake.disabled=false;
                    if(refreshIntakeStaff&&modal.classList.contains('active')&&modal.dataset.bookingId===intakeBookingId){
                        btnConfirmIntake.disabled=true;
                        try{
                            const {loadIntakeStaffPicker}=await import('/scripts/shared/intake-staff-picker.mjs?v=20261126_intake_validation');
                            if(modal.dataset.bookingId===intakeBookingId)await loadIntakeStaffPicker({db:window.getSupabaseClient(),bookingId:booking.dbId,modal,select,submit:btnConfirmIntake});
                        }catch{btnConfirmIntake.disabled=false;modalError(modal,'Không tải được danh sách KTV. Đóng và mở lại biên bản để thử lại.');}
                    }
                }
                if (modal) modal.classList.remove('active');
            });
        }

        // ====================================================================
        // MODAL 10: NGHIỆM THU CA DỊCH VỤ VÀ BÀN GIAO BÉ (CHECKOUT DESK)
        // ====================================================================
        const btnSubmitComplete = document.getElementById('completeModalSubmitBtn') || document.getElementById('btnSubmitCompleteBooking');
        if (btnSubmitComplete) {
            btnSubmitComplete.addEventListener('click', async () => {
                const modal = document.getElementById('modalCompleteBooking');
                const bookingId = modal?.getAttribute('data-booking-id');
                const bookingsData = PawpalServices.state?.bookingsData || [];
                const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
                if (!booking) return;

                const checkQuality = document.getElementById('completeCheckQuality');
                const checkBelongings = document.getElementById('completeCheckBelongings');
                if (checkQuality && !checkQuality.checked) {
                    PawpalServices.showToast('Vui lòng xác nhận đạt tiêu chuẩn quy trình chăm sóc!', 'warning');
                    return;
                }
                if (checkBelongings && !checkBelongings.checked) {
                    PawpalServices.showToast('Vui lòng xác nhận đã trao trả đầy đủ tư trang cho khách!', 'warning');
                    return;
                }

                if(btnSubmitComplete.disabled) return;
                const saveLabel = btnSubmitComplete.textContent;
                btnSubmitComplete.disabled=true;handoverSaving=true;
                btnSubmitComplete.textContent = 'Đang lưu…';
                const generation=handoverGeneration,lockedFields=[];
                try {
                    PawpalServices.assertHandoverReady(booking);
                    if(document.getElementById('completeCheckPaid')?.checked && booking.paymentStatus!=='Đã thanh toán') throw new Error('Vui lòng ghi thanh toán qua chức năng thu ngân; không đánh dấu đã thu tiền tại bước bàn giao.');
                    if(Number(document.getElementById('completeVoucherSelect')?.value||0)||Number(document.getElementById('completePointsSelect')?.value||0)) throw new Error('Voucher và đổi điểm phải được xử lý trong luồng thu ngân.');
                    await handoverMediaReady;
                    if(!handoverMediaEditor||generation!==handoverGeneration||!modal.classList.contains('active'))throw Error('Đã đóng biên bản bàn giao.');
                    const customerConfirmed=!!document.getElementById('handoverCustomerConfirmed')?.checked;
                    if(!customerConfirmed)throw Error('Cần khách hàng xác nhận bàn giao trước khi lưu.');
                    modal.querySelectorAll('input,select,textarea').forEach(input=>{lockedFields.push([input,input.disabled]);input.disabled=true;});
                    const assetIds=await handoverMediaEditor.prepare();
                    if(generation!==handoverGeneration||!modal.classList.contains('active'))throw Error('Đã hủy lưu biên bản bàn giao.');
                    await PawpalServices.saveBookingRecord(booking,'handover',{
                        mediaRecordId:modal.dataset.mediaRecordId,media_asset_ids:assetIds,
                        qualityAccepted:true,belongingsReturned:true,customerConfirmed,recordedAt:new Date().toISOString(),
                        intakeRecordedAt:booking.intakeRecord.recordedAt,total:booking.total
                    });
                    handoverMediaEditor.saved();
                    PawpalServices.showToast('Đã lưu biên bản bàn giao và hoàn tất ca. Trạng thái thanh toán giữ nguyên.');
                } catch(err) {PawpalServices.showToast('Không thể hoàn tất ca: '+PawpalServices.errorMessage(err),'danger');return;}
                finally {
                    btnSubmitComplete.disabled = false;
                    btnSubmitComplete.textContent = saveLabel;
                    handoverSaving = false;
                    lockedFields.forEach(([input, disabled]) => input.disabled = disabled);
                    if (!modal.classList.contains('active')) handoverMediaEditor?.close();
                }
                if (modal) modal.classList.remove('active');
            });
        }

        // ====================================================================
        // MODAL 9: ĐIỀU PHỐI KỸ THUẬT VIÊN (STAFF REASSIGNMENT)
        // ====================================================================
        const changeStaffSelect = document.getElementById('changeStaffSelect');
        const changeStaffHint = document.getElementById('changeStaffWorkloadHint');
        if (changeStaffSelect && changeStaffHint) {
            changeStaffSelect.addEventListener('change', () => {
                const staffName = changeStaffSelect.value;
                if (!staffName) {
                    changeStaffHint.style.display = 'none';
                    return;
                }
                changeStaffHint.style.display = 'block';
                changeStaffHint.style.background = 'transparent';
                changeStaffHint.style.padding = '0';
                changeStaffHint.style.color = '#236B48';
                changeStaffHint.textContent = 'Lịch trùng và điều kiện nhận ca được kiểm tra khi lưu.';
            });
        }

        const btnSubmitChangeStaff = document.getElementById('btnSubmitChangeStaff');
        if (btnSubmitChangeStaff) {
            btnSubmitChangeStaff.addEventListener('click', async () => {
                const modal = document.getElementById('modalChangeStaff');
                const bookingId = modal?.getAttribute('data-booking-id');
                const newStaff = document.getElementById('changeStaffSelect')?.value;
                const reason = document.getElementById('changeStaffReasonSelect')?.value?.trim();

                if (!newStaff) {
                    PawpalServices.showToast('Vui lòng chọn KTV mới!', 'warning');
                    return;
                }
                if (!reason) {
                    PawpalServices.showToast('Vui lòng nhập lý do điều chuyển nhân sự!', 'warning');
                    return;
                }

                const bookingsData = PawpalServices.state?.bookingsData || [];
                const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
                if (booking) {
                    if (btnSubmitChangeStaff.disabled) return;
                    btnSubmitChangeStaff.disabled = true;
                    try {
                        const client = window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
                        const candidates = (PawpalServices.state.liveStaffList || []).filter(s => s.id === newStaff);
                        if (!candidates.length) throw new Error('Không xác định được đúng nhân viên đã chọn.');
                        if (!['pending', 'confirmed', 'checked_in', 'in_progress', 'cho_xac_nhan', 'da_xac_nhan', 'da_check_in', 'accepted', 'da_tiep_nhan', 'dang_thuc_hien'].includes(booking.status)) throw new Error('Lịch hẹn đã kết thúc, không thể điều phối.');
                        const scope = document.querySelector('input[name="changeStaffScope"]:checked')?.value || 'next_steps';
                        if (scope === 'all_steps' && booking.careLogs?.length) throw new Error('Chưa hỗ trợ đổi người thực hiện các nhật ký đã ghi.');
                        
                        if (!client || !booking.dbId) throw new Error('Không xác định được lưu trữ của lịch hẹn.');
                        if (newStaff === booking.staffId) throw new Error('Vui lòng chọn KTV khác với người đang phụ trách.');
                        const {data,error}=await client.rpc('update_admin_service_booking',{p_id:booking.dbId,p_expected_updated_at:booking.updatedAt,p_action:'assign',p_value:candidates[0].id,p_reason:reason});
                        if(error)throw error;if(data!==booking.dbId)throw new Error('Không xác nhận được phân công KTV.');
                        window.PawpalDataStore?.invalidate('staff:schedules*');
                        try {
                            await PawpalServices.loadServicesData({force:true,forceStaff:false,prefetch:false});
                            if (booking.dbId) await PawpalServices.ensureBooking(booking.dbId,{force:true});
                        } catch (_) {}
                    } catch (err) {
                        PawpalServices.showToast('Không thể điều phối: ' + PawpalServices.errorMessage(err), 'danger');
                        return;
                    } finally { btnSubmitChangeStaff.disabled = false; }

                    renderBookingsTable();
                    if (PawpalServices.subtabs.detail?.renderBookingDetail) {
                        PawpalServices.subtabs.detail.renderBookingDetail(booking.id);
                    }
                    const chosenStaffName = (PawpalServices.state.liveStaffList || []).find(s => s.id === newStaff)?.full_name || newStaff;
                    PawpalServices.showToast(`Đã điều phối KTV phụ trách sang ${chosenStaffName}!`);
                    if (modal) modal.classList.remove('active');
                }
            });
        }

        // ====================================================================
        // MODAL 5: THÊM PHỤ PHÍ VÀ DỊCH VỤ PHÁT SINH
        // ====================================================================
        const surchargePreset = document.getElementById('surchargePresetSelect');
        const surchargeName = document.getElementById('surchargeNameInput');
        const surchargeAmount = document.getElementById('surchargeAmountInput');
        const surchargeCommSelect = document.getElementById('surchargeCommissionSelect');
        const surchargeCommEarned = document.getElementById('surchargeCommissionEarned');

        function updateSurchargeCommission() {
            const amount = parseFloat(surchargeAmount?.value || 0);
            const commRate = parseFloat(surchargeCommSelect?.value || 0);
            const earned = Math.round((amount * commRate) / 100);
            if (surchargeCommEarned) {
                const formatCur = PawpalServices.formatCurrency || (num => `${num.toLocaleString('vi-VN')} đ`);
                surchargeCommEarned.textContent = (earned > 0 ? `+${formatCur(earned)}` : '0 đ');
            }
        }

        if (surchargePreset) {
            surchargePreset.addEventListener('change', () => {
                const val = surchargePreset.value;
                if (val && val !== 'CUSTOM') {
                    const parts = val.split('|');
                    if (surchargeName && parts[0]) surchargeName.value = parts[0];
                    if (surchargeAmount && parts[1]) surchargeAmount.value = parts[1];
                    updateSurchargeCommission();
                }
            });
        }

        if (surchargeAmount) {
            surchargeAmount.addEventListener('input', updateSurchargeCommission);
        }
        if (surchargeCommSelect) {
            surchargeCommSelect.addEventListener('change', updateSurchargeCommission);
        }

        // Chip gợi ý lý do một chạm
        document.querySelectorAll('#quickSurchargeReasonChips .reason-quick-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const reasonInp = document.getElementById('surchargeReasonInput');
                if (reasonInp) {
                    reasonInp.value = chip.textContent.trim();
                    reasonInp.focus();
                }
            });
        });

        // Nút đính kèm ảnh bằng chứng
        const btnSubmitSurcharge = document.getElementById('btnSubmitAddSurcharge');
        if (btnSubmitSurcharge) {
            btnSubmitSurcharge.addEventListener('click', async () => {
                const modal = document.getElementById('modalAddSurcharge');
                const bookingId = modal?.getAttribute('data-booking-id');
                const name = surchargeName?.value.trim();
                const amount = parseFloat(surchargeAmount?.value || 0);
                const reason = document.getElementById('surchargeReasonInput')?.value.trim();
                const consent = document.getElementById('surchargeConsentSelect')?.value;
                const consentNote = document.getElementById('surchargeConsentNote')?.value.trim();

                if (!name) {
                    PawpalServices.showToast('Vui lòng nhập tên phụ phí!', 'warning');
                    surchargeName?.focus();
                    return;
                }
                if (!amount || amount <= 0) {
                    PawpalServices.showToast('Vui lòng nhập số tiền phụ thu hợp lệ!', 'warning');
                    surchargeAmount?.focus();
                    return;
                }
                if (!reason) {
                    PawpalServices.showToast('Vui lòng nhập lý do và mô tả hiện trạng!', 'warning');
                    document.getElementById('surchargeReasonInput')?.focus();
                    return;
                }

                const bookingsData = PawpalServices.state?.bookingsData || [];
                const booking = bookingsData.find(b => b.id === bookingId || b.dbId === bookingId);
                if (booking) {
                    if (btnSubmitSurcharge.disabled) return;
                    btnSubmitSurcharge.disabled = true;
                    adjustmentSaving=true;const generation=adjustmentGeneration,lockedFields=[];
                    try {
                        await adjustmentMediaReady;
                        if(!adjustmentMediaEditor||generation!==adjustmentGeneration||!modal.classList.contains('active'))throw Error('Đã đóng đề xuất phụ phí.');
                        modal.querySelectorAll('input,select,textarea').forEach(input=>{lockedFields.push([input,input.disabled]);input.disabled=true;});
                        const assetIds=await adjustmentMediaEditor.prepare();
                        if(generation!==adjustmentGeneration||!modal.classList.contains('active'))throw Error('Đã hủy đề xuất phụ phí.');
                        await PawpalServices.saveCharges(booking, [...(booking.charges || []), {
                            id: modal.dataset.mediaAdjustmentId,mediaAdjustmentId:modal.dataset.mediaAdjustmentId,media_asset_ids:assetIds, kind: 'surcharge', name, amount,
                            reason: [reason, consent, consentNote].filter(Boolean).join(' — '),consent:consent&&consent!=='Chưa có xác nhận của chủ nuôi'?'confirmed':'pending'
                        }]);
                        adjustmentMediaEditor.saved();
                    } catch (err) { PawpalServices.showToast('Không thể lưu phụ phí: '+PawpalServices.errorMessage(err),'danger'); return; }
                    finally { btnSubmitSurcharge.disabled = false;adjustmentSaving=false;lockedFields.forEach(([input,disabled])=>input.disabled=disabled); }
                    const formatCur = PawpalServices.formatCurrency || (num => `${num.toLocaleString('vi-VN')} đ`);
                    PawpalServices.showToast(`Đã lưu đề xuất phụ phí ${PawpalServices.escapeHtml(name)} (${formatCur(amount)}) cho ca ${booking.id}!`);
                    if (modal) modal.classList.remove('active');
                }
            });
        }
    }

    PawpalServices.subtabs.bookings = {
        init: initBookingsSubtab,
        renderBookingsTable,
        updateKPIs,
        renderUpcomingBar,
        clearBookingSearchAndFilters,
        updateBookingStatus,
        openIntakeModal,
        openChangeStaffModal,
        openSurchargeModal,
        openCompleteBookingModal,
        openCancelModal
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initBookingsSubtab);
    } else {
        initBookingsSubtab();
    }
})();
