const container = document.querySelector("#products");
const search = document.querySelector("#search");
const cartDrawer = document.querySelector("#cartDrawer");
const checkoutModal = document.querySelector("#checkoutModal");
const cartItemsNode = document.querySelector("#cartItems");
const cartCount = document.querySelector("#cartCount");
const cartTotal = document.querySelector("#cartTotal");
let allProducts = [];
let cart = [];
let config = { whatsappNumber: "" };
document.querySelector("#year").textContent = new Date().getFullYear();
const money = n => new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function mediaMarkup(media) {
  if (!media || !media.length) return '<div class="media-box"><span>Image bientôt disponible</span></div>';
  const m = media[0];
  return `<div class="media-box">${m.type === "video"
    ? `<video src="${m.url}" controls preload="metadata"></video>`
    : `<img src="${m.url}" alt="Photo du produit" loading="lazy">`}</div>`;
}
function render(items) {
  if (!items.length) { container.innerHTML = '<p class="empty">Aucun produit trouvé pour le moment.</p>'; return; }
  container.innerHTML = items.map(p => `<article class="product-card">
    ${mediaMarkup(p.media)}
    <div class="product-info"><span class="category">${escapeHtml(p.category || "Autres")}</span>
    <h3>${escapeHtml(p.name)}</h3><p class="price">${money(p.price)}</p>
    <p class="description">${escapeHtml(p.description || "")}</p>
    <button class="primary-btn add-cart" data-id="${p.id}">Ajouter au panier</button></div></article>`).join("");
  container.querySelectorAll(".add-cart").forEach(btn => btn.addEventListener("click", () => addToCart(Number(btn.dataset.id))));
}
function addToCart(id) {
  const found = cart.find(x => x.productId === id);
  if (found) found.quantity = Math.min(99, found.quantity + 1);
  else cart.push({ productId: id, quantity: 1 });
  renderCart();
}
function renderCart() {
  const count = cart.reduce((sum, x) => sum + x.quantity, 0);
  const total = cart.reduce((sum, x) => {
    const p = allProducts.find(p => p.id === x.productId); return sum + (p ? p.price * x.quantity : 0);
  }, 0);
  cartCount.textContent = count; cartTotal.textContent = money(total);
  if (!cart.length) { cartItemsNode.innerHTML = '<p class="empty">Votre panier est vide.</p>'; return; }
  cartItemsNode.innerHTML = cart.map(x => {
    const p = allProducts.find(p => p.id === x.productId);
    if (!p) return "";
    return `<div class="cart-line"><div><strong>${escapeHtml(p.name)}</strong><small>${money(p.price)} / unité</small></div>
      <div class="quantity"><button data-id="${p.id}" data-delta="-1" aria-label="Diminuer">−</button><b>${x.quantity}</b><button data-id="${p.id}" data-delta="1" aria-label="Augmenter">+</button></div></div>`;
  }).join("");
  cartItemsNode.querySelectorAll(".quantity button").forEach(btn => btn.addEventListener("click", () => {
    const item = cart.find(x => x.productId === Number(btn.dataset.id));
    if (item) { item.quantity += Number(btn.dataset.delta); if (item.quantity < 1) cart = cart.filter(x => x !== item); renderCart(); }
  }));
}
function openLayer(node) { node.classList.add("visible"); node.setAttribute("aria-hidden","false"); }
function closeLayer(node) { node.classList.remove("visible"); node.setAttribute("aria-hidden","true"); }
document.querySelector("#cartOpen").addEventListener("click", () => openLayer(cartDrawer));
document.querySelector("#cartClose").addEventListener("click", () => closeLayer(cartDrawer));
document.querySelector("#checkoutClose").addEventListener("click", () => closeLayer(checkoutModal));
document.querySelector("#checkoutOpen").addEventListener("click", () => {
  if (!cart.length) return alert("Votre panier est vide.");
  closeLayer(cartDrawer); openLayer(checkoutModal);
});
document.querySelector("#checkoutForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = document.querySelector("#checkoutMessage");
  const data = Object.fromEntries(new FormData(form).entries());
  data.items = cart.map(x => ({...x}));
  msg.textContent = "Enregistrement de votre commande…";
  try {
    const r = await fetch("/api/orders", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "Commande impossible.");
    const lines = cart.map(x => { const p = allProducts.find(p => p.id === x.productId); return `${p ? p.name : "Produit"} x${x.quantity}`; }).join(", ");
    const whatsappText = `Bonjour, je viens de passer la commande n°${result.orderId} chez MOUMINE LIGDI TÉLÉCOM. Articles : ${lines}. Total : ${money(result.total)}. Nom : ${data.customerName}. Téléphone : ${data.customerPhone}. Paiement : ${{cash_on_delivery:"Paiement à la livraison",orange_money:"Orange Money",moov_money:"Moov Money",wave:"Wave"}[data.paymentMethod] || data.paymentMethod}.`;
    cart = []; renderCart(); form.reset();
    msg.textContent = `Commande n°${result.orderId} enregistrée. Total : ${money(result.total)}. La boutique doit confirmer votre commande.`;
    if (result.promoEligible && result.ticket) {
      const ticketLink = document.createElement("a");
      ticketLink.href = result.ticket.url;
      ticketLink.className = "primary-btn ticket-result-link";
      ticketLink.textContent = "Voir mon TICKET PROMO";
      ticketLink.target = "_blank";
      ticketLink.rel = "noopener noreferrer";
      msg.append(document.createElement("br"), ticketLink);
      msg.append(document.createTextNode(" Votre cadeau sera visible après son attribution par la boutique."));
    } else {
      msg.append(document.createTextNode(` Un ticket promo est offert à partir de ${money(config.promoMinimumTotal || 15000)} d'achat.`));
    }
    if (config.whatsappNumber) {
      const url = `https://wa.me/${encodeURIComponent(config.whatsappNumber)}?text=${encodeURIComponent(whatsappText)}`;
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      msg.textContent += " WhatsApp sera activé lorsque le numéro de la boutique sera configuré.";
    }
  } catch(err) { msg.textContent = err.message; }
});
search.addEventListener("input", () => {
  const q = search.value.toLocaleLowerCase("fr");
  render(allProducts.filter(p => `${p.name} ${p.category} ${p.description}`.toLocaleLowerCase("fr").includes(q)));
});
async function load() {
  try {
    const [r, c] = await Promise.all([fetch("/api/products"), fetch("/api/config")]);
    if (!r.ok) throw new Error();
    allProducts = await r.json(); config = await c.json();
    const tiktok = document.querySelector("#tiktokLink");
    if (config.tiktokUrl && /^https:\/\/(www\.)?tiktok\.com\//i.test(config.tiktokUrl)) {
      tiktok.href = config.tiktokUrl; tiktok.hidden = false;
    }
    render(allProducts); renderCart();
  } catch { container.innerHTML = '<p class="empty">Impossible de charger les produits. Réessayez plus tard.</p>'; }
}
load();