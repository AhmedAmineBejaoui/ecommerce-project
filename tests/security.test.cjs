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

function setup(raw, script, fetchStub, options = {}) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  let persisted = raw;
  const context = vm.createContext({
    URL, console, fetch: fetchStub || (() => { throw new Error('Unexpected network call'); }),
    get localStorage() {
      if (options.denied) throw new Error('Storage denied');
      return { getItem: () => persisted, setItem: (_key, value) => {
        if (options.writeDenied) throw new Error('Write denied');
        persisted = value;
      } };
    },
    document: { getElementById: get, createElement: tag => new Element(tag),
      createTextNode: text => new Element('#text', text) }
  });
  vm.runInContext(source('cart-storage.js'), context);
  if (script) vm.runInContext(source(script), context);
  return { get, context, eval: expression => vm.runInContext(expression, context), stored: () => persisted, externalWrite: value => { persisted = value; } };
}

test('bad cached JSON, non-array values and denied storage return an empty cart', () => {
  for (const raw of ['{', '{}', 'null', '42']) assert.equal(setup(raw).eval('CartStorage.read(localStorage).length'), 0);
  assert.equal(setup(null).eval('CartStorage.read({getItem(){throw Error("denied")}}).length'), 0);
});
test('filters invalid price, id and quantity and defaults legacy quantity', () => {
  const bad = [{...product, price:'20'}, {...product, id:-1}, {...product, quantity:0}, {...product, quantity:1.5}, {...product, quantity:1000}, null];
  const { quantity, ...legacy } = product;
  const env = setup(JSON.stringify([...bad, product, {...legacy,id:2}]));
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

test('denied storage getter does not stop catalog, cart or checkout scripts', async () => {
  const app = setup(null, 'app.js', async () => ({ok:true,json:async()=>[product]}), {denied:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.eval('products.length'),1);
  app.eval('addToCart(products[0])');
  assert.equal(app.eval('cart.length'),0);
  assert.match(app.get('cart-status').textContent,/ne peut pas/);
  const cart = setup(null, 'cart.js', undefined, {denied:true});
  assert.equal(cart.eval('cart.length'),0);
  const checkout = setup(null, 'confirmation.js', undefined, {denied:true});
  checkout.get('confirmation-form').listeners.submit({preventDefault(){}});
  assert.match(checkout.get('confirmation-message').textContent,/inaccessible/);
});
test('failed writes leave catalog and cart counts and item data unchanged', async () => {
  const initial = JSON.stringify([product]);
  const app = setup(initial,'app.js', async()=>({ok:true,json:async()=>[product]}), {writeDenied:true});
  await new Promise(resolve=>setImmediate(resolve));
  app.eval('addToCart(products[0])');
  assert.equal(app.eval('cart[0].quantity'),2);
  assert.equal(app.get('cart-items-count').textContent,'2');
  const cart=setup(initial,'cart.js',undefined,{writeDenied:true});
  cart.context.input={target:{value:'5'}};
  cart.eval('updateQuantity(input,0)');
  cart.eval('removeFromCart(0)');
  assert.equal(cart.eval('cart[0].quantity'),2);
  assert.equal(cart.get('cart-items-count').textContent,'2');
  assert.equal(cart.stored(),initial);
  assert.match(cart.get('checkout-message').textContent,/ne peut pas/);
});
test('checkout on write failure retains snapshot and does not claim success',()=>{
  const initial=JSON.stringify([product]);
  const env=setup(initial,'confirmation.js',undefined,{writeDenied:true});
  env.get('payment-method').value='paypal';
  env.get('confirmation-form').listeners.submit({preventDefault(){}});
  assert.equal(env.stored(),initial);
  assert.equal(env.eval('cart.length'),1);
  assert.match(env.get('order-summary').textContent,/25\.00/);
  assert.match(env.get('confirmation-message').textContent,/ne peut pas/);
  assert.doesNotMatch(env.get('confirmation-message').textContent,/Merci/);
});
test('stale checkout refreshes summary and requires another explicit confirmation',()=>{
  const env=setup(JSON.stringify([product]),'confirmation.js');
  const newProduct={...product,id:2,title:'New product',quantity:1};
  env.externalWrite(JSON.stringify([product,newProduct]));
  env.get('payment-method').value='paypal';
  const submit=env.get('confirmation-form').listeners.submit;
  submit({preventDefault(){}});
  assert.equal(JSON.parse(env.stored()).length,2);
  assert.match(env.get('order-summary').textContent,/New product/);
  assert.match(env.get('confirmation-message').textContent,/Vérifiez-le/);
  submit({preventDefault(){}});
  assert.deepEqual(JSON.parse(env.stored()),[]);
});
test('stale catalog and cart changes refresh rather than overwrite storage',async()=>{
  const app=setup(JSON.stringify([product]),'app.js',async()=>({ok:true,json:async()=>[product]}));
  await new Promise(resolve=>setImmediate(resolve));
  const current=JSON.stringify([{...product,quantity:8}]);
  app.externalWrite(current);
  app.eval('addToCart(products[0])');
  assert.equal(app.eval('cart[0].quantity'),8);
  assert.equal(app.stored(),current);
  const cart=setup(current,'cart.js');
  const changed=JSON.stringify([{...product,quantity:9}]);
  cart.externalWrite(changed);
  cart.eval('removeFromCart(0)');
  assert.equal(cart.eval('cart[0].quantity'),9);
  assert.equal(cart.stored(),changed);
});

test('duplicate cached product IDs keep the first valid row and cannot bypass the quantity cap', () => {
  const items=[{...product,quantity:0},{...product,quantity:999},{...product,quantity:999},{...product,id:2,quantity:1}];
  const env=setup(JSON.stringify(items),'cart.js');
  assert.equal(env.eval('cart.length'),2);
  assert.equal(env.eval('cart[0].quantity'),999);
  assert.equal(env.get('cart-items-count').textContent,'1000');
});
test('a stale maximum quantity refreshes before applying the cap',async()=>{
  const app=setup(JSON.stringify([{...product,quantity:999}]),'app.js',async()=>({ok:true,json:async()=>[product]}));
  await new Promise(resolve=>setImmediate(resolve));
  const current=JSON.stringify([{...product,quantity:1}]);
  app.externalWrite(current);
  app.eval('addToCart(products[0])');
  assert.equal(app.eval('cart[0].quantity'),1);
  assert.equal(app.stored(),current);
  assert.match(app.get('cart-status').textContent,/Réessayez/);
  app.eval('addToCart(products[0])');
  assert.equal(JSON.parse(app.stored())[0].quantity,2);
});
