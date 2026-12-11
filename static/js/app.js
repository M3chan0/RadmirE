const CART_KEY = 'radmirCartV2';
const orderStatusNames = { new: 'Новый' };
let productsCache = null;

async function request(url, options) {
  const response = await fetch(url, options);

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const message = data && data.detail ? data.detail : 'Сервер ответил кодом ' + response.status;
    const serverError = new Error(message);
    serverError.status = response.status;
    throw serverError;
  }
  return data;
}

function sendJson(url, body) {
  return request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function errorText(error) {
  if (error.status) return error.message;
  return 'Нет связи с сервером. Проверьте, что он запущен, и попробуйте ещё раз.';
}

function showMessage(box, text) {
  if (!box) return;
  box.textContent = text;
  box.classList.remove('is-hidden');
}

function hideMessage(box) {
  if (!box) return;
  box.textContent = '';
  box.classList.add('is-hidden');
}

function showError(field, text) {
  showMessage(document.querySelector('#' + field.id + '-error'), text);
  field.setAttribute('aria-invalid', 'true');
}

function clearError(field) {
  hideMessage(document.querySelector('#' + field.id + '-error'));
  field.setAttribute('aria-invalid', 'false');
}

function formatPrice(number) {
  return number.toLocaleString('ru-RU') + ' ₽';
}


function loadCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
  } catch (error) {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function updateCartCount() {
  const link = document.querySelector('.site-nav a[href="cart.html"]');
  if (!link) return;

  let total = 0;
  loadCart().forEach(item => {
    total = total + item.qty;
  });
  link.textContent = total > 0 ? 'Корзина (' + total + ')' : 'Корзина';
}

function addToCart(btn) {
  const id = Number(btn.dataset.id);
  const cart = loadCart();
  const item = cart.find(element => element.id === id);

  if (item) {
    if (item.qty < 99) item.qty = item.qty + 1;
  } else {
    cart.push({ id: id, qty: 1 });
  }
  saveCart(cart);
  updateCartCount();
  btn.textContent = 'Добавлено';
}

function initCartButtons() {
  document.addEventListener('click', event => {
    const btn = event.target.closest('.card__btn');
    if (!btn) return;
    addToCart(btn);
  });
}

async function getProducts() {
  if (productsCache === null) {
    productsCache = await request('/api/products');
  }
  return productsCache;
}

function buildCard(product) {
  const card = document.querySelector('#card-template').content.cloneNode(true);
  const article = card.querySelector('.card');
  const image = card.querySelector('img');
  const link = card.querySelector('h3 a');
  article.dataset.category = product.category;
  article.dataset.brand = product.brand;
  article.dataset.price = product.price;
  article.dataset.stock = product.in_stock ? 'yes' : 'no';
  article.dataset.order = product.id;
  image.src = 'img/' + product.image;
  image.alt = product.name;
  link.textContent = product.name;
  link.href = 'product.html?id=' + product.id;
  card.querySelector('.card__price').textContent = formatPrice(product.price);
  card.querySelector('.card__stock').textContent = product.in_stock ? 'В наличии' : 'Под заказ';
  card.querySelector('.card__btn').dataset.id = product.id;
  return card;
}

async function loadProducts() {
  const catalogBox = document.querySelector('#catalog-items');
  const box = catalogBox ?? document.querySelector('#featured-items');
  if (!box) return;

  const status = document.querySelector('#products-status');
  const retryBtn = document.querySelector('#products-retry');

  showMessage(status, 'Загружаем товары…');
  retryBtn.classList.add('is-hidden');

  try {
    const url = catalogBox ? '/api/products' : '/api/products?featured=1';
    const products = await request(url);

    box.textContent = '';
    if (products.length === 0) {
      showMessage(status, 'Товаров пока нет.');
      return;
    }

    const fragment = document.createDocumentFragment();
    products.forEach(product => fragment.append(buildCard(product)));
    box.append(fragment);
    hideMessage(status);
    if (catalogBox) applyFilters();
  } catch (error) {
    console.log(error);
    showMessage(status, 'Не удалось загрузить товары. ' + errorText(error));
    retryBtn.classList.remove('is-hidden');
  }
}

function initProducts() {
  const retryBtn = document.querySelector('#products-retry');
  if (!retryBtn) return;
  retryBtn.addEventListener('click', loadProducts);
  loadProducts();
}

function sortCards(cards) {
  const filterForm = document.querySelector('#filters');
  if (!filterForm) return;
  const modeElement = filterForm.querySelector('input[name="sort"]:checked');
  if (!modeElement) return;
  const mode = modeElement.value;
  const sorted = Array.from(cards);
  if (mode === 'price-asc') {
    sorted.sort((a, b) => Number(a.dataset.price) - Number(b.dataset.price));
  } else if (mode === 'price-desc') {
    sorted.sort((a, b) => Number(b.dataset.price) - Number(a.dataset.price));
  } else {
    sorted.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
  }
  const container = document.querySelector('#catalog-items');
  if (!container) return;

  const fragment = document.createDocumentFragment();
  sorted.forEach(card => fragment.append(card));
  container.append(fragment);
}

function applyFilters() {
  const priceFrom = document.querySelector('#price-from');
  const priceTo = document.querySelector('#price-to');

  if (!priceFrom || !priceTo) return;

  const cards = document.querySelectorAll('#catalog-items .card');
  if (cards.length === 0) return;

  clearError(priceFrom);
  clearError(priceTo);

  const from = priceFrom.value;
  const to = priceTo.value;

  if (from !== '' && Number(from) < 0) {
    showError(priceFrom, 'Цена не может быть отрицательной');
    return;
  }

  if (to !== '' && Number(to) < 0) {
    showError(priceTo, 'Цена не может быть отрицательной');
    return;
  }

  if (from !== '' && to !== '' && Number(from) > Number(to)) {
    showError(priceTo, 'Верхняя цена меньше нижней');
    return;
  }

  const categorySelect = document.querySelector('#category');
  const category = categorySelect ? categorySelect.value : '';

  const inStockCheckbox = document.querySelector('#in-stock');
  const onlyInStock = inStockCheckbox ? inStockCheckbox.checked : false;

  const brands = [];

  document.querySelectorAll('input[name="brand"]:checked').forEach(box => {
    brands.push(box.value);
  });

  let shown = 0;

  cards.forEach(card => {
    const price = Number(card.dataset.price);
    let visible = true;

    if (category !== '' && card.dataset.category !== category) {
      visible = false;
    }

    if (brands.length > 0 && !brands.includes(card.dataset.brand)) {
      visible = false;
    }

    if (from !== '' && price < Number(from)) {
      visible = false;
    }

    if (to !== '' && price > Number(to)) {
      visible = false;
    }

    if (onlyInStock && card.dataset.stock !== 'yes') {
      visible = false;
    }

    if (visible) {
      card.classList.remove('is-hidden');
      shown = shown + 1;
    } else {
      card.classList.add('is-hidden');
    }
  });

  sortCards(cards);

  const countElement = document.querySelector('#result-count');
  if (countElement) {
    countElement.textContent = 'Найдено товаров: ' + shown;
  }

  const emptyMsg = document.querySelector('#empty-message');

  if (emptyMsg) {
    if (shown === 0) {
      emptyMsg.classList.remove('is-hidden');
    } else {
      emptyMsg.classList.add('is-hidden');
    }
  }
}

function initFilters() {
  const filterForm = document.querySelector('#filters');
  if (!filterForm) return;

  filterForm.addEventListener('submit', event => {
    event.preventDefault();
    applyFilters();
  });

  const resetBtn = document.querySelector('#filter-reset');

  if (resetBtn) {
    resetBtn.addEventListener('click', event => {
      event.preventDefault();
      filterForm.reset();
      applyFilters();
    });
  }
}


async function loadProductPage() {
  const box = document.querySelector('#product-box');
  if (!box) return;

  const status = document.querySelector('#product-status');
  const retryBtn = document.querySelector('#product-retry');
  const id = new URLSearchParams(location.search).get('id');

  if (id === null) {
    showMessage(status, 'Товар не выбран. Откройте его из каталога.');
    return;
  }

  showMessage(status, 'Загружаем товар…');
  retryBtn.classList.add('is-hidden');

  try {
    const product = await request('/api/products/' + encodeURIComponent(id));

    document.title = product.name + ' — Radmir E';
    document.querySelector('#product-name').textContent = product.name;
    document.querySelector('#product-price').textContent = formatPrice(product.price);
    document.querySelector('#product-stock').textContent = product.in_stock
      ? 'Есть в наличии. Гарантия 12 месяцев.'
      : 'Товар под заказ. Гарантия 12 месяцев.';
    document.querySelector('#product-description').textContent = product.description;
    document.querySelector('#product-caption').textContent = product.name;
    document.querySelector('#product-cart-btn').dataset.id = product.id;

    const image = document.querySelector('#product-image');
    image.src = 'img/' + product.image;
    image.alt = product.name;

    const specsList = document.querySelector('#product-specs');
    specsList.textContent = '';
    product.specs.forEach(spec => {
      const li = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = spec.name + ':';
      li.append(title, ' ' + spec.value);
      specsList.append(li);
    });

    document.querySelector('#currency').dataset.price = product.price;
    hideMessage(status);
    box.classList.remove('is-hidden');
    loadCurrency();
  } catch (error) {
    console.log(error);
    if (error.status === 404 || error.status === 422) {
      showMessage(status, 'Такого товара нет. Вернитесь в каталог.');
    } else {
      showMessage(status, 'Не удалось загрузить товар. ' + errorText(error));
      retryBtn.classList.remove('is-hidden');
    }
  }
}

function initProductPage() {
  const retryBtn = document.querySelector('#product-retry');
  if (!retryBtn) return;
  retryBtn.addEventListener('click', loadProductPage);
  loadProductPage();
}


async function renderCart() {
  const list = document.querySelector('#cart-list');
  if (!list) return;

  const form = document.querySelector('#cart-form');
  const emptyBox = document.querySelector('#cart-empty');
  const loadStatus = document.querySelector('#cart-load-status');
  const retryBtn = document.querySelector('#cart-retry');
  const template = document.querySelector('#cart-item-template');
  const cart = loadCart();

  retryBtn.classList.add('is-hidden');
  if (cart.length === 0) {
    hideMessage(loadStatus);
    form.classList.add('is-hidden');
    emptyBox.classList.remove('is-hidden');
    return;
  }

  showMessage(loadStatus, 'Загружаем корзину…');
  try {
    const products = await getProducts();
    const fragment = document.createDocumentFragment();
    const actualCart = [];
    let total = 0;

    cart.forEach(item => {
      const product = products.find(element => element.id === item.id);
      if (!product) return;
      actualCart.push(item);

      const row = template.content.cloneNode(true);
      const qtyInput = row.querySelector('.qty');
      row.querySelector('.cart-item__name').textContent = product.name;
      row.querySelector('.cart-item__price').textContent = formatPrice(product.price);
      row.querySelector('.cart-item__sum').textContent = formatPrice(product.price * item.qty);
      qtyInput.value = item.qty;
      qtyInput.id = 'qty-' + item.id;
      qtyInput.dataset.id = item.id;
      row.querySelector('.cart-item__label').setAttribute('for', qtyInput.id);
      row.querySelector('.cart-item__remove').dataset.id = item.id;

      total = total + product.price * item.qty;
      fragment.append(row);
    });

    if (actualCart.length !== cart.length) saveCart(actualCart);
    list.textContent = '';
    list.append(fragment);
    document.querySelector('#cart-total').textContent = formatPrice(total);
    hideMessage(loadStatus);

    if (actualCart.length === 0) {
      form.classList.add('is-hidden');
      emptyBox.classList.remove('is-hidden');
    } else {
      form.classList.remove('is-hidden');
      emptyBox.classList.add('is-hidden');
    }
  } catch (error) {
    console.log(error);
    form.classList.add('is-hidden');
    showMessage(loadStatus, 'Не удалось загрузить корзину. ' + errorText(error));
    retryBtn.classList.remove('is-hidden');
  }
}

async function placeOrder(form) {
  const cart = loadCart();
  if (cart.length === 0) return;

  const errorBox = document.querySelector('#cart-error');
  const loginHint = document.querySelector('#cart-login-hint');
  const button = form.querySelector('button[type="submit"]');
  hideMessage(errorBox);
  loginHint.classList.add('is-hidden');
  button.disabled = true;

  try {
    const items = cart.map(item => ({ product_id: item.id, qty: item.qty }));
    const result = await sendJson('/api/orders', { items: items });

    localStorage.removeItem(CART_KEY);
    updateCartCount();
    showMessage(
      document.querySelector('#cart-status'),
      'Заказ №' + result.order_id + ' оформлен на сумму ' + formatPrice(result.total) + '. Он появился в вашем профиле.'
    );
    renderCart();
  } catch (error) {
    if (error.status === 401) {
      showMessage(errorBox, 'Чтобы оформить заказ, нужно войти в аккаунт.');
      loginHint.classList.remove('is-hidden');
    } else {
      showMessage(errorBox, errorText(error));
    }
  } finally {
    button.disabled = false;
  }
}

function initCartPage() {
  const list = document.querySelector('#cart-list');
  if (!list) return;

  list.addEventListener('click', event => {
    const btn = event.target.closest('.cart-item__remove');
    if (!btn) return;
    saveCart(loadCart().filter(item => item.id !== Number(btn.dataset.id)));
    renderCart();
    updateCartCount();
  });

  list.addEventListener('change', event => {
    const input = event.target.closest('.qty');
    if (!input) return;
    const qty = Number(input.value);
    if (!(qty >= 1 && qty <= 99)) {
      renderCart();
      return;
    }
    const cart = loadCart();
    const item = cart.find(element => element.id === Number(input.dataset.id));
    item.qty = Math.floor(qty);
    saveCart(cart);
    renderCart();
    updateCartCount();
  });

  document.querySelector('#cart-clear').addEventListener('click', () => {
    localStorage.removeItem(CART_KEY);
    renderCart();
    updateCartCount();
  });

  const form = document.querySelector('#cart-form');
  form.addEventListener('submit', event => {
    event.preventDefault();
    placeOrder(form);
  });

  document.querySelector('#cart-retry').addEventListener('click', renderCart);
  renderCart();
}


const errorTexts = {
  name: {
    valueMissing: 'Введите имя',
    tooShort: 'Имя слишком короткое: нужно хотя бы 2 буквы'
  },
  email: {
    valueMissing: 'Укажите адрес почты',
    typeMismatch: 'Адрес указан не полностью, например: robert@mail.ru'
  },
  password: {
    valueMissing: 'Введите пароль',
    tooShort: 'Пароль слишком короткий: нужно хотя бы 8 символов'
  },
  message: {
    valueMissing: 'Напишите сообщение',
    tooShort: 'Сообщение слишком короткое: нужно хотя бы 10 символов'
  }
};

function checkField(field) {
  const texts = errorTexts[field.name];

  if (field.validity.valueMissing) {
    showError(field, texts.valueMissing);
    return false;
  } else if (field.validity.typeMismatch) {
    showError(field, texts.typeMismatch);
    return false;
  } else if (field.validity.tooShort) {
    showError(field, texts.tooShort);
    return false;
  }

  clearError(field);
  return true;
}

function checkForm(form) {
  let firstInvalid = null;
  form.querySelectorAll('.field').forEach(field => {
    const isValid = checkField(field);
    if (!isValid && firstInvalid === null) firstInvalid = field;
  });
  if (firstInvalid !== null) firstInvalid.focus();
  return firstInvalid === null;
}


function initFeedbackForm() {
  const form = document.querySelector('#feedback-form');
  if (!form) return;

  form.querySelectorAll('.field').forEach(field => {
    field.addEventListener('input', () => checkField(field));
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!checkForm(form)) return;

    const data = new FormData(form);
    showMessage(
      document.querySelector('#feedback-status'),
      'Спасибо, ' + data.get('name') + '! Сообщение принято.'
    );
    form.reset();
  });
}


async function loadOrders() {
  const list = document.querySelector('#orders-list');
  const status = document.querySelector('#orders-status');
  showMessage(status, 'Загружаем заказы…');

  try {
    const orders = await request('/api/orders');
    list.textContent = '';
    if (orders.length === 0) {
      showMessage(status, 'Заказов пока нет. Загляните в каталог.');
      return;
    }
    hideMessage(status);
    orders.forEach(order => list.append(buildOrder(order)));
  } catch (error) {
    showMessage(status, 'Не удалось загрузить заказы. ' + errorText(error));
  }
}

function buildOrder(order) {
  const li = document.createElement('li');
  li.classList.add('cart-item');

  const title = document.createElement('p');
  const number = document.createElement('strong');
  number.textContent = 'Заказ №' + order.id;
  const date = new Date(order.created_at).toLocaleString('ru-RU');
  title.append(number, ' от ' + date + ' — ' + (orderStatusNames[order.status] ?? order.status));

  const items = document.createElement('ul');
  order.items.forEach(item => {
    const row = document.createElement('li');
    row.textContent = item.name + ' × ' + item.qty + ' — ' + formatPrice(item.price * item.qty);
    items.append(row);
  });

  const total = document.createElement('p');
  total.textContent = 'Итого: ' + formatPrice(order.total);

  li.append(title, items, total);
  return li;
}

async function loadProfile() {
  const status = document.querySelector('#profile-status');
  const guestBox = document.querySelector('#guest-box');
  const userBox = document.querySelector('#user-box');

  try {
    const user = await request('/api/me');
    document.querySelector('#user-name').textContent = user.name;
    document.querySelector('#user-email').textContent = user.email;
    document.querySelector('#user-date').textContent = new Date(user.created_at).toLocaleDateString('ru-RU');
    hideMessage(status);
    guestBox.classList.add('is-hidden');
    userBox.classList.remove('is-hidden');
    loadOrders();
  } catch (error) {
    userBox.classList.add('is-hidden');
    if (error.status === 401) {
      hideMessage(status);
      guestBox.classList.remove('is-hidden');
    } else {
      guestBox.classList.add('is-hidden');
      showMessage(status, errorText(error));
    }
  }
}

function setupAuthForm(form, url) {
  const formError = form.querySelector('.form-error');

  form.querySelectorAll('.field').forEach(field => {
    field.addEventListener('input', () => checkField(field));
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    hideMessage(formError);
    if (!checkForm(form)) return;

    const body = {};
    new FormData(form).forEach((value, key) => {
      body[key] = value;
    });

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await sendJson(url, body);
      form.reset();
      await loadProfile();
    } catch (error) {
      showMessage(formError, errorText(error));
    } finally {
      button.disabled = false;
    }
  });
}

function initProfilePage() {
  const loginForm = document.querySelector('#login-form');
  if (!loginForm) return;

  setupAuthForm(loginForm, '/api/login');
  setupAuthForm(document.querySelector('#register-form'), '/api/register');
  document.querySelector('#logout-btn').addEventListener('click', async () => {
    try {
      await sendJson('/api/logout', {});
    } catch (error) {
      console.log(error);
    }
    loadProfile();
  });

  loadProfile();
}

async function loadCurrency() {
  const section = document.querySelector('#currency');
  if (!section) return;
  const status = document.querySelector('#currency-status');
  const list = document.querySelector('#currency-list');
  const retryBtn = document.querySelector('#currency-retry');
  const price = Number(section.dataset.price);

  status.textContent = 'Загружаем курс валют…';
  list.classList.add('is-hidden');
  retryBtn.classList.add('is-hidden');

  try {
    const response = await fetch('https://www.cbr-xml-daily.ru/daily_json.js');
    if (!response.ok) {
      throw new Error('Сервер ответил кодом ' + response.status);
    }
    const data = await response.json();
    list.textContent = '';
    ['USD', 'EUR', 'CNY'].forEach(code => {
      const rate = data.Valute[code];
      if (!rate) return;
      const li = document.createElement('li');
      li.textContent = code + ': ' + (price / (rate.Value / rate.Nominal)).toFixed(2);
      list.append(li);
    });

    if (list.children.length === 0) {
      status.textContent = 'Курсы валют не получены.';
    } else {
      status.textContent = 'Цена по курсу ЦБ РФ на ' + data.Date.slice(0, 10) + ':';
      list.classList.remove('is-hidden');
    }
  } catch (error) {
    console.log(error);
    status.textContent = 'Не удалось загрузить курс валют. Проверьте интернет и попробуйте ещё раз.';
    retryBtn.classList.remove('is-hidden');
  }
}

function initCurrency() {
  const retryBtn = document.querySelector('#currency-retry');
  if (!retryBtn) return;
  retryBtn.addEventListener('click', loadCurrency);
}

updateCartCount();
initCartButtons();
initProducts();
initFilters();
initProductPage();
initCurrency();
initCartPage();
initFeedbackForm();
initProfilePage();
