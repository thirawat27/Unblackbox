let token = localStorage.getItem('token');
const cart = [];

async function loadProducts() {
  const res = await fetch('/api/products');
  const products = await res.json();
  const ul = document.getElementById('products');
  ul.innerHTML = '';
  for (const p of products) {
    const li = document.createElement('li');
    li.textContent = `${p.name} — ${(p.price_cents / 100).toFixed(2)} THB (stock ${p.stock}) `;
    const btn = document.createElement('button');
    btn.textContent = 'Add';
    btn.onclick = () => { cart.push({ productId: p.id, qty: 1, name: p.name }); renderCart(); };
    li.appendChild(btn);
    ul.appendChild(li);
  }
}

function renderCart() {
  document.getElementById('cart').innerHTML = cart.map((c) => `<li>${c.name} x${c.qty}</li>`).join('');
}

document.getElementById('loginBtn').onclick = async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.value, password: password.value }),
  });
  const data = await res.json();
  if (data.token) { token = data.token; localStorage.setItem('token', token); message.textContent = 'Logged in'; }
  else message.textContent = data.error;
};

document.getElementById('checkoutBtn').onclick = async () => {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ items: cart.map(({ productId, qty }) => ({ productId, qty })) }),
  });
  const data = await res.json();
  message.textContent = res.ok ? `Order #${data.orderId} created, total ${(data.total_cents / 100).toFixed(2)} THB` : data.error;
  if (res.ok) loadProducts();
};

loadProducts();
