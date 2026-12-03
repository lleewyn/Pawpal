/* V2.18 presentation uses published Cloud data; no mock prices or identities. */
(() => {
    'use strict';
    if (window.pawpalHomeV218Ready) return;
    window.pawpalHomeV218Ready = true;
    let landingScrollFrame;
    function init() {
        const root = document.querySelector('body.landing-v218 main');
        if (!root) {
            if (window.__pawpalLandingLenis) {
                cancelAnimationFrame(landingScrollFrame);
                window.__pawpalLandingLenis.destroy();
                delete window.__pawpalLandingLenis;
            }
            return;
        }
        const grid = root.querySelector('#home-services');
        if (!grid || grid.dataset.homeReady) return;
        grid.dataset.homeReady = 'true';
        const $ = selector => root.querySelector(selector);
        const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const money = n => Number(n).toLocaleString('vi-VN') + 'đ';
        let services = [], category = 'all';
        let savedServices = new Set(), wishlistEpoch = 0;
        const notice = document.createElement('p');
        notice.className='home-wishlist-notice';notice.setAttribute('role','status');grid.after(notice);
        const currentUser = () => {try{return JSON.parse(localStorage.getItem('pawpal_current_user'))||null;}catch(_){return null;}};
        const syncSavedButtons = () => grid.querySelectorAll('[data-save-service]').forEach(button=>{
            const saved=savedServices.has(button.dataset.saveService);
            const label=saved?'Bỏ lưu dịch vụ yêu thích':'Lưu dịch vụ yêu thích';
            button.setAttribute('aria-pressed',String(saved));button.setAttribute('aria-label',label);button.title=label;
        });
        async function refreshSaved() {
            const epoch=++wishlistEpoch;
            const user=currentUser();savedServices=new Set();syncSavedButtons();
            if (!user?.id) return;
            try {
                const {API}=await import('/scripts/api/api.js');const result=await API.getUserWishlist(user.id);
                if (!grid.isConnected || currentUser()?.id!==user.id || epoch!==wishlistEpoch) return;
                savedServices=new Set((result.serviceIds||[]).map(String));syncSavedButtons();
            }catch(_){/* Never replace a member's remote list with browser data. */}
        }
        window.pawpalHomeRefreshWishlist=()=>{if(grid.isConnected)refreshSaved();};
        grid.addEventListener('click',async event=>{
            const button=event.target.closest('[data-save-service]');if(!button||button.disabled)return;
            const user=currentUser();
            if(!user?.id){notice.textContent='Vui lòng đăng nhập để lưu dịch vụ yêu thích.';return;}
            ++wishlistEpoch;button.disabled=true;notice.textContent='';
            try {
                const {API}=await import('/scripts/api/api.js');
                const snapshot=await API.getUserWishlist(user.id),id=button.dataset.saveService;
                if(currentUser()?.id!==user.id)throw Error('Tài khoản đã thay đổi. Vui lòng thử lại.');
                const saved=!(snapshot.serviceIds||[]).map(String).includes(id);
                const result=await API.setWishlistItem(user.id,id,true,saved);
                if(!result.success)throw Error('Chưa lưu được yêu thích.');
                if(!grid.isConnected||currentUser()?.id!==user.id)return;
                if(saved)savedServices.add(id);else savedServices.delete(id);
                syncSavedButtons();notice.textContent=saved?'Đã lưu dịch vụ yêu thích.':'Đã bỏ dịch vụ khỏi yêu thích.';
            }catch(_){if(grid.isConnected)notice.textContent='Chưa cập nhật được yêu thích. Vui lòng thử lại.';}
            finally{button.disabled=false;}
        });
        function renderServices() {
            const rows = services.filter(s => category === 'all' || s.category === category).slice(0, 5);
            grid.innerHTML = rows.length ? rows.map(s => `<article class="catalog-item" data-service-id="${esc(s.id)}">
                <button class="home-save-service" type="button" data-save-service="${esc(s.id)}" aria-pressed="false" aria-label="Lưu dịch vụ yêu thích"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg></button>
                <a class="catalog-photo-link" href="/pages/services/service-detail/service-detail.html?id=${encodeURIComponent(s.serviceId)}"><img src="${esc(s.image)}" alt="${esc(s.name)}" loading="lazy" width="640" height="480"></a>
                <div class="catalog-body"><div class="catalog-topline"><span class="catalog-id">${esc(s.serviceId)}</span><span class="catalog-rating">${s.reviewCount > 0 ? `★ ${s.rating.toFixed(1)} (${s.reviewCount})` : 'Chưa có đánh giá'}</span></div>
                <h3><a href="/pages/services/service-detail/service-detail.html?id=${encodeURIComponent(s.serviceId)}">${esc(s.name)}</a></h3>
                <p class="catalog-desc">${esc(s.description)}</p><p class="catalog-duration">${esc([s.petType,s.duration].filter(Boolean).join(' · '))}</p>
                <div class="catalog-purchase"><span class="catalog-price">${s.hasPrice ? 'Từ '+money(s.price) : 'Xem giá khi đặt lịch'}</span><a class="catalog-book" href="/booking?service=${encodeURIComponent(s.serviceId)}">Đặt lịch</a></div></div></article>`).join('') : '<p class="home-state">Chưa có dịch vụ trong nhóm này.</p>';
            syncSavedButtons();
        }
        root.querySelectorAll('[data-category]').forEach(button => button.addEventListener('click', () => {
            category = button.dataset.category;
            root.querySelectorAll('[data-category]').forEach(b => {b.classList.toggle('active', b === button); b.setAttribute('aria-pressed', String(b === button));});
            renderServices();
        }));
        async function loadServices() {
            grid.textContent = 'Đang tải dịch vụ…';
            try {
                services = (await window.DataLoader.loadServices()).sort((a,b) => ({spa:0,hotel:1,taxi:2}[a.category] ?? 3)-({spa:0,hotel:1,taxi:2}[b.category] ?? 3) || a.serviceId.localeCompare(b.serviceId));
                if (!grid.isConnected) return;
                renderServices();refreshSaved();
            } catch (_) {
                if (!grid.isConnected) return;
                grid.innerHTML = '<p class="home-state">Chưa tải được dịch vụ. <button type="button" id="home-retry">Thử lại</button></p>';
                $('#home-retry').addEventListener('click', loadServices, {once:true});
                $('#v4-quote').textContent = 'Chưa tải được đánh giá dịch vụ.';
            }
        }
        async function loadReviews() {
            let service;
            try { service = (services.length ? services : await window.DataLoader.loadServices()).find(s => s.reviewCount > 0); }
            catch (_) { $('#v4-quote').textContent='Chưa tải được đánh giá dịch vụ.';return; }
            let reviews = [], index = 0;
            const buttons = root.querySelectorAll('[data-v4-review]');
            buttons.forEach(b => b.disabled = true);
            if (service) {
                try { reviews = (await window.DataLoader.getServiceReviews(service.id, {includeImages:false})).filter(r => r.text.trim()); }
                catch (_) { if (grid.isConnected) $('#v4-quote').textContent = 'Chưa tải được đánh giá dịch vụ.'; return; }
            }
            if (!grid.isConnected) return;
            function show() {
                const row = reviews[index];
                $('#v4-quote').textContent = row ? row.text : 'Chưa có đánh giá dịch vụ được công bố.';
                $('#v4-by').textContent = row ? `${row.name} · ${row.rating}/5 · ${service.name}` : '';
                $('#v4-review-index').textContent = row ? `${index+1} / ${reviews.length}` : '—';
                buttons.forEach(b => b.disabled = reviews.length < 2);
            }
            buttons.forEach(b => b.addEventListener('click', () => {index=(index+(b.dataset.v4Review==='next'?1:-1)+reviews.length)%reviews.length;show();}));show();
        }
        async function loadTiers() {
            const host = $('#home-tiers');
            try {
                const data = await window.DataLoader.loadMembershipTiers();
                if (!grid.isConnected) return;
                const tone = name => ({bac:'silver',vang:'gold',kimcuong:'diamond'})[String(name).normalize('NFD').replace(/[\u0300-\u036f\s]/g,'').toLowerCase().replace(/^hang/,'')];
                const tiers=data.filter(t=>tone(t.tier_name));
                host.classList.add('home-pass-row');
                host.innerHTML = tiers.length ? tiers.map(tier=>`<article class="home-pass-tier" data-tier-name="${esc(tier.tier_name)}"><div class="home-member-card home-member-${tone(tier.tier_name)}"><svg class="home-member-paw" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><ellipse cx="27" cy="40" rx="12" ry="17" transform="rotate(-28 27 40)"/><ellipse cx="49" cy="24" rx="11" ry="16" transform="rotate(-10 49 24)"/><ellipse cx="74" cy="25" rx="11" ry="16" transform="rotate(12 74 25)"/><ellipse cx="96" cy="43" rx="12" ry="17" transform="rotate(30 96 43)"/><path d="M34 73c6-8 10-21 26-21s21 13 27 21c8 10 11 23 1 29-9 6-19-2-28-2s-19 8-28 2c-10-6-7-19 2-29Z"/></svg><div class="home-member-brand"><span>PawPal <b>PawPass</b></span><span class="home-member-chip" aria-hidden="true"></span></div><div><span class="home-member-label">THẺ THÀNH VIÊN</span><h3>${esc(tier.tier_name)}</h3></div><div class="home-member-bottom"><span>Mức giảm theo hạng</span><strong>${esc(Number(tier.discount_percent)||0)}<small>%</small></strong></div></div><p class="home-pass-caption">${esc(tier.description||'Áp dụng theo điều kiện giao dịch.')}</p></article>`).join('') : '<p>Chưa có hạng thành viên được công bố.</p>';
            } catch (_) { host.textContent = 'Chưa tải được quyền lợi thành viên. Bạn có thể xem lại trong tài khoản.'; }
        }
        async function loadBanners() {
            const imgEl = $('#campaignImg');
            const stageEl = $('#campaignStage');
            if (!imgEl || !stageEl) return;
            const campaignEl = imgEl.closest('.campaign');
            const fallbackSlide = {
                src: '/assets/images/landing-v218/ciao-churu-banner.webp',
                name: 'Súp thưởng Ciao Churu',
                link: '/shop',
                buttonText: 'Xem thêm ↗'
            };
            const slides = [];
            try {
                const data = await window.DataLoader.loadHomeBanners();
                const now = Date.now();
                for (const b of data || []) {
                    let url,link;
                    const rawImage = b.image_media_asset_id ? ('/api/media?action=read&id=' + encodeURIComponent(b.image_media_asset_id)) : b.image_url;
                    if (!rawImage) continue;
                    const normalizeBannerLink = (raw) => {
                        const map = {
                            '/pages/public/shop': '/shop',
                            '/pages/public/shop/': '/shop',
                            '/pages/shop': '/shop',
                            '/pages/shop/': '/shop',
                            '/pages/public/booking': '/booking',
                            '/pages/public/booking/': '/booking',
                            '/pages/services/booking': '/booking',
                            '/pages/services/booking/': '/booking',
                            '/pages/public/services': '/services',
                            '/pages/public/services/': '/services'
                        };
                        const clean = String(raw || '').trim();
                        return map[clean.toLowerCase()] || clean || '/services';
                    };
                    try {url=new URL(rawImage, location.origin);link=new URL(normalizeBannerLink(b.link),location.origin);}catch(_){continue;}
                    if (!['https:','http:'].includes(url.protocol) || /(^|\.)example\.(com|org|net)$/.test(url.hostname) || link.origin !== location.origin) continue;
                    if ((b.start_date && Date.parse(b.start_date)>now) || (b.end_date && Date.parse(b.end_date)<now)) continue;
                    const responsive = b.image_media_asset_id ? [640,1280,1720].map(w=>url.href+'&width='+w+' '+w+'w').join(', ') : '';
                    slides.push({src:b.image_media_asset_id?url.href+'&width=1720':url.href,srcset:responsive,name:b.title||'Ưu đãi PawPal',link:link.pathname+link.search});
                }
            } catch (_) {}

            if (campaignEl) campaignEl.classList.remove('is-loading');
            if (!grid.isConnected) return;

            const prev = $('#prevSlide'), next = $('#nextSlide');
            const total = slides.length;
            const cta = $('.book-inline');

            function renderFooter(slide, index, count) {
                const number = String(index + 1).padStart(2, '0');
                $('#slideName').textContent = slide.name;
                $('#slideNum').textContent = number;
                $('#slidePager').textContent = `${number} / ${String(count).padStart(2, '0')}`;
                cta.href = slide.link;
                cta.textContent = slide.buttonText || (slide.link.startsWith('/booking') ? 'Đặt lịch ngay ↗' : 'Khám phá dịch vụ ↗');
            }

            function showSingleSlide(slide) {
                const link = document.createElement('a');
                link.href = slide.link;
                link.style.display = 'block';
                link.append(imgEl);
                stageEl.replaceChildren(link);
                imgEl.alt = slide.name;
                imgEl.classList.toggle('campaign-img-fallback', slide === fallbackSlide);
                if (slide.srcset) imgEl.srcset = slide.srcset;
                else imgEl.removeAttribute('srcset');
                imgEl.src = slide.src;
                renderFooter(slide, 0, 1);
                [prev, next].forEach(b => { b.hidden = false; b.disabled = true; });
            }

            if (total < 2) {
                if (total === 1) {
                    imgEl.addEventListener('error', () => showSingleSlide(fallbackSlide), { once: true });
                }
                showSingleSlide(slides[0] || fallbackSlide);
                return;
            }

            // Infinite Sliding Track: [clone of last, slide 0, slide 1, ..., slide N-1, clone of first]
            const items = [slides[total - 1], ...slides, slides[0]];
            let trackPos = 1; // Start at slide 0 (offset -100%)
            let isAnimating = false;
            let autoplayTimer = null;
            const AUTOPLAY_DELAY = 5000;
            const EASING = 'transform 0.55s cubic-bezier(0.25, 1, 0.35, 1)';

            stageEl.innerHTML = `
                <div class="campaign-slider-track" id="campaignTrack" style="transform: translate3d(-100%, 0, 0);">
                    ${items.map((item, idx) => `
                        <div class="campaign-slide" data-slide-index="${idx}">
                            <a href="${esc(item.link)}" tabindex="-1">
                                <img ${idx === 1 ? 'id="campaignImg"' : ''}
                                     src="${esc(item.src)}"
                                     alt="${esc(item.name)}"
                                     class="campaign-img"
                                     fetchpriority="${idx === 1 ? 'high' : 'auto'}"
                                     decoding="async">
                            </a>
                        </div>
                    `).join('')}
                </div>
            `;

            const track = stageEl.querySelector('#campaignTrack');
            const images = [...track.querySelectorAll('img')];
            const failedSlides = new Set();
            images.forEach((image, index) => image.addEventListener('error', () => {
                const slide = items[index];
                if (failedSlides.has(slide)) return;
                failedSlides.add(slide);
                if (failedSlides.size === total) {
                    stopAutoplay();
                    showSingleSlide(fallbackSlide);
                    return;
                }
                // Update the original slide and any copy used to loop the carousel.
                images.forEach((candidate, position) => {
                    if (items[position] !== slide) return;
                    candidate.parentElement.href = fallbackSlide.link;
                    candidate.alt = fallbackSlide.name;
                    candidate.classList.add('campaign-img-fallback');
                    candidate.src = fallbackSlide.src;
                });
                updateFooter();
            }, { once: true }));

            function getRealIndex() {
                if (trackPos <= 0) return total - 1;
                if (trackPos >= items.length - 1) return 0;
                return trackPos - 1;
            }

            function updateFooter() {
                const realIdx = getRealIndex();
                const slide = slides[realIdx];
                renderFooter(failedSlides.has(slide) ? fallbackSlide : slide, realIdx, total);
            }

            function moveTo(pos, animated = true) {
                if (animated) {
                    isAnimating = true;
                    track.style.transition = EASING;
                } else {
                    track.style.transition = 'none';
                }
                trackPos = pos;
                track.style.transform = `translate3d(-${trackPos * 100}%, 0, 0)`;
                updateFooter();
            }

            function goNext() {
                if (isAnimating || !track.isConnected) return;
                moveTo(trackPos + 1, true);
                restartAutoplay();
            }

            function goPrev() {
                if (isAnimating || !track.isConnected) return;
                moveTo(trackPos - 1, true);
                restartAutoplay();
            }

            track.addEventListener('transitionend', () => {
                isAnimating = false;
                if (trackPos >= items.length - 1) {
                    moveTo(1, false);
                } else if (trackPos <= 0) {
                    moveTo(total, false);
                }
            });

            function startAutoplay() {
                if (autoplayTimer || !track.isConnected) return;
                autoplayTimer = setInterval(() => {
                    if (document.visibilityState !== 'hidden') {
                        goNext();
                    }
                }, AUTOPLAY_DELAY);
            }

            function stopAutoplay() {
                if (autoplayTimer) {
                    clearInterval(autoplayTimer);
                    autoplayTimer = null;
                }
            }

            function restartAutoplay() {
                stopAutoplay();
                startAutoplay();
            }

            [prev, next].forEach(b => { b.hidden = false; b.disabled = false; });
            prev.onclick = () => goPrev();
            next.onclick = () => goNext();

            updateFooter();
            startAutoplay();

            // Tạm dừng khi rê chuột hoặc chạm
            stageEl.addEventListener('mouseenter', stopAutoplay);
            stageEl.addEventListener('mouseleave', startAutoplay);

            // Vuốt cảm ứng trên màn hình cảm ứng / di động
            let touchStartX = 0;
            stageEl.addEventListener('touchstart', (e) => {
                stopAutoplay();
                touchStartX = e.changedTouches[0].screenX;
            }, { passive: true });

            stageEl.addEventListener('touchend', (e) => {
                const diff = touchStartX - e.changedTouches[0].screenX;
                if (Math.abs(diff) > 40) {
                    if (diff > 0) goNext();
                    else goPrev();
                }
                restartAutoplay();
            }, { passive: true });

            // Dừng autoplay khi tab bị ẩn để tiết kiệm tài nguyên
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') stopAutoplay();
                else startAutoplay();
            });
        }
        const entries = [...root.querySelectorAll('.pj-entry')];
        const photo = $('#pj-active-photo'), original = photo.src;
        const art = [...root.querySelectorAll('.v4-step img')].map(i => i.src);
        entries.forEach((entry,i) => entry.addEventListener('click', () => {
            entries.forEach(e => {e.classList.toggle('is-current', e===entry);e.setAttribute('aria-pressed',String(e===entry));});
            photo.src = i===0 ? original : art[i-1];photo.alt=entry.querySelector('strong').textContent+' — minh họa';
            $('#pj-photo-caption').textContent = `${String(i+1).padStart(2,'0')} / 03 · ${entry.querySelector('.pj-time').textContent} — ${entry.querySelector('strong').textContent}`;
        }));
        loadBanners();
        // Below-the-fold data and images should not compete with the first banner.
        const observer = new IntersectionObserver(entries => entries.forEach(entry=>{
            if(!entry.isIntersecting)return;
            observer.unobserve(entry.target);
            if(entry.target===grid)loadServices();
            else if(entry.target.id==='reviews')loadReviews();
            else loadTiers();
        }),{rootMargin:'200px'});
        observer.observe(grid);observer.observe($('#home-tiers'));observer.observe($('#reviews'));

        // Smooth inertia scroll (Lenis) + subtle below-the-fold reveal
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!reduceMotion && typeof window.Lenis === 'function' && !window.__pawpalLandingLenis && !window.__pawpalMainLenis) {
            try {
                const lenis = new window.Lenis({
                    duration: 1.05,
                    easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
                    smoothWheel: true,
                    wheelMultiplier: 0.95,
                    touchMultiplier: 1.2,
                    prevent: node => Boolean(node?.closest?.('#fabChatPanel, #fabImageLightbox, [data-lenis-prevent]'))
                });
                window.__pawpalLandingLenis = lenis;
                const raf = time => {
                    lenis.raf(time);
                    landingScrollFrame = requestAnimationFrame(raf);
                };
                landingScrollFrame = requestAnimationFrame(raf);
            } catch (_) {}
        }

        const revealTargets = [...root.querySelectorAll('section:not(.hero):not(.campaign), footer')];
        if (reduceMotion) {
            revealTargets.forEach(el => el.classList.remove('landing-reveal'));
        } else if (revealTargets.length) {
            const revealObs = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add('is-revealed');
                    revealObs.unobserve(entry.target);
                });
            }, { rootMargin: '0px 0px -40px 0px', threshold: 0.05 });
            revealTargets.forEach(el => {
                if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
                    el.classList.add('is-revealed');
                } else {
                    el.classList.add('landing-reveal');
                    revealObs.observe(el);
                }
            });
        }
    }
    document.addEventListener('DOMContentLoaded',init);
    document.addEventListener('page_navigated',init);
    document.addEventListener('auth_state_changed',()=>window.pawpalHomeRefreshWishlist?.());
    if (document.readyState !== 'loading') init();
})();
