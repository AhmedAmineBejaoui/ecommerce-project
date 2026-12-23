let cart = CartStorage.read();
const orderSummary = document.getElementById('order-summary');
const confirmationForm = document.getElementById('confirmation-form');
const confirmationMessage = document.getElementById('confirmation-message');

function paragraph(parent, text) {
  const element = document.createElement('p');
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function displayOrderSummary() {
  orderSummary.textContent = '';
  if (cart.length === 0) {
    paragraph(orderSummary, 'Votre panier est vide.');
    return;
  }

  let total = 0;
  const summaryList = document.createElement('ul');
  summaryList.style.listStyleType = 'none';
  summaryList.style.padding = 0;

  cart.forEach(product => {
    const item = document.createElement('li');
    item.style.marginBottom = '10px';
    const title = document.createElement('strong');
    title.textContent = product.title;
    item.appendChild(title);
    item.appendChild(document.createTextNode(` - ${product.quantity} x TND${product.price.toFixed(2)}`));
    summaryList.appendChild(item);
    total += product.price * product.quantity;
  });
  orderSummary.appendChild(summaryList);

  const totalElement = document.createElement('p');
  totalElement.style.marginTop = '20px';
  const label = document.createElement('strong');
  label.textContent = 'Total :';
  totalElement.appendChild(label);
  totalElement.appendChild(document.createTextNode(` TND${total.toFixed(2)}`));
  orderSummary.appendChild(totalElement);
}

confirmationForm.addEventListener('submit', (event) => {
  event.preventDefault();
  confirmationMessage.textContent = '';
  const current = CartStorage.readSnapshot();
  if (current === null) {
    paragraph(confirmationMessage, 'Le panier est inaccessible dans ce navigateur.');
    return;
  }
  if (!CartStorage.sameCart(cart, current)) {
    cart = current;
    displayOrderSummary();
    paragraph(confirmationMessage, 'Le panier a changé dans un autre onglet. Vérifiez-le avant de confirmer.');
    return;
  }
  if (cart.length === 0) {
    paragraph(confirmationMessage, 'Votre panier est vide.');
    return;
  }

  const paymentMethod = document.getElementById('payment-method').value;
  const paymentMessages = {
    'credit-card': 'Simulation de paiement par carte bancaire.',
    paypal: 'Simulation de paiement par PayPal.',
    'bank-transfer': 'Simulation de virement bancaire.'
  };
  if (!Object.hasOwn(paymentMessages, paymentMethod)) {
    paragraph(confirmationMessage, 'Mode de paiement non valide.');
    return;
  }

  const result = CartStorage.save(cart, []);
  if (result.status === 'unavailable') {
    paragraph(confirmationMessage, 'Le panier ne peut pas être enregistré dans ce navigateur.');
    return;
  }
  if (result.status === 'stale') {
    cart = result.cart;
    displayOrderSummary();
    paragraph(confirmationMessage, 'Le panier a changé dans un autre onglet. Vérifiez-le avant de confirmer.');
    return;
  }

  const greeting = document.createElement('div');
  greeting.appendChild(document.createTextNode('Merci pour votre commande, '));
  const name = document.createElement('strong');
  name.textContent = document.getElementById('name').value;
  greeting.appendChild(name);
  greeting.appendChild(document.createTextNode(' !'));
  confirmationMessage.appendChild(greeting);
  paragraph(confirmationMessage, paymentMessages[paymentMethod]);
  paragraph(confirmationMessage, 'Démo uniquement : aucun paiement réel ni transfert ne doit être effectué.');

  cart = [];
  orderSummary.textContent = '';
  paragraph(orderSummary, 'Votre panier est maintenant vide.');
});

displayOrderSummary();
