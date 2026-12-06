export const checkoutVariantId = item => String(item.variant_id || item.variantId || item.product_variant_id || item.id || '').toLowerCase();

export function findCheckoutVariant(products, id) {
    const product = products.find(item => item.variants?.some(variant => checkoutVariantId(variant) === id));
    return { product, variant: product?.variants.find(variant => checkoutVariantId(variant) === id) };
}

export function checkoutVariantControl(products, items, item, change) {
    const id = checkoutVariantId(item), {product,variant} = findCheckoutVariant(products,id);
    if (!variant || !product.variants.some(option => checkoutVariantId(option) !== id)) return null;
    const label = document.createElement('label');
    label.className = 'checkout-variant-field';
    const select = document.createElement('select');
    select.className = 'checkout-variant-select';
    select.setAttribute('aria-label', `Phân loại ${product.name}`);
    const quantity = Number(item.quantity);
    for (const option of product.variants) {
        const optionId = checkoutVariantId(option);
        const inCheckout = items.find(line => checkoutVariantId(line) === optionId)?.quantity || 0;
        const unavailable = optionId !== id && !(Number(option.stock) >= quantity + Number(inCheckout));
        const choice = new Option(option.name + (unavailable ? (option.stock > 0 ? ' · Không đủ tồn kho' : ' · Hết hàng') : ''), optionId);
        choice.disabled = unavailable;
        select.add(choice);
    }
    select.value = id;
    select.addEventListener('input', event => event.stopPropagation());
    select.onchange = async event => {
        event.stopPropagation();
        const target = product.variants.find(option => checkoutVariantId(option) === select.value);
        if (!target || checkoutVariantId(target) === id) return;
        select.disabled = true;
        try { await change(product,target); }
        finally { if (select.isConnected) { select.value = id; select.disabled = false; } }
    };
    label.append('Phân loại',select);
    return label;
}
