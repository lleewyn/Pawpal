const loadApi = () => import('../api/api.js');

export function createCatalogWishlist(kind) {
    const isService = kind === 'service';
    const idsKey = isService ? 'serviceIds' : 'productIds';
    const listSelector = isService ? '#servicesGrid' : '#productsGrid';
    const buttonSelector = `.${kind}-wishlist-btn`;
    let active;
    let watching = false;

    function currentOwner() {
        try { return String(JSON.parse(localStorage.getItem('pawpal_current_user'))?.id || ''); }
        catch { return ''; }
    }

    function isCurrent(session) {
        return active === session && currentOwner() === session.owner;
    }

    function updateButtons() {
        document.querySelectorAll(`${listSelector} ${buttonSelector}`).forEach(button => {
            const id = isService ? button.dataset.serviceId : button.dataset.productId;
            const saved = active.saved.has(id);
            button.classList.toggle('active', saved);
            button.setAttribute('aria-pressed', String(saved));
            button.disabled = active.pending.has(id);
        });
    }

    function setSaved(session, id, saved) {
        if (saved) session.saved.add(id);
        else session.saved.delete(id);
    }

    async function load(session) {
        try {
            const { API } = await loadApi();
            if (!isCurrent(session)) return;
            const wishlist = await API.getUserWishlist(session.owner);
            if (!isCurrent(session)) return;
            session.saved = new Set((wishlist?.[idsKey] || []).map(String));
            // A write may finish while the initial read is still returning an older snapshot.
            session.confirmed.forEach((saved, id) => setSaved(session, id, saved));
            updateButtons();
        } catch {
            // A wishlist read failure does not affect the catalog or a later save attempt.
        } finally {
            session.confirmed = null;
        }
    }

    function syncOwner() {
        const owner = currentOwner();
        if (owner === active?.owner) return;
        active = { owner, saved: new Set(), pending: new Set(), confirmed: new Map() };
        updateButtons();
        if (owner) void load(active);
    }

    return {
        start() {
            if (!watching) {
                watching = true;
                document.addEventListener('auth_state_changed', syncOwner);
                window.addEventListener('storage', event => {
                    if (!event.key || event.key === 'pawpal_current_user') syncOwner();
                });
                window.addEventListener('pageshow', syncOwner);
            }
            syncOwner();
        },
        updateButtons,
        async toggle(id) {
            syncOwner();
            const session = active;
            if (!session.owner) return { signIn: true };
            if (session.pending.has(id)) return null;
            session.pending.add(id);
            updateButtons();
            try {
                const { API } = await loadApi();
                if (!isCurrent(session)) return null;
                const result = await API.toggleWishlist(session.owner, id, isService);
                if (!isCurrent(session)) return null;
                if (!result?.success) throw new Error(result?.error || 'Chưa lưu được yêu thích. Vui lòng thử lại.');
                const saved = result.action === 'added';
                session.confirmed?.set(id, saved);
                setSaved(session, id, saved);
                return { saved };
            } catch (error) {
                if (isCurrent(session)) throw error;
                return null;
            } finally {
                session.pending.delete(id);
                if (isCurrent(session)) updateButtons();
            }
        }
    };
}
