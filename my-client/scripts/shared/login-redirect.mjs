export function safeLoginTarget(value, origin) {
    try {
        const url = new URL(value, origin);
        const allowed = ['/pages/user/', '/pages/user', '/user', '/user/', '/blog-detail', '/pages/public/blog-detail/blog-detail.html'];
        if (!value || url.origin !== origin || !allowed.includes(url.pathname)) return '/pages/user/#profile';
        return url.pathname + url.search + url.hash;
    } catch { return '/pages/user/#profile'; }
}
export function consumeLoginTarget(storage, origin, queryTarget) {
    const stored = storage.getItem('pawpal_redirect_after_login');
    storage.removeItem('pawpal_redirect_after_login');
    return safeLoginTarget(stored || queryTarget, origin);
}
