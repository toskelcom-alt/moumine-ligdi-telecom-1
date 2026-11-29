const params = new URLSearchParams(location.search);
const token = params.get("token") || "";
const statusNode = document.querySelector("#ticketStatus");
const openButton = document.querySelector("#openTicket");
const reveal = document.querySelector("#giftReveal");
const message = document.querySelector("#ticketMessage");
let ticket = null;
const esc = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function loadTicket() {
  if (!/^[a-f0-9]{48}$/.test(token)) { statusNode.textContent = "Lien de ticket invalide."; return; }
  try {
    const response = await fetch(`/api/tickets/${token}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Ticket introuvable.");
    ticket = data;
    if (data.status === "awaiting_gift") {
      statusNode.textContent = "Votre ticket est enregistré. La boutique prépare votre cadeau. Revenez bientôt !";
      openButton.hidden = true;
      window.setTimeout(loadTicket, 15000);
    } else if (data.status === "ready") {
      statusNode.textContent = "Votre cadeau est prêt. Appuyez pour ouvrir votre ticket.";
      openButton.hidden = false;
    } else {
      showGift(data);
    }
  } catch (error) { statusNode.textContent = error.message; }
}
function showGift(data) {
  statusNode.textContent = "FÉLICITATIONS ! Voici le cadeau choisi pour vous.";
  openButton.hidden = true;
  reveal.hidden = false;
  reveal.innerHTML = `${data.gift_image ? `<img class="ticket-gift-image" src="${esc(data.gift_image)}" alt="Photo du cadeau">` : '<div class="ticket-gift-emoji">🎉🎁🎉</div>'}<h2>${esc(data.gift_name || "Votre cadeau")}</h2><p>${esc(data.gift_description || "Merci pour votre confiance et votre achat !")}</p>`;
}
openButton.addEventListener("click", async () => {
  openButton.disabled = true;
  message.textContent = "Ouverture de votre ticket…";
  try {
    const response = await fetch(`/api/tickets/${token}/open`, { method: "POST" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Impossible d'ouvrir le ticket.");
    document.querySelector(".ticket-card").classList.add("ticket-reveal-animation");
    showGift(data);
    message.textContent = "Votre cadeau a été révélé. Présentez ce ticket à la boutique pour le récupérer.";
  } catch (error) { message.textContent = error.message; openButton.disabled = false; }
});
loadTicket();
