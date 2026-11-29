const loginBox = document.querySelector("#loginBox");
const manager = document.querySelector("#manager");
const loginForm = document.querySelector("#loginForm");
const productForm = document.querySelector("#productForm");
const message = document.querySelector("#formMessage");
const adminProducts = document.querySelector("#adminProducts");
async function api(url, options = {}) {
  const r = await fetch(url, { credentials: "same-origin", ...options });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Une erreur est survenue.");
  return data;
}
async function checkSession() {
  try { const s = await api("/api/admin/session"); show(s.authenticated); if (s.authenticated) { loadProducts(); loadOrders(); loadGifts(); loadTickets(); } }
  catch { show(false); }
}
function show(connected) { loginBox.hidden = connected; manager.hidden = !connected; }
loginForm.addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await api("/api/admin/login", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({password:new FormData(loginForm).get("password")}) });
    show(true); loginForm.reset(); loadProducts(); loadOrders(); loadGifts(); loadTickets();
  } catch(err) { alert(err.message); }
});
document.querySelector("#logout").addEventListener("click", async () => {
  try { await api("/api/admin/logout", {method:"POST"}); show(false); } catch(err) { alert(err.message); }
});
productForm.addEventListener("submit", async e => {
  e.preventDefault(); message.textContent = "Publication en cours…";
  try {
    await api("/api/products", {method:"POST", body:new FormData(productForm)});
    productForm.reset(); message.textContent = "Produit publié avec succès."; loadProducts();
  } catch(err) { message.textContent = err.message; }
});
async function loadProducts() {
  try {
    const products = await api("/api/products");
    if (!products.length) { adminProducts.innerHTML = '<p class="empty">Aucun produit publié.</p>'; return; }
    adminProducts.innerHTML = products.map(p => `<div class="admin-product"><div><strong>${esc(p.name)}</strong><small>${new Intl.NumberFormat("fr-FR").format(p.price)} FCFA · ${esc(p.category)}</small></div><button class="delete-btn" data-id="${p.id}">Supprimer</button></div>`).join("");
    adminProducts.querySelectorAll("button").forEach(btn => btn.addEventListener("click", async () => {
      if (!confirm("Supprimer ce produit ?")) return;
      try { await api(`/api/products/${btn.dataset.id}`, {method:"DELETE"}); loadProducts(); }
      catch(err) { alert(err.message); }
    }));
  } catch(err) { adminProducts.textContent = err.message; }
}
function esc(v) { return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
checkSession();
async function loadOrders() {
  const node = document.querySelector("#adminOrders");
  try {
    const orders = await api("/api/admin/orders");
    if (!orders.length) { node.innerHTML = '<p class="empty">Aucune commande reçue.</p>'; return; }
    node.innerHTML = orders.map(o => `<article class="order-card">
      <div class="order-head"><strong>Commande #${o.id} — ${esc(o.customer_name)}</strong><b>${new Intl.NumberFormat("fr-FR").format(o.total)} FCFA</b></div>
      <p>${esc(o.customer_phone)} · ${esc(o.delivery_address || "Adresse non précisée")}</p>
      <p>${o.items.map(i => `${esc(i.name)} × ${i.quantity}`).join(" ; ")}</p>
      <small>Paiement : ${esc(o.payment_method)} · Reçue : ${esc(o.created_at)}</small>
      <div class="order-controls">
        <label>État<select data-order="${o.id}" data-field="orderStatus">
          ${option("new","Nouvelle",o.order_status)}${option("confirmed","Confirmée",o.order_status)}${option("preparing","En préparation",o.order_status)}${option("shipped","Expédiée",o.order_status)}${option("delivered","Livrée",o.order_status)}${option("cancelled","Annulée",o.order_status)}
        </select></label>
        <label>Paiement<select data-order="${o.id}" data-field="paymentStatus">
          ${option("pending","En attente",o.payment_status)}${option("paid","Payé",o.payment_status)}${option("failed","Échec",o.payment_status)}
        </select></label>
        <button class="secondary-btn save-order" data-id="${o.id}">Enregistrer</button>
      </div></article>`).join("");
    node.querySelectorAll(".save-order").forEach(btn => btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const orderStatus = node.querySelector(`[data-order="${id}"][data-field="orderStatus"]`).value;
      const paymentStatus = node.querySelector(`[data-order="${id}"][data-field="paymentStatus"]`).value;
      try { await api(`/api/admin/orders/${id}`, {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderStatus,paymentStatus})}); alert("Commande mise à jour."); loadOrders(); loadTickets(); }
      catch(err) { alert(err.message); }
    }));
  } catch(err) { node.textContent = err.message; }
}
function option(value,label,current) { return `<option value="${value}" ${value===current?"selected":""}>${label}</option>`; }


const giftForm = document.querySelector("#giftForm");
const giftMessage = document.querySelector("#giftMessage");
const adminGifts = document.querySelector("#adminGifts");
const adminTickets = document.querySelector("#adminTickets");
if (giftForm) giftForm.addEventListener("submit", async e => {
  e.preventDefault(); giftMessage.textContent = "Ajout du cadeau…";
  try {
    await api("/api/admin/gifts", { method: "POST", body: new FormData(giftForm) });
    giftForm.reset(); giftMessage.textContent = "Cadeau ajouté avec succès.";
    loadGifts(); loadTickets();
  } catch (err) { giftMessage.textContent = err.message; }
});
async function loadGifts() {
  if (!adminGifts) return;
  try {
    const gifts = await api("/api/admin/gifts");
    if (!gifts.length) { adminGifts.innerHTML = '<p class="empty">Aucun cadeau enregistré.</p>'; return; }
    adminGifts.innerHTML = gifts.map(g => `<article class="gift-admin-card">
      ${g.image_url ? `<img src="${esc(g.image_url)}" alt="${esc(g.name)}">` : '<div class="gift-placeholder">🎁</div>'}
      <div class="gift-admin-info"><strong>${esc(g.name)}</strong><small>Stock : ${g.stock} · Valeur : ${new Intl.NumberFormat("fr-FR").format(g.value)} FCFA · ${g.active ? "Actif" : "Désactivé"}</small><p>${esc(g.description || "")}</p></div>
      <div class="gift-admin-actions"><button class="secondary-btn toggle-gift" data-id="${g.id}" data-active="${g.active ? 0 : 1}">${g.active ? "Désactiver" : "Activer"}</button><button class="delete-btn delete-gift" data-id="${g.id}">Supprimer</button></div>
    </article>`).join("");
    adminGifts.querySelectorAll(".toggle-gift").forEach(btn => btn.addEventListener("click", async () => {
      try { await api(`/api/admin/gifts/${btn.dataset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: Number(btn.dataset.active) }) }); loadGifts(); loadTickets(); }
      catch (err) { alert(err.message); }
    }));
    adminGifts.querySelectorAll(".delete-gift").forEach(btn => btn.addEventListener("click", async () => {
      if (!confirm("Supprimer ce cadeau ?")) return;
      try { await api(`/api/admin/gifts/${btn.dataset.id}`, { method: "DELETE" }); loadGifts(); loadTickets(); }
      catch (err) { alert(err.message); }
    }));
  } catch (err) { adminGifts.textContent = err.message; }
}
async function loadTickets() {
  if (!adminTickets) return;
  try {
    const [tickets, gifts] = await Promise.all([api("/api/admin/tickets"), api("/api/admin/gifts")]);
    if (!tickets.length) { adminTickets.innerHTML = '<p class="empty">Aucun ticket pour le moment. Les commandes de 15 000 FCFA ou plus créeront automatiquement un ticket.</p>'; return; }
    const available = gifts.filter(g => g.active && g.stock > 0);
    adminTickets.innerHTML = tickets.map(t => `<article class="order-card promo-ticket-admin">
      <div class="order-head"><strong>Ticket #${t.id} · Commande #${t.order_id}</strong><b>${new Intl.NumberFormat("fr-FR").format(t.total)} FCFA</b></div>
      <p>Client : ${esc(t.customer_name)} · ${esc(t.customer_phone)}</p>
      <p>Commande : ${esc(t.order_status)} · Paiement : ${esc(t.payment_status)}</p>
      <p>État : <strong>${t.status === "awaiting_gift" ? "En attente d'attribution" : t.status === "ready" ? "Cadeau attribué" : "Ticket ouvert"}</strong></p>
      ${t.gift_name ? `<p>Cadeau attribué : <strong>${esc(t.gift_name)}</strong></p>` : `<div class="ticket-assign-row"><label>Choisir le cadeau<select class="gift-choice" data-ticket="${t.id}"><option value="">Sélectionner un cadeau…</option>${available.map(g => `<option value="${g.id}">${esc(g.name)} (stock : ${g.stock})</option>`).join("")}</select></label><button class="primary-btn assign-gift" data-id="${t.id}" ${(available.length && !["new","cancelled"].includes(t.order_status) && t.payment_status !== "failed") ? "" : "disabled"}>Attribuer le cadeau</button></div>`}
      <small>Créé le : ${esc(t.created_at)}${t.opened_at ? ` · Ouvert le : ${esc(t.opened_at)}` : ""}</small>
    </article>`).join("");
    adminTickets.querySelectorAll(".assign-gift").forEach(btn => btn.addEventListener("click", async () => {
      const select = adminTickets.querySelector(`.gift-choice[data-ticket="${btn.dataset.id}"]`);
      if (!select || !select.value) { alert("Choisis d'abord un cadeau."); return; }
      if (!confirm("Confirmer l'attribution de ce cadeau ? Cette action diminuera le stock.")) return;
      try {
        await api(`/api/admin/tickets/${btn.dataset.id}/assign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ giftId: Number(select.value) }) });
        alert("Cadeau attribué. Le client peut maintenant ouvrir son ticket."); loadTickets(); loadGifts();
      } catch (err) { alert(err.message); }
    }));
  } catch (err) { adminTickets.textContent = err.message; }
}
