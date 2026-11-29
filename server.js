require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
// Render: définir DATA_DIR=/var/data et monter un disque persistant sur /var/data.
// En local, les données restent dans le dossier du projet.
const DATA_DIR = process.env.DATA_DIR || ROOT;
const uploadDir = path.join(DATA_DIR, "uploads");
const PROMO_MINIMUM_TOTAL = 15000;
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

if (!process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) {
  console.error("Configure ADMIN_PASSWORD et SESSION_SECRET dans .env");
  process.exit(1);
}

const db = new Database(path.join(DATA_DIR, "data.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    price INTEGER NOT NULL CHECK(price >= 0),
    category TEXT DEFAULT 'Autres',
    media TEXT DEFAULT '[]',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    delivery_address TEXT DEFAULT '',
    items TEXT NOT NULL,
    total INTEGER NOT NULL CHECK(total >= 0),
    payment_method TEXT NOT NULL,
    payment_status TEXT DEFAULT 'pending',
    order_status TEXT DEFAULT 'new',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS gifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
    value INTEGER NOT NULL DEFAULT 0 CHECK(value >= 0),
    image_url TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS promo_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    token TEXT NOT NULL UNIQUE,
    gift_id INTEGER REFERENCES gifts(id),
    status TEXT NOT NULL DEFAULT 'awaiting_gift',
    opened_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

app.set("trust proxy", 1); // HTTPS derrière le proxy Render
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: "moumine.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 8 *  60 * 60 * 1000
  }
}));
app.use("/uploads", express.static(uploadDir));
app.use(express.static(path.join(ROOT, "public")));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`);
  }
});
const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm"]);
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => cb(null, allowed.has(file.mimetype))
});

const requireAdmin = (req, res, next) => {
  if (!req.session.isAdmin) return res.status(401).json({ error: "Connexion administrateur requise." });
  next();
};

app.post("/api/admin/login", (req, res) => {
  const password = String(req.body.password || "");
  if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: "Mot de passe incorrect." });
  req.session.isAdmin = true;
  res.json({ message: "Connexion réussie." });
});
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ message: "Déconnexion réussie." }));
});
app.get("/api/admin/session", (req, res) => res.json({ authenticated: !!req.session.isAdmin }));


// Configuration publique : aucun secret n'est exposé au navigateur.
app.get("/api/config", (_req, res) => {
  res.json({
    whatsappNumber: process.env.WHATSAPP_NUMBER || "22672642190",
    phoneNumber: process.env.PHONE_NUMBER || "22664384985",
    tiktokUrl: process.env.TIKTOK_URL || "https://www.tiktok.com/@filsguandamin?_r=1&_t=ZN-9BoI9JeBiMA",
    promoMinimumTotal: PROMO_MINIMUM_TOTAL
  });
});

// Commande sans compte client : les prix sont recalculés côté serveur.
app.post("/api/orders", (req, res) => {
  const customerName = String(req.body.customerName || "").trim().slice(0, 100);
  const customerPhone = String(req.body.customerPhone || "").trim().slice(0, 30);
  const deliveryAddress = String(req.body.deliveryAddress || "").trim().slice(0, 500);
  const paymentMethod = String(req.body.paymentMethod || "");
  const requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
  const allowedPayments = new Set(["cash_on_delivery", "orange_money", "moov_money", "wave"]);

  if (!customerName || !customerPhone || !requestedItems.length || requestedItems.length > 30 ||
      !allowedPayments.has(paymentMethod)) {
    return res.status(400).json({ error: "Informations de commande incomplètes ou invalides." });
  }

  const cleanItems = [];
  let total = 0;
  for (const item of requestedItems) {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(productId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      return res.status(400).json({ error: "Produit ou quantité invalide." });
    }
    const product = db.prepare("SELECT id, name, price FROM products WHERE id = ?").get(productId);
    if (!product) return res.status(400).json({ error: "Un produit de votre panier n'est plus disponible." });
    cleanItems.push({ productId: product.id, name: product.name, unitPrice: product.price, quantity });
    total += product.price * quantity;
    if (!Number.isSafeInteger(total)) return res.status(400).json({ error: "Montant total invalide." });
  }

  const createOrder = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO orders (customer_name, customer_phone, delivery_address, items, total, payment_method)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(customerName, customerPhone, deliveryAddress, JSON.stringify(cleanItems), total, paymentMethod);
    let ticket = null;
    if (total >= PROMO_MINIMUM_TOTAL) {
      const token = crypto.randomBytes(24).toString("hex");
      const ticketResult = db.prepare("INSERT INTO promo_tickets (order_id, token) VALUES (?, ?)")
        .run(result.lastInsertRowid, token);
      ticket = { id: ticketResult.lastInsertRowid, url: `/ticket.html?token=${token}` };
    }
    return { orderId: result.lastInsertRowid, ticket };
  });
  const created = createOrder();

  res.status(201).json({
    orderId: created.orderId,
    total,
    paymentStatus: "pending",
    promoEligible: total >= PROMO_MINIMUM_TOTAL,
    promoMinimumTotal: PROMO_MINIMUM_TOTAL,
    ticket: created.ticket,
    message: "Commande enregistrée. Le commerçant doit confirmer votre commande."
  });
});

app.get("/api/admin/orders", requireAdmin, (_req, res) => {
  const rows = db.prepare("SELECT * FROM orders ORDER BY created_at DESC").all();
  res.json(rows.map(row => ({ ...row, items: JSON.parse(row.items || "[]") })));
});

app.patch("/api/admin/orders/:id", requireAdmin, (req, res) => {
  const orderStatus = String(req.body.orderStatus || "");
  const paymentStatus = String(req.body.paymentStatus || "");
  const validOrder = new Set(["new", "confirmed", "preparing", "shipped", "delivered", "cancelled"]);
  const validPayment = new Set(["pending", "paid", "failed"]);
  if (!validOrder.has(orderStatus) || !validPayment.has(paymentStatus)) {
    return res.status(400).json({ error: "Statut invalide." });
  }
  const result = db.prepare("UPDATE orders SET order_status=?, payment_status=? WHERE id=?")
    .run(orderStatus, paymentStatus, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Commande introuvable." });
  res.json({ message: "Commande mise à jour." });
});

// Gestion des cadeaux et tickets promotionnels (administrateur uniquement).
app.get("/api/admin/gifts", requireAdmin, (_req, res) => {
  res.json(db.prepare("SELECT * FROM gifts ORDER BY created_at DESC").all());
});
app.post("/api/admin/gifts", requireAdmin, upload.single("image"), (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 120);
  const description = String(req.body.description || "").trim().slice(0, 500);
  const stock = Number(req.body.stock);
  const value = Number(req.body.value || 0);
  if (!name || !Number.isSafeInteger(stock) || stock < 0 || !Number.isSafeInteger(value) || value < 0) {
    cleanup(req.file ? [req.file] : []);
    return res.status(400).json({ error: "Nom, stock et valeur du cadeau invalides." });
  }
  if (req.file && !req.file.mimetype.startsWith("image/")) {
    cleanup([req.file]);
    return res.status(400).json({ error: "La photo du cadeau doit être une image." });
  }
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : "";
  const result = db.prepare("INSERT INTO gifts (name, description, stock, value, image_url) VALUES (?, ?, ?, ?, ?)")
    .run(name, description, stock, value, imageUrl);
  res.status(201).json({ id: result.lastInsertRowid, message: "Cadeau ajouté." });
});
app.patch("/api/admin/gifts/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const gift = db.prepare("SELECT * FROM gifts WHERE id=?").get(id);
  if (!gift) return res.status(404).json({ error: "Cadeau introuvable." });
  const active = req.body.active === false || req.body.active === 0 ? 0 : 1;
  db.prepare("UPDATE gifts SET active=? WHERE id=?").run(active, id);
  res.json({ message: "Cadeau mis à jour." });
});
app.delete("/api/admin/gifts/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const used = db.prepare("SELECT COUNT(*) AS count FROM promo_tickets WHERE gift_id=?").get(id).count;
  if (used) return res.status(409).json({ error: "Ce cadeau est déjà attribué à un ticket. Désactive-le plutôt que de le supprimer." });
  const gift = db.prepare("SELECT * FROM gifts WHERE id=?").get(id);
  if (!gift) return res.status(404).json({ error: "Cadeau introuvable." });
  db.prepare("DELETE FROM gifts WHERE id=?").run(id);
  if (gift.image_url) removeMediaFiles([{ url: gift.image_url }]);
  res.json({ message: "Cadeau supprimé." });
});
app.get("/api/admin/tickets", requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT t.id, t.order_id, t.status, t.created_at, t.opened_at,
    o.customer_name, o.customer_phone, o.total, o.order_status, o.payment_status, g.name AS gift_name, g.stock AS gift_stock
    FROM promo_tickets t JOIN orders o ON o.id=t.order_id
    LEFT JOIN gifts g ON g.id=t.gift_id ORDER BY t.created_at DESC`).all();
  res.json(rows);
});
app.post("/api/admin/tickets/:id/assign", requireAdmin, (req, res) => {
  const ticketId = Number(req.params.id);
  const giftId = Number(req.body.giftId);
  const assign = db.transaction(() => {
    const ticket = db.prepare(`SELECT t.*, o.order_status, o.payment_status
      FROM promo_tickets t JOIN orders o ON o.id=t.order_id WHERE t.id=?`).get(ticketId);
    if (!ticket) throw new Error("Ticket introuvable.");
    if (ticket.order_status === "new" || ticket.order_status === "cancelled" || ticket.payment_status === "failed") {
      throw new Error("Confirme d'abord la commande et vérifie son paiement avant d'attribuer le cadeau.");
    }
    if (ticket.gift_id) throw new Error("Un cadeau est déjà attribué à ce ticket.");
    const gift = db.prepare("SELECT * FROM gifts WHERE id=? AND active=1").get(giftId);
    if (!gift) throw new Error("Cadeau introuvable ou désactivé.");
    if (gift.stock < 1) throw new Error("Ce cadeau n'est plus en stock.");
    db.prepare("UPDATE gifts SET stock=stock-1 WHERE id=? AND stock>0").run(giftId);
    db.prepare("UPDATE promo_tickets SET gift_id=?, status='ready' WHERE id=? AND gift_id IS NULL").run(giftId, ticketId);
    return gift.name;
  });
  try { const giftName = assign(); res.json({ message: `Cadeau « ${giftName} » attribué au ticket.` }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});
app.get("/api/tickets/:token", (req, res) => {
  const token = String(req.params.token || "");
  if (!/^[a-f0-9]{48}$/.test(token)) return res.status(404).json({ error: "Ticket introuvable." });
  const ticket = db.prepare(`SELECT t.id, t.status, t.opened_at, o.customer_name,
    CASE WHEN t.gift_id IS NOT NULL THEN g.name ELSE NULL END AS gift_name,
    CASE WHEN t.gift_id IS NOT NULL THEN g.description ELSE NULL END AS gift_description,
    CASE WHEN t.gift_id IS NOT NULL THEN g.image_url ELSE NULL END AS gift_image
    FROM promo_tickets t JOIN orders o ON o.id=t.order_id
    LEFT JOIN gifts g ON g.id=t.gift_id WHERE t.token=?`).get(token);
  if (!ticket) return res.status(404).json({ error: "Ticket introuvable." });
  res.json(ticket);
});
app.post("/api/tickets/:token/open", (req, res) => {
  const token = String(req.params.token || "");
  const ticket = db.prepare("SELECT id, status FROM promo_tickets WHERE token=?").get(token);
  if (!ticket) return res.status(404).json({ error: "Ticket introuvable." });
  if (ticket.status === "awaiting_gift") return res.status(409).json({ error: "Votre cadeau est en cours de préparation. Revenez un peu plus tard." });
  db.prepare("UPDATE promo_tickets SET status='opened', opened_at=COALESCE(opened_at, CURRENT_TIMESTAMP) WHERE id=?").run(ticket.id);
  const result = db.prepare(`SELECT t.id, t.status, t.opened_at, g.name AS gift_name,
    g.description AS gift_description, g.image_url AS gift_image
    FROM promo_tickets t LEFT JOIN gifts g ON g.id=t.gift_id WHERE t.id=?`).get(ticket.id);
  res.json(result);
});

app.get("/api/products", (_req, res) => {
  const rows = db.prepare("SELECT * FROM products ORDER BY created_at DESC").all();
  res.json(rows.map(row => ({ ...row, media: JSON.parse(row.media || "[]") })));
});
app.get("/api/products/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM products WHERE id = ?").get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Produit introuvable." });
  res.json({ ...row, media: JSON.parse(row.media || "[]") });
});

app.post("/api/products", requireAdmin, upload.array("media", 6), (req, res) => {
  const name = String(req.body.name || "").trim();
  const description = String(req.body.description || "").trim();
  const category = String(req.body.category || "Autres").trim().slice(0, 60);
  const price = Number(req.body.price);
  if (!name || !Number.isSafeInteger(price) || price < 0) {
    cleanup(req.files);
    return res.status(400).json({ error: "Nom et prix valide en FCFA obligatoires." });
  }
  const media = (req.files || []).map(f => ({
    url: `/uploads/${f.filename}`,
    type: f.mimetype.startsWith("video/") ? "video" : "image"
  }));
  const result = db.prepare(
    "INSERT INTO products (name, description, price, category, media) VALUES (?, ?, ?, ?, ?)"
  ).run(name, description, price, category, JSON.stringify(media));
  res.status(201).json({ id: result.lastInsertRowid, message: "Produit publié." });
});

app.put("/api/products/:id", requireAdmin, upload.array("media", 6), (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!old) { cleanup(req.files); return res.status(404).json({ error: "Produit introuvable." }); }
  const name = String(req.body.name || "").trim();
  const price = Number(req.body.price);
  if (!name || !Number.isSafeInteger(price) || price < 0) {
    cleanup(req.files);
    return res.status(400).json({ error: "Nom et prix valide en FCFA obligatoires." });
  }
  const newFiles = (req.files || []).map(f => ({
    url: `/uploads/${f.filename}`,
    type: f.mimetype.startsWith("video/") ? "video" : "image"
  }));
  const media = newFiles.length ? newFiles : JSON.parse(old.media || "[]");
  db.prepare("UPDATE products SET name=?, description=?, price=?, category=?, media=? WHERE id=?")
    .run(name, String(req.body.description || "").trim(),
      price, String(req.body.category || "Autres").trim().slice(0, 60), JSON.stringify(media), id);
  if (newFiles.length) removeMediaFiles(JSON.parse(old.media || "[]"));
  res.json({ message: "Produit modifié." });
});

app.delete("/api/products/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!row) return res.status(404).json({ error: "Produit introuvable." });
  db.prepare("DELETE FROM products WHERE id = ?").run(id);
  removeMediaFiles(JSON.parse(row.media || "[]"));
  res.json({ message: "Produit supprimé." });
});

function cleanup(files = []) { for (const f of files) fs.unlink(f.path, () => {}); }
function removeMediaFiles(media) {
  for (const item of media) {
    const filename = path.basename(item.url || "");
    if (filename) fs.unlink(path.join(uploadDir, filename), () => {});
  }
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: "Fichier trop volumineux ou trop nombreux (maximum 50 Mo par fichier, 6 fichiers)." });
  console.error(err);
  res.status(500).json({ error: "Erreur interne du serveur." });
});

app.listen(PORT, () => console.log(`MOUMINE LIGDI TÉLÉCOM : http://localhost:${PORT}`));
