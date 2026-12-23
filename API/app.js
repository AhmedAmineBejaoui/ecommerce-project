let products = [];
let categories = [];
let cart = CartStorage.read();
let currentPage = 1;
const productsPerPage = 6;


// Charger les produits depuis l'API
function loadProducts() {
  fetch('https://fakestoreapi.com/products')
    .then(response => {
      if (!response.ok) throw new Error('Catalog request failed');
      return response.json();
    })
    .then(data => {
      if (!Array.isArray(data)) throw new Error('Invalid catalog response');
      products = data.map(CartStorage.normalizeProduct).filter(Boolean);
      categories = [...new Set(products.map(product => product.category))];
      populateCategoryFilter();
      paginateProducts();
    })
    .catch(error => console.error('Erreur lors du chargement des produits :', error));
}

// Mise à jour du compteur du panier
function updateCartCount() {
  const cartItemsCount = document.getElementById('cart-items-count');
  const totalItems = cart.reduce((acc, item) => acc + (item.quantity || 1), 0);
  cartItemsCount.textContent = totalItems;
}

// Ajouter un produit au panier
function addToCart(product) {
  const status = document.getElementById('cart-status');
  status.textContent = '';
  const current = CartStorage.readSnapshot();
  if (current === null) {
    status.textContent = 'Le panier ne peut pas être enregistré dans ce navigateur.';
    return;
  }
  if (!CartStorage.sameCart(cart, current)) {
    cart = current;
    status.textContent = 'Le panier a changé dans un autre onglet. Réessayez.';
    updateCartCount();
    return;
  }
  const existingProduct = cart.find(p => p.id === product.id);
  if (existingProduct && !CartStorage.isQuantity(existingProduct.quantity + 1)) {
    status.textContent = 'Quantité maximale atteinte pour ce produit.';
    return;
  }
  const next = existingProduct
    ? cart.map(item => item === existingProduct ? { ...item, quantity: item.quantity + 1 } : item)
    : [...cart, { ...product, quantity: 1 }];
  const result = CartStorage.save(cart, next);
  if (result.status === 'unavailable') {
    status.textContent = 'Le panier ne peut pas être enregistré dans ce navigateur.';
    return;
  }
  if (result.status === 'stale') {
    cart = result.cart;
    status.textContent = 'Le panier a changé dans un autre onglet. Réessayez.';
  } else {
    cart = next;
  }
  updateCartCount();
}

// Afficher les produits
function displayProducts(productsToDisplay) {
  const productList = document.getElementById('product-list');
  productList.innerHTML = ''; // fara8 el  liste
  productsToDisplay.forEach(product => {
    const productItem = document.createElement('div');
    productItem.classList.add('product-item');

    const title = document.createElement('h3');
    title.textContent = product.title;
    productItem.appendChild(title);

    const img = document.createElement('img');
    if (product.image) img.src = product.image;
    img.alt = product.title;
    productItem.appendChild(img);

    const description = document.createElement('p');
    description.textContent = product.description;
    productItem.appendChild(description);

    const price = document.createElement('span');
    price.textContent = `TND${product.price}`;
    productItem.appendChild(price);

    const addToCartButton = document.createElement('button');
    addToCartButton.textContent = 'Ajouter au panier';
    addToCartButton.classList.add('add-to-cart');
    addToCartButton.onclick = () => addToCart(product);
    productItem.appendChild(addToCartButton);

    productList.appendChild(productItem);
  });
}



// Filtrer les produits
function filterProducts() {
  const searchTerm = document.getElementById('search').value.toLowerCase();
  const selectedCategory = document.getElementById('category-filter').value;

  const filteredProducts = products.filter(product => {
    const matchesSearch = product.title.toLowerCase().includes(searchTerm);
    const matchesCategory = selectedCategory ? product.category === selectedCategory : true;
    return matchesSearch && matchesCategory;
  });

  paginateProducts(filteredProducts);
}

// Ajouter les catégories au filtre
function populateCategoryFilter() {
  const categoryFilter = document.getElementById('category-filter');
  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    categoryFilter.appendChild(option);
  });
}

// Pagination des produits
function paginateProducts(filteredProducts = products) {
  const start = (currentPage - 1) * productsPerPage;
  const end = start + productsPerPage;
  const productsToDisplay = filteredProducts.slice(start, end);

  displayProducts(productsToDisplay);

  // Mise à jour des boutons de pagination
  document.getElementById('current-page').textContent = `Page ${currentPage}`;
  document.getElementById('prev-page').disabled = currentPage === 1;
  document.getElementById('next-page').disabled = end >= filteredProducts.length;
}

// Changer de page
function changePage(direction) {
  if (direction === 'next') {
    currentPage++;
  } else if (direction === 'prev') {
    currentPage--;
  }
  paginateProducts();
}

// Initialiser
loadProducts();
updateCartCount();
