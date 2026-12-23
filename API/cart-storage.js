// Untrusted catalog responses and persisted cart entries are data, not markup.
const CartStorage = (() => {
  const MAX_QUANTITY = 999;
  const isQuantity = value => Number.isSafeInteger(value) && value >= 1 && value <= MAX_QUANTITY;
  function normalizeProduct(value) {
    if (!value || typeof value !== 'object' || !Number.isSafeInteger(value.id) ||
        value.id < 1 || typeof value.title !== 'string' ||
        typeof value.price !== 'number' || !Number.isFinite(value.price) ||
        value.price < 0 || value.price > Number.MAX_SAFE_INTEGER / (100 * MAX_QUANTITY)) return null;
    let image = '';
    if (typeof value.image === 'string') {
      try {
        const url = new URL(value.image);
        if (url.protocol === 'https:' && !url.username && !url.password) image = url.href;
      } catch { /* Invalid URL: omit the image. */ }
    }
    return {
      id: value.id, title: value.title, price: value.price, image,
      category: typeof value.category === 'string' ? value.category : '',
      description: typeof value.description === 'string' ? value.description : ''
    };
  }
  function readSnapshot(storage) {
    let raw;
    try {
      raw = (storage ?? globalThis.localStorage).getItem('cart');
    } catch {
      return null; // Unavailable storage is not an empty cart.
    }
    try {
      const values = JSON.parse(raw);
      if (!Array.isArray(values)) return [];
      const seen = new Set();
      return values.flatMap(value => {
        const product = normalizeProduct(value);
        const quantity = value?.quantity === undefined ? 1 : value.quantity;
        if (!product || !isQuantity(quantity) || seen.has(product.id)) return [];
        seen.add(product.id);
        return [{ ...product, quantity }];
      });
    } catch {
      return [];
    }
  }
  const read = storage => readSnapshot(storage) ?? [];
  const sameCart = (first, second) => JSON.stringify(first) === JSON.stringify(second);
  function save(expected, next, storage) {
    try {
      const target = storage ?? globalThis.localStorage;
      const current = readSnapshot(target);
      if (current === null) return { status: 'unavailable' };
      if (!sameCart(expected, current)) return { status: 'stale', cart: current };
      target.setItem('cart', JSON.stringify(next));
      return { status: 'saved' };
    } catch {
      return { status: 'unavailable' };
    }
  }
  return Object.freeze({ MAX_QUANTITY, isQuantity, normalizeProduct, read, readSnapshot, sameCart, save });
})();
