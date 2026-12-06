/**
 * PawPal Journal — trang đọc bài viết.
 * Không dựng phản hồi/bình luận giả, không tự gán học vị hoặc chứng chỉ.
 */
(function () {
    'use strict';

    const BLOG_PATH = '/blog';

    function byId(id) {
        return document.getElementById(id);
    }

    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, (character) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[character]));
    }

    function safeUrl(raw) {
        const str = String(raw || '').trim();
        if (!str) return '';
        try {
            const parsed = new URL(str, window.location.origin);
            if (!['https:', 'http:'].includes(parsed.protocol)) return '';
            return parsed.href;
        } catch {
            return '';
        }
    }

    function dateVN(dateValue) {
        if (!dateValue) return '';
        const date = new Date(dateValue);
        if (!Number.isFinite(date.valueOf())) return '';
        return new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric'
        }).format(date);
    }

    function articleUrl(blog) {
        return '/pages/public/blog-detail/blog-detail.html?slug=' + encodeURIComponent(blog.slug || '');
    }

    function createElement(tag, className, textValue) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (textValue != null) el.textContent = String(textValue);
        return el;
    }

    /** Sanitize rich article HTML while retaining editorial markup and images. */
    function sanitizeArticleContent(rawHtml) {
        const parsed = new DOMParser().parseFromString(String(rawHtml ?? ''), 'text/html');
        const allowed = new Set([
            'P', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'EM', 'STRONG', 'B', 'I',
            'BLOCKQUOTE', 'BR', 'HR', 'A', 'IMG', 'FIGURE', 'FIGCAPTION',
            'DIV', 'SPAN', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'SUP', 'SUB'
        ]);
        const dropEntirely = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'SVG', 'MATH']);

        function cleanse(node) {
            for (const child of Array.from(node.childNodes)) {
                if (child.nodeType === Node.COMMENT_NODE) {
                    child.remove();
                    continue;
                }
                if (child.nodeType !== Node.ELEMENT_NODE) continue;
                const tag = child.tagName.toUpperCase();
                if (dropEntirely.has(tag)) {
                    child.remove();
                    continue;
                }
                if (!allowed.has(tag)) {
                    child.replaceWith(...Array.from(child.childNodes));
                    cleanse(node);
                    continue;
                }
                const originalHref = child.getAttribute('href');
                const originalSrc = child.getAttribute('src');
                const originalAlt = child.getAttribute('alt');
                const originalClass = child.getAttribute('class');
                for (const attribute of Array.from(child.attributes)) child.removeAttribute(attribute.name);
                if (tag === 'A') {
                    const href = safeUrl(originalHref);
                    if (href) {
                        child.setAttribute('href', href);
                        if (new URL(href).origin !== window.location.origin) {
                            child.setAttribute('target', '_blank');
                            child.setAttribute('rel', 'noopener noreferrer');
                        }
                    }
                }
                if (tag === 'IMG') {
                    const src = safeUrl(originalSrc);
                    if (!src) {
                        child.remove();
                        continue;
                    }
                    child.setAttribute('src', src);
                    child.setAttribute('alt', originalAlt || 'Hình minh họa bài viết');
                    child.setAttribute('loading', 'lazy');
                    child.setAttribute('decoding', 'async');
                }
                if (tag === 'P' && originalClass?.split(/\s+/).includes('lead')) child.classList.add('lead');
                if (tag === 'DIV' && originalClass?.split(/\s+/).includes('expert-tip-box')) child.classList.add('expert-tip-box');
                cleanse(child);
            }
        }

        cleanse(parsed.body);
        return parsed.body.innerHTML;
    }

    async function getArticle(slug, id) {
        const client = (typeof window.getSupabaseClient === 'function' && window.getSupabaseClient()) || window.SupabaseClient;
        if (client && (slug || id)) {
            let request = client.from('blog_post').select('id,title,slug,summary,content,thumbnail_url,thumbnail_media_asset_id,publish_at,created_at,view_count,blog_category(category_name)')
                .in('status', ['published', 'PUBLISHED', 'dang_hien_thi', 'da_xuat_ban']);
            request = slug ? request.eq('slug', slug) : request.eq('id', id);
            const { data, error } = await request.maybeSingle();
            if (error) throw error;
            if (data) {
                const root = window.pawpalGetRootPath ? window.pawpalGetRootPath() : '/';
                const image = data.thumbnail_url || '';
                return {
                    blog: {
                        id: data.id,
                        title: data.title,
                        slug: data.slug,
                        summary: data.summary,
                        content: data.content,
                        thumbnail: data.thumbnail_media_asset_id?'/api/media?action=read&id='+encodeURIComponent(data.thumbnail_media_asset_id):image && !image.startsWith('http') ? root + image.replace(/^\/+/, '') : image,
                        author: data.author || 'PawPal',
                        date: data.publish_at || data.created_at,
                        viewCount: data.view_count,
                        categoryName: data.blog_category?.category_name || 'Cẩm nang',
                        categorySlug: data.blog_category?.category_name?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || ''
                    }
                };
            }
        }
        return { blog: null };
    }

    function showToast(message, error = false) {
        const container = byId('toastContainer') || document.body;
        const toast = createElement('div', `journal-toast ${error ? 'is-error' : ''}`, message);
        toast.setAttribute('role', error ? 'alert' : 'status');
        container.append(toast);
        window.setTimeout(() => toast.remove(), 3300);
    }

    function setupShare() {
        byId('btnCopyLink')?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(window.location.href);
                showToast('Đã sao chép liên kết bài viết.');
            } catch {
                showToast('Không thể sao chép liên kết trên trình duyệt này.', true);
            }
        });
        byId('btnShareFB')?.addEventListener('click', () => {
            const link = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`;
            window.open(link, '_blank', 'noopener,noreferrer,width=700,height=580');
        });
        byId('sidebarSearchForm')?.addEventListener('submit', (event) => {
            event.preventDefault();
            const value = byId('sidebarSearchInput')?.value.trim();
            if (value) window.location.assign(`${BLOG_PATH}?search=${encodeURIComponent(value)}`);
        });
    }

    function setupReadProgress() {
        const bar = byId('readingProgressBar');
        if (!bar) return;
        let pending = false;
        function updateProgress() {
            pending = false;
            const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
            bar.value = maxScroll > 0 ? Math.min(100, Math.max(0, window.scrollY / maxScroll * 100)) : 0;
        }
        window.addEventListener('scroll', () => {
            if (pending) return;
            pending = true;
            requestAnimationFrame(updateProgress);
        }, { passive: true });
        window.addEventListener('resize', updateProgress);
        updateProgress();
    }

    function setupTOC(articleElement) {
        const nav = byId('toc-nav');
        const card = byId('tocSidebarCard');
        if (!nav || !articleElement) return;
        nav.replaceChildren();
        const headings = Array.from(articleElement.querySelectorAll('h2, h3'));
        card.hidden = headings.length === 0;
        headings.forEach((heading, index) => {
            heading.id = heading.id || `section-${index + 1}`;
            const anchor = createElement('a', `toc-nav-link ${heading.tagName === 'H3' ? 'is-child' : ''}`, heading.textContent);
            anchor.href = `#${heading.id}`;
            anchor.addEventListener('click', (event) => {
                event.preventDefault();
                heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
                history.replaceState(null, '', `#${encodeURIComponent(heading.id)}`);
            });
            nav.append(anchor);
        });
        if (typeof IntersectionObserver === 'undefined' || !headings.length) return;
        const links = Array.from(nav.querySelectorAll('a'));
        const observer = new IntersectionObserver((entries) => {
            const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            if (!visible.length) return;
            links.forEach((anchor) => anchor.classList.toggle('active', anchor.getAttribute('href') === '#' + visible[0].target.id));
        }, { rootMargin: '-115px 0px -58% 0px', threshold: 0 });
        headings.forEach((heading) => observer.observe(heading));
    }

    function renderArticle(blog) {
        byId('blog-title').textContent = blog.title || 'Bài viết PawPal';
        byId('breadcrumbCurrentTitle').textContent = blog.title || 'Bài viết';
        byId('blogCategoryBadge').textContent = blog.categoryName || 'Cẩm nang';
        byId('blogAuthorName').textContent = blog.author || 'PawPal';
        document.title = `${blog.title || 'Cẩm nang'} | PawPal Journal`;
        const words = String(blog.content || '').replace(/<[^>]*>/g, '').trim().length;
        const duration = blog.readingTime || (words ? `${Math.max(1, Math.ceil(words / 1000))} phút đọc ước tính` : 'Bài viết');
        const views = Number(blog.viewCount ?? blog.view_count);
        const parts = [dateVN(blog.date), duration];
        if (Number.isFinite(views)) parts.push(`${Math.max(0, views).toLocaleString('vi-VN')} lượt xem`);
        byId('blogMetaStats').textContent = parts.filter(Boolean).join(' · ');

        const cover = byId('blog-hero-cover');
        cover.replaceChildren();
        const coverSrc = safeUrl(blog.thumbnail || blog.thumbnail_url);
        if (coverSrc) {
            const image = createElement('img', 'blog-hero-cover-img');
            image.src = coverSrc;
            image.alt = blog.title || 'Hình ảnh bài viết';
            image.loading = 'eager';
            image.decoding = 'async';
            image.addEventListener('error', () => {
                cover.classList.add('missing-cover');
                image.remove();
            }, { once: true });
            cover.append(image);
        } else {
            cover.hidden = true;
        }

        const article = byId('blog-content');
        const content = String(blog.content || '').trim();
        article.innerHTML = content ? sanitizeArticleContent(content) : '<p>Nội dung bài viết đang được cập nhật.</p>';
        setupTOC(article);

        const tags = byId('tagsList');
        tags.replaceChildren();
        const category = String(blog.categoryName || '').trim();
        if (category) {
            const tag = createElement('a', 'btn-tag-chip', category);
            tag.href = BLOG_PATH + '?search=' + encodeURIComponent(category);
            tags.append(tag);
        } else {
            byId('blog-tags').hidden = true;
        }
    }

    function renderTrending(articles, currentId) {
        const box = byId('sidebarTrendingList');
        if (!box) return;
        const pool = articles.filter((item) => item.id !== currentId && Number.isFinite(Number(item.viewCount ?? item.view_count)));
        pool.sort((a, b) => Number(b.viewCount ?? b.view_count) - Number(a.viewCount ?? a.view_count));
        if (!pool.length) {
            box.innerHTML = '<p class="sidebar-note">Bạn có thể tìm thêm các bài viết trong Cẩm nang PawPal.</p>';
            return;
        }
        box.innerHTML = pool.slice(0, 4).map((item, index) => `
            <a class="trending-item-row" href="${esc(articleUrl(item))}">
                <span class="trending-num-badge">${String(index + 1).padStart(2, '0')}</span>
                <span class="trending-row-info"><span class="trending-row-title">${esc(item.title)}</span>
                <span class="trending-row-meta">${Number(item.viewCount ?? item.view_count).toLocaleString('vi-VN')} lượt xem</span></span>
            </a>`).join('');
    }

    function renderRelated(articles, currentBlog) {
        const box = byId('related-posts-container');
        if (!box) return;
        const candidates = articles.filter((item) => item.id !== currentBlog.id);
        const ordered = [
            ...candidates.filter((a) => a.categorySlug && a.categorySlug === currentBlog.categorySlug),
            ...candidates.filter((a) => !a.categorySlug || a.categorySlug !== currentBlog.categorySlug)
        ].slice(0, 3);
        if (!ordered.length) {
            box.innerHTML = '<p class="related-empty">Chưa có bài viết liên quan. Hãy khám phá thêm trong Cẩm nang PawPal.</p>';
            return;
        }
        box.innerHTML = ordered.map((item) => {
            const imgSrc = safeUrl(item.thumbnail || item.thumbnail_url);
            const picture = imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(item.title)}" loading="lazy" decoding="async">` : '<span class="related-img-fallback">PawPal Journal</span>';
            return `<div class="col-md-4"><a class="related-article-card" href="${esc(articleUrl(item))}">
                <div class="related-card-media">${picture}</div>
                <div class="related-card-body">
                    <p class="related-card-meta">${esc(item.categoryName || 'Cẩm nang')} · ${esc(dateVN(item.date))}</p>
                    <h3 class="related-card-title">${esc(item.title)}</h3>
                    <p class="related-card-excerpt">${esc(item.summary || '')}</p>
                </div>
            </a></div>`;
        }).join('');
    }

    function setupArticleComments(blog) {
        const client = window.getSupabaseClient?.() || window.SupabaseClient;
        const form = byId('blogCommentForm');
        const login = byId('blogCommentLogin');
        const input = byId('blogCommentText');
        const submit = byId('blogCommentSubmit');
        const feedback = byId('blogCommentFeedback');
        const list = byId('blogCommentList');
        const status = byId('blogCommentListStatus');
        const more = byId('blogCommentMore');
        const returnUrl = `/blog-detail?${new URLSearchParams({ slug: blog.slug })}#blogComments`;
        login.href = `/login?${new URLSearchParams({ redirect: returnUrl })}`;
        byId('blogComments').hidden = false;

        let owner = null, pending = null, sending = false, cursor = null;
        let authVersion = 0, listVersion = 0;
        async function refreshAuth() {
            const version = ++authVersion;
            const result = await client?.auth?.getSession().catch(() => null);
            if (version !== authVersion) return;
            const newOwner = result?.data?.session?.user?.id || null;
            if (newOwner !== owner) {
                pending = null;
                form.reset();
                feedback.textContent = '';
                owner = newOwner;
            }
            form.hidden = !owner;
            login.hidden = Boolean(owner);
        }

        async function loadComments(append = false) {
            const version = ++listVersion;
            const before = append ? cursor : null;
            more.disabled = true;
            status.textContent = 'Đang tải bình luận…';
            try {
                const { data, error } = await client.rpc('blog_comments_page', {
                    p_post: blog.id, p_before_at: before?.created_at ?? null, p_before_id: before?.id ?? null
                });
                if (version !== listVersion) return;
                if (error || !Array.isArray(data)) throw error || Error('invalid_comments');
                const page = data.slice(0, 10);
                if (!append) list.replaceChildren();
                for (const comment of page) {
                    const item = createElement('li', 'blog-comment-item');
                    const meta = createElement('div', 'blog-comment-meta');
                    const date = createElement('time', null, dateVN(comment.created_at));
                    date.dateTime = comment.created_at;
                    meta.append(createElement('strong', null, comment.display_name || 'Khách PawPal'), date);
                    item.append(meta, createElement('p', 'blog-comment-text', comment.content));
                    list.append(item);
                }
                cursor = data.length > 10 ? page.at(-1) : null;
                more.hidden = !cursor;
                more.textContent = 'Xem thêm bình luận';
                status.textContent = list.childElementCount ? '' : 'Chưa có bình luận.';
            } catch {
                if (version !== listVersion) return;
                cursor = before;
                status.textContent = 'Không tải được bình luận.';
                more.hidden = false;
                more.textContent = 'Thử lại';
            } finally {
                if (version === listVersion) more.disabled = false;
            }
        }

        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!owner || sending) return;
            const content = input.value.trim();
            if (content.length < 2 || content.length > 2000) {
                feedback.textContent = 'Nhập bình luận từ 2 đến 2.000 ký tự.';
                input.focus();
                return;
            }
            const author = owner;
            if (pending?.content !== content) pending = { id: crypto.randomUUID(), content };
            const requestId = pending.id;
            sending = input.readOnly = submit.disabled = true;
            feedback.textContent = 'Đang đăng bình luận…';
            try {
                const session = await client.auth.getSession();
                if (author !== owner || session.data?.session?.user?.id !== author) {
                    await refreshAuth();
                    return;
                }
                const { data, error } = await client.rpc('create_blog_comment', { p_post: blog.id, p_id: requestId, p_content: content });
                if (error || data !== requestId) throw error || Error('invalid_comment_result');
                if (author === owner) {
                    pending = null;
                    form.reset();
                    feedback.textContent = 'Đã đăng bình luận.';
                }
                await loadComments();
            } catch (error) {
                if (author !== owner) return;
                if (error.code === '42501') feedback.textContent = 'Vui lòng đăng nhập bằng tài khoản khách hàng để bình luận.';
                else if (error.message === 'blog_post_unavailable') feedback.textContent = 'Bài viết này hiện không nhận bình luận.';
                else feedback.textContent = 'Chưa xác nhận được bình luận đã đăng. Bạn có thể thử lại.';
            } finally {
                sending = input.readOnly = submit.disabled = false;
            }
        });
        more.addEventListener('click', () => void loadComments(Boolean(cursor)));
        document.addEventListener('auth_state_changed', refreshAuth);
        void refreshAuth();
        void loadComments();
    }

    async function initBlogDetail() {
        const query = new URLSearchParams(window.location.search);
        const slug = query.get('slug');
        const id = query.get('id');
        setupShare();
        setupReadProgress();
        try {
            if (!slug && !id) {
                throw new Error('Không có mã bài viết');
            }
            const { blog } = await getArticle(slug, id);
            if (!blog) {
                byId('blog-title').textContent = 'Không tìm thấy bài viết';
                byId('breadcrumbCurrentTitle').textContent = 'Không tìm thấy bài viết';
                byId('blog-content').innerHTML = '<p>Bài viết này không có sẵn. <a href="/blog">Quay về Cẩm nang</a>.</p>';
                byId('blogHeroCatWrap').hidden = true;
                byId('blog-hero-cover').hidden = true;
            } else {
                renderArticle(blog);
                setupArticleComments(blog);
                const loader = window.DataLoader;
                if (loader) loader.whenNearViewport(byId('sidebarTrendingList') || byId('related-posts-container'), () => {
                    void loader.loadBlogs({includeContent:false}).then(others => {
                        renderTrending(others, blog.id);
                        renderRelated(others, blog);
                    }).catch(() => {
                        renderTrending([], blog.id);
                        renderRelated([], blog);
                    });
                });
            }
        } catch (error) {
            console.error('Lỗi tải bài viết:', error);
            byId('blog-title').textContent = 'Chưa thể tải bài viết';
            byId('breadcrumbCurrentTitle').textContent = 'Không thể tải nội dung';
            byId('blog-content').innerHTML = '<p>Dữ liệu Cẩm nang chưa khả dụng. Bạn có thể <a href="/blog">quay lại danh sách bài viết</a> và thử lại sau.</p>';
            byId('blog-hero-cover').hidden = true;
            byId('blogComments').hidden = true;
        } finally {
            const main = document.querySelector('.blog-detail-main');
            main?.classList.remove('blog-loading');
            main?.setAttribute('aria-busy', 'false');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initBlogDetail, { once: true });
    } else {
        initBlogDetail();
    }
})();
