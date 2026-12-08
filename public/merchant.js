const $ = (selector) => document.querySelector(selector);
const money = (value) => `$${Number(value || 0).toFixed(2)}`;
const date = (value) => value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';
let strategyLoaded = false;

async function api(path, body) {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const result = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function renderOrders(orders) {
  const tbody = $('#orders-body'); tbody.replaceChildren();
  $('#no-orders').classList.toggle('hidden', orders.length > 0);
  for (const order of orders) {
    const row = document.createElement('tr');
    const cells = [order.product, order.status.replaceAll('_', ' '), money(order.total), order.capturedAmount ? money(order.capturedAmount) : '—', date(order.createdAt)];
    for (const [index, value] of cells.entries()) {
      const cell = document.createElement('td'); cell.textContent = value;
      if (index === 1) { const badge = document.createElement('span'); badge.className = `status-badge ${order.status.toLowerCase()}`; badge.textContent = value; cell.replaceChildren(badge); }
      row.append(cell);
    }
    tbody.append(row);
  }
}

function renderNegotiations(sessions) {
  const list = $('#negotiation-list'); list.replaceChildren();
  $('#no-negotiations').classList.toggle('hidden', sessions.length > 0);
  for (const session of sessions) {
    const card = document.createElement('article'); card.className = 'negotiation-item';
    const head = document.createElement('div'); head.className = 'negotiation-item-head';
    const product = document.createElement('strong'); product.textContent = session.product;
    const status = document.createElement('span'); status.className = `status-badge ${session.status.toLowerCase()}`; status.textContent = session.status.replaceAll('_', ' ');
    head.append(product, status);
    const info = document.createElement('p'); info.textContent = `Round ${session.round} · ${date(session.createdAt)}`;
    const transcript = document.createElement('div'); transcript.className = 'transcript-summary';
    for (const turn of session.transcript.slice(-2)) {
      const item = document.createElement('span'); item.textContent = `${turn.side === 'buyer' ? 'BUYER' : 'MERCHANT'} ${money(turn.amount)}`; transcript.append(item);
    }
    card.append(head, info, transcript); list.append(card);
  }
}

async function loadDashboard() {
  const data = await api('/api/merchant/summary');
  $('#metric-sessions').textContent = data.metrics.sessions;
  $('#metric-orders').textContent = data.metrics.completedOrders;
  $('#metric-volume').textContent = money(data.metrics.capturedVolume);
  $('#metric-discount').textContent = money(data.metrics.discountsFromList);
  renderOrders(data.orders);
  renderNegotiations(data.negotiations);
  if (!strategyLoaded) {
    const { guidance } = await api('/api/merchant/strategy');
    $('#merchant-strategy').value = guidance.strategy;
    $('#merchant-note').value = guidance.note;
    strategyLoaded = true;
  }
  $('#last-updated').textContent = `UPDATED ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  $('#login-panel').classList.add('hidden');
  $('#dashboard').classList.remove('hidden');
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#login-button'); button.disabled = true; $('#login-error').textContent = '';
  try { await api('/api/merchant/login', { key: $('#access-key').value }); $('#access-key').value = ''; await loadDashboard(); }
  catch (error) { $('#login-error').textContent = error.message; }
  finally { button.disabled = false; }
});

$('#logout').addEventListener('click', async () => {
  try { await api('/api/merchant/logout', {}); } catch {}
  strategyLoaded = false;
  $('#dashboard').classList.add('hidden'); $('#login-panel').classList.remove('hidden');
});

$('#strategy-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#save-strategy'); button.disabled = true;
  $('#strategy-status').textContent = 'SAVING…';
  try {
    const { guidance } = await api('/api/merchant/strategy', { strategy: $('#merchant-strategy').value, note: $('#merchant-note').value });
    $('#merchant-strategy').value = guidance.strategy;
    $('#merchant-note').value = guidance.note;
    $('#strategy-status').textContent = 'SAVED · APPLIES TO NEW AND ACTIVE ROUNDS';
  } catch (error) { $('#strategy-status').textContent = error.message; }
  finally { button.disabled = false; }
});

try { await loadDashboard(); } catch (error) { if (!error.message.includes('Sign in')) $('#login-error').textContent = error.message; }
setInterval(() => { if (!$('#dashboard').classList.contains('hidden')) loadDashboard().catch((error) => { $('#dashboard').classList.add('hidden'); $('#login-panel').classList.remove('hidden'); $('#login-error').textContent = error.message; }); }, 10_000);
