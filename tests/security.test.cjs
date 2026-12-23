const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = file => fs.readFileSync(path.join(__dirname, '..', 'API', file), 'utf8');
class Element {
  constructor(tag = 'div', text = '') {
    this.tag = tag;
    this.value = '';
    this.style = {};
    this.children = [];
    this.listeners = {};
    this.textContent = text;
    this.classList = { add() {} };
  }
  set textContent(text) { this.children = []; this.text = String(text); }
  get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
  set innerHTML(html) {
    assert.equal(html, '', 'Only clearing a container with innerHTML is permitted');
    this.textContent = '';
  }
  appendChild(child) { this.children.push(child); return child; }
  addEventListener(event, listener) { this.listeners[event] = listener; }
}
const product = { id: 1, title: '<em>literal product</em>', price: 12.5,
  image: 'https://example.invalid/image.png', category: 'demo', quantity: 2 };

function setup(raw, script, fetchStub) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  let persisted = raw;
  const context = vm.createContext({
    URL, console, fetch: fetchStub || (() => { throw new Error('Unexpected network call'); }),
    localStorage: { getItem: () => persisted, setItem: (_key, value) => { persisted = value; } },
    document: { getElementById: get, createElement: tag => new Element(tag),
      createTextNode: text => new Element('#text', text) }
  });
  vm.runInContext(source('cart-storage.js'), context);
  if (script) vm.runInContext(source(script), context);
  return { get, context, eval: expression => vm.runInContext(expression, context), stored: () => persisted };
}

test('bad cached JSON, non-array values and denied storage return an empty cart', () => {
  for (const raw of ['{', '{}', 'null', '42']) assert.equal(setup(raw).eval('CartStorage.read(localStorage).length'), 0);
  assert.equal(setup(null).eval('CartStorage.read({getItem(){throw Error("denied")}}).length'), 0);
});
test('filters invalid price, id and quantity and defaults legacy quantity', () => {
  const bad = [{...product, price:'20'}, {...product, id:-1}, {...product, quantity:0}, {...product, quantity:1.5}, {...product, quantity:1000}, null];
  const { quantity, ...legacy } = product;
  const env = setup(JSON.stringify([...bad, product, legacy]));
  assert.equal(env.eval('CartStorage.read(localStorage).length'), 2);
  assert.equal(env.eval('CartStorage.read(localStorage)[1].quantity'), 1);
});
test('image URL validation omits insecure, malformed and credential-bearing URLs', () => {
  for (const image of ['javascript:ignored', 'http://example.invalid/x', '/relative', 'https://name@example.invalid/']) {
    const env = setup(JSON.stringify([{...product, image}]));
    assert.equal(env.eval('CartStorage.read(localStorage)[0].image'), '');
  }
  assert.equal(setup(JSON.stringify([product])).eval('CartStorage.read(localStorage)[0].image'), product.image);
});
test('cart page rejects invalid quantity values and accepts positive integer', () => {
  const env = setup(JSON.stringify([product]), 'cart.js');
  for (const value of ['', '1.5', 'NaN', '-1', '1000', '1x']) {
    env.context.input = { target: { value } };
    env.eval('updateQuantity(input, 0)');
    assert.equal(JSON.parse(env.stored())[0].quantity, 2);
  }
  env.context.input = { target: { value: '3' } };
  env.eval('updateQuantity(input, 0)');
  assert.equal(JSON.parse(env.stored())[0].quantity, 3);
  assert.match(env.get('total-price').textContent, /37\.50/);
});
test('catalog uses normalized data without contacting live services, limits increment', async () => {
  const env = setup(JSON.stringify([{...product, quantity:999}]), 'app.js', async () => ({
    ok: true, json: async () => [product, {...product, id:2, price:'invalid'}]
  }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.eval('products.length'), 1);
  assert.equal(env.get('product-list').children.length, 1);
  env.eval('addToCart(products[0])');
  assert.equal(JSON.parse(env.stored())[0].quantity, 999);
});
test('confirmation writes catalog and customer markup literally, preserves total and clears only on valid demo submission', () => {
  const env = setup(JSON.stringify([product]), 'confirmation.js');
  assert.match(env.get('order-summary').textContent, /<em>literal product<\/em>/);
  assert.match(env.get('order-summary').textContent, /25\.00/);
  assert.equal(env.get('order-summary').children[0].children[0].children[0].tag, 'strong');
  env.get('name').value = '<b>literal customer</b>';
  env.get('payment-method').value = 'constructor';
  const submit = env.get('confirmation-form').listeners.submit;
  submit({preventDefault(){}});
  assert.match(env.get('confirmation-message').textContent, /non valide/);
  assert.equal(JSON.parse(env.stored()).length, 1);
  env.get('payment-method').value = 'bank-transfer';
  submit({preventDefault(){}});
  assert.match(env.get('confirmation-message').textContent, /<b>literal customer<\/b>/);
  assert.match(env.get('confirmation-message').textContent, /aucun paiement réel/);
  assert.deepEqual(JSON.parse(env.stored()), []);
});
test('confirmation will not accept an empty or corrupt cart', () => {
  const env = setup('invalid', 'confirmation.js');
  env.get('payment-method').value = 'paypal';
  env.get('confirmation-form').listeners.submit({preventDefault(){}});
  assert.match(env.get('confirmation-message').textContent, /panier est vide/);
});
test('all pages load shared cart logic before page scripts', () => {
  for (const [html, script] of [['index.html','app.js'],['cart.html','cart.js'],['confirmation.html','confirmation.js']]) {
    const content = source(html);
    assert.ok(content.indexOf('src="cart-storage.js"') >= 0);
    assert.ok(content.indexOf('src="cart-storage.js"') < content.indexOf('src="' + script + '"'));
  }
});
