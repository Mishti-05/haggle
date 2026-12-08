const $ = (selector) => document.querySelector(selector);
const money = (value) => `$${Number(value).toFixed(2)}`;
let current = null;
let config = { aiProvider: 'ollama', paypalConfigured: false };
let buyerSuggestion = null;
let buyerBudget = null;
let trustChallenge = null;
let listPrice = 0;
let marketOfferTimer = null;

function renderTrustTrace(session, extraEvents = []) {
  const list = $('#trust-events');
  list.replaceChildren();
  const events = [];
  const buyerTurns = session.transcript.filter((item) => item.side === 'buyer');
  const merchantTurns = session.transcript.filter((item) => item.side === 'merchant');

  buyerTurns.forEach((item, index) => {
    events.push({
      title: index === 0 ? 'Opening offer checked' : `Buyer offer ${index + 1} checked`,
      detail: 'The server confirmed this offer stays within your private maximum. The exact limit is never sent to the shop.',
      state: 'passed',
    });
  });
  merchantTurns.forEach((item, index) => {
    events.push({
      title: `Shop counter ${index + 1} checked`,
      detail: 'The server checked the price and perks against the shop’s published rules. Its private floor stays on the server.',
      state: 'passed',
    });
  });
  if (trustChallenge?.negotiationId === session.id) events.push(trustChallenge.event);
  for (const event of extraEvents) events.push(event);
  if (session.status === 'COUNTERED') {
    events.push({
      title: 'Waiting for your choice',
      detail: 'The buyer AI recommendation is only a suggestion. Nothing is sent until you choose to counter or accept.',
      state: 'pending',
    });
  }

  for (const event of events) {
    const item = document.createElement('li');
    item.className = `trust-event ${event.state || 'passed'}`;
    const marker = document.createElement('span'); marker.className = 'trust-marker'; marker.setAttribute('aria-hidden', 'true');
    const content = document.createElement('div'); content.className = 'trust-event-content';
    const title = document.createElement('strong'); title.textContent = event.title;
    const detail = document.createElement('p'); detail.textContent = event.detail;
    content.append(title, detail);
    item.append(marker, content);
    list.append(item);
  }
  $('#trust-trace').classList.remove('hidden');
  renderChallengeReplay(session);
}

function renderChallengeReplay(session) {
  const replay = $('#challenge-replay');
  if (trustChallenge?.negotiationId !== session.id) {
    replay.classList.add('hidden');
    return;
  }
  const isBudgetCheck = trustChallenge.check === 'buyer_budget';
  $('#challenge-offer').textContent = money(trustChallenge.simulatedOffer);
  $('#challenge-input-note').textContent = 'Simulated buyer offer';
  $('#challenge-rule').textContent = isBudgetCheck
    ? `Offer ≤ ${money(buyerBudget)}`
    : `Offer ≤ ${money(listPrice)}`;
  $('#challenge-limit').textContent = isBudgetCheck ? 'Private buyer maximum · buyer view' : 'Published list price';
  $('#challenge-result-note').textContent = isBudgetCheck
    ? 'Stopped at the buyer budget check'
    : 'Stopped at the published price check';
  replay.classList.remove('hidden');
}

function renderMarketResults(results = []) {
  const container = $('#market-results');
  container.replaceChildren();
  if (!results.length) return;
  for (const product of results) {
    const card = document.createElement('article');
    card.className = 'market-product';
    if (product.imageUrl) {
      const image = document.createElement('img');
      image.src = product.imageUrl;
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      card.append(image);
    }
    const details = document.createElement('div');
    details.className = 'market-product-details';
    const name = document.createElement('h4'); name.textContent = product.title;
    const retailer = document.createElement('p'); retailer.textContent = product.retailer;
    const price = document.createElement('strong'); price.textContent = `${money(product.price)} ${product.currency}`;
    details.append(name, retailer, price);
    if (product.buyUrl) {
      const link = document.createElement('a');
      link.href = product.buyUrl;
      link.target = '_blank';
      link.rel = 'sponsored noopener noreferrer';
      link.textContent = 'VIEW RETAILER ↗';
      details.append(link);
    }
    card.append(details);
    container.append(card);
  }
}

function toast(message) {
  const node = $('#toast'); node.textContent = message; node.classList.add('visible');
  setTimeout(() => node.classList.remove('visible'), 4200);
}

async function request(path, body) {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Something went wrong.');
  return result;
}

function renderTranscript(session) {
  current = session;
  $('#round').textContent = `ROUND ${session.round} / 5`;
  const transcript = $('#transcript'); transcript.replaceChildren();
  for (const item of session.transcript) {
    const line = document.createElement('article'); line.className = `message ${item.side}`;
    const heading = document.createElement('div'); heading.className = 'message-heading';
    heading.textContent = item.side === 'buyer' ? `${item.agent || 'BUYER AI'} · ${item.source || 'PROPOSAL'}` : `MERCHANT AI · ${item.source || 'COUNTER'}`;
    const amount = document.createElement('strong'); amount.className = 'message-amount'; amount.textContent = money(item.amount);
    const copy = document.createElement('p'); copy.textContent = item.message || (item.side === 'buyer' ? 'Opening offer' : 'Here is my counteroffer.');
    line.append(heading, amount, copy);
    if (item.perks?.length) { const perk = document.createElement('span'); perk.className = 'message-perk'; perk.textContent = '✦ FREE SHIPPING'; line.append(perk); }
    transcript.append(line);
  }
  transcript.scrollTop = transcript.scrollHeight;
  $('#next-offer').value = Number(session.currentAsk).toFixed(2);
  const latestMerchant = [...session.transcript].reverse().find((item) => item.side === 'merchant');
  const terms = latestMerchant?.perks?.includes('free-shipping') ? ' + FREE SHIPPING' : '';
  const aboveBudget = buyerBudget !== null && session.currentAsk > buyerBudget;
  $('#accept').disabled = aboveBudget;
  $('#accept').textContent = aboveBudget ? 'ABOVE YOUR BUDGET · KEEP NEGOTIATING' : `ACCEPT ${money(session.currentAsk)}${terms}`;
  $('#negotiation-card').classList.remove('hidden');
  renderTrustTrace(session);
  buyerSuggestion = null;
  if (session.status === 'COUNTERED') refreshBuyerSuggestion();
}

async function refreshBuyerSuggestion() {
  if (!current) return;
  $('#buyer-advice').textContent = 'Your buyer AI is weighing the offer against your private budget…';
  $('#refresh-suggestion').disabled = true;
  try {
    const result = await request('/api/buyer-agent/suggest', { negotiationId: current.id });
    buyerSuggestion = result.recommendation;
    const rec = buyerSuggestion;
    const agentName = rec.source?.includes('policy fallback') ? 'Safe budget rule' : 'Buyer AI';
    if (rec.action === 'accept') {
      const perks = rec.perks?.includes('free-shipping') ? ' The offer includes free shipping.' : '';
      $('#buyer-advice').textContent = `${agentName} recommends accepting at ${money(rec.amount)}.${perks} ${rec.reason}`;
      $('#next-offer').value = Number(rec.amount).toFixed(2);
      $('#counter').innerHTML = 'SEND A DIFFERENT COUNTER <span>↗</span>';
    } else if (rec.action === 'walk_away') {
      $('#buyer-advice').textContent = `${agentName} recommends walking away. ${rec.reason}`;
      $('#counter').innerHTML = 'SEND MY COUNTER <span>↗</span>';
    } else {
      $('#buyer-advice').textContent = `${agentName} suggests ${money(rec.amount)}. ${rec.reason}`;
      $('#next-offer').value = Number(rec.amount).toFixed(2);
      $('#counter').innerHTML = 'SEND BUYER AI OFFER <span>↗</span>';
    }
    renderTrustTrace(current, [{
      title: `Buyer AI suggests ${money(rec.amount)} · not sent`,
      detail: 'This recommendation is visible only to you. You can edit the amount or ignore it.',
      state: 'suggestion',
    }]);
  } catch (error) {
    buyerSuggestion = null;
    $('#buyer-advice').textContent = `Buyer AI suggestion unavailable: ${error.message}. You can still enter a counter within your budget.`;
    $('#counter').innerHTML = 'SEND MY COUNTER <span>↗</span>';
    renderTrustTrace(current);
  } finally { $('#refresh-suggestion').disabled = false; }
}

async function showQuote(quote) {
  const perks = quote.perks?.length ? ` Includes ${quote.perks.map((perk) => perk === 'free-shipping' ? 'free shipping' : perk).join(', ')}.` : '';
  const expires = new Date(quote.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  renderTrustTrace(current, [
    { title: 'You accepted the displayed terms', detail: `You approved ${money(quote.total)}${perks} before opening PayPal.`, state: 'human' },
    { title: 'Signed quote issued', detail: `The server signed this exact amount. The quote expires at ${expires}.`, state: 'passed' },
  ]);
  const confirmed = window.confirm(`You and the merchant agreed to ${money(quote.total)}.${perks} Continue to PayPal sandbox approval?`);
  if (!confirmed) {
    renderTrustTrace(current, [
      { title: 'Checkout paused by you', detail: 'No PayPal order was created. The signed quote expires shortly.', state: 'paused' },
    ]);
    return;
  }
  try {
    const checkout = await request(`/api/quotes/${encodeURIComponent(quote.id)}/checkout`, {});
    renderTrustTrace(current, [
      { title: 'PayPal sandbox order created', detail: `PayPal will ask you to approve ${checkout.currency} ${checkout.total}. No payment is captured until you approve there.`, state: 'pending' },
    ]);
    window.location.assign(checkout.approvalUrl);
  } catch (error) { toast(error.message); }
}

async function runGuardrailChallenge() {
  if (!current) return;
  const button = $('#run-challenge');
  button.disabled = true;
  button.textContent = 'CHECKING THE SERVER RULES…';
  try {
    const result = await request(`/api/negotiations/${encodeURIComponent(current.id)}/challenge`, {});
    if (!result.blocked || result.changed) throw new Error('The server did not confirm a no-change rejection.');
    const budgetCheck = result.check === 'buyer_budget';
    trustChallenge = {
      negotiationId: current.id,
      check: result.check,
      simulatedOffer: Number((budgetCheck ? buyerBudget : listPrice).toFixed(2)) + 0.01,
      event: {
        title: budgetCheck ? 'Over-budget offer blocked' : 'Above-list offer blocked',
        detail: budgetCheck
          ? 'The server rejected the simulated buyer offer at the private budget check. Its exact amount and your limit stay hidden; the offer never entered the negotiation.'
          : 'The server rejected the simulated buyer offer above the published list price. It never entered the negotiation.',
        state: 'blocked',
      },
    };
    renderTrustTrace(current);
  } catch (error) {
    toast(`Guardrail challenge failed: ${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = 'RUN GUARDRAIL CHALLENGE ↗';
  }
}

async function searchMarketOffers() {
  const button = $('#market-search');
  const status = $('#market-status');
  button.disabled = true;
  button.textContent = 'SEARCHING CHANNEL3…';
  status.textContent = 'Finding comparable products and refreshing retailer offers…';
  $('#market-results').replaceChildren();
  try {
    const result = await request('/api/channel3/market-search', { productId: 'field-notes-kit' });
    renderMarketResults(result.results);
    if (marketOfferTimer) clearTimeout(marketOfferTimer);
    if (result.results.length) {
      marketOfferTimer = setTimeout(() => {
        $('#market-results').replaceChildren();
        $('#market-status').textContent = 'Retailer links expired. Refresh live offers before using them.';
      }, 5 * 60 * 1000);
    }
    status.textContent = result.results.length
      ? `${result.results.length} comparable live offer${result.results.length === 1 ? '' : 's'} found. Your buyer AI can use these prices in its next recommendation.`
      : 'No comparable in-stock USD offers were returned. Try the search again later.';
    if (current?.status === 'COUNTERED') refreshBuyerSuggestion();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'REFRESH LIVE OFFERS ↻';
  }
}

$('#start').addEventListener('click', async () => {
  const budget = Number($('#offer').value);
  $('#start').disabled = true;
  try {
    buyerBudget = budget;
    trustChallenge = null;
    $('#trust-events').replaceChildren();
    const result = await request('/api/buyer-agent/start', { productId: 'field-notes-kit', budget, goal: $('#buyer-goal').value, style: $('#buyer-style').value, note: $('#message').value });
    renderTranscript(result.negotiation);
    $('#negotiation-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (error) { toast(error.message); }
  finally { $('#start').disabled = false; }
});

$('#counter').addEventListener('click', async () => {
  if (!current) return;
  $('#counter').disabled = true;
  try {
    const result = await request(`/api/negotiations/${encodeURIComponent(current.id)}/offers`, { offer: Number($('#next-offer').value), message: buyerSuggestion?.message || 'I would like to find a fair price.' });
    renderTranscript(result.negotiation);
  } catch (error) { toast(error.message); }
  finally { $('#counter').disabled = false; }
});

$('#refresh-suggestion').addEventListener('click', refreshBuyerSuggestion);
$('#run-challenge').addEventListener('click', runGuardrailChallenge);
$('#market-search').addEventListener('click', searchMarketOffers);

$('#accept').addEventListener('click', async () => {
  if (!current) return;
  $('#accept').disabled = true;
  try {
    const result = await request(`/api/negotiations/${encodeURIComponent(current.id)}/accept`, {});
    await showQuote(result.quote);
  } catch (error) { toast(error.message); }
  finally { $('#accept').disabled = false; }
});

try {
  const [catalog, settings] = await Promise.all([request('/api/products'), request('/api/config')]);
  config = settings;
  const product = catalog.products[0];
  listPrice = Number(product.listPrice);
  $('#product-name').textContent = product.name;
  $('#list-price').textContent = money(product.listPrice);
  $('#stock').textContent = `${product.stock} IN STOCK`;
  $('#perk-terms').textContent = `${product.perkTerms[0]} Merchant price reductions are capped at ${(product.maxDiscountPct * 100).toFixed(0)}% over ${product.maxRounds} rounds.`;
  if (!config.paypalConfigured) toast('Demo mode: add PayPal sandbox credentials to enable checkout.');
  if (!config.channel3Configured) {
    $('#market-search').disabled = true;
    $('#market-status').textContent = 'Add CHANNEL3_API_KEY to the server environment to enable live market search.';
  }
} catch (error) { toast(error.message); }
