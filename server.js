"use strict";
/* Trusted Marketplace marketplace server. No npm dependencies: Node 22+ only. */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "marketplace.db"));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL,
  pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listings(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, category TEXT NOT NULL,
  price INTEGER NOT NULL, cond TEXT NOT NULL, location TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  image TEXT, stock INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status, created_at);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, no TEXT NOT NULL UNIQUE, buyer_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  phone TEXT NOT NULL, delivery TEXT NOT NULL, pay TEXT NOT NULL, subtotal INTEGER NOT NULL, fee INTEGER NOT NULL,
  total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'awaiting_payment', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), listing_id INTEGER NOT NULL REFERENCES listings(id),
  seller_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS categories(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, hue INTEGER NOT NULL, icon TEXT NOT NULL, position INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS offers(
  id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id), buyer_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ads(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, image TEXT NOT NULL,
  contact TEXT NOT NULL, method TEXT NOT NULL, reference TEXT NOT NULL, days INTEGER NOT NULL,
  price INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL,
  starts_at INTEGER, ends_at INTEGER);
`);

const userColumns = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
if (!userColumns.includes("banned")) db.exec("ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0");
if (!userColumns.includes("seller_payment_status")) db.exec("ALTER TABLE users ADD COLUMN seller_payment_status TEXT NOT NULL DEFAULT 'unpaid'");
if (!userColumns.includes("seller_payment_method")) db.exec("ALTER TABLE users ADD COLUMN seller_payment_method TEXT");
if (!userColumns.includes("seller_payment_reference")) db.exec("ALTER TABLE users ADD COLUMN seller_payment_reference TEXT");
if (!userColumns.includes("seller_payment_submitted_at")) db.exec("ALTER TABLE users ADD COLUMN seller_payment_submitted_at INTEGER");
if (!userColumns.includes("seller_paid_at")) db.exec("ALTER TABLE users ADD COLUMN seller_paid_at INTEGER");
const ADMIN_EMAILS = String(process.env.ADMIN_EMAIL || "")
  .split(",")
  .map(email => email.trim().toLowerCase())
  .filter(Boolean);
const ADMIN_EMAIL = ADMIN_EMAILS[0] || "";
const isAdmin = (u) => !!u && ADMIN_EMAILS.includes(u.email);
const ICONS = ["phone", "laptop", "headphones", "shirt", "sofa", "plant", "car", "book", "tag", "basket", "wrench"];
if (!db.prepare("SELECT 1 FROM categories LIMIT 1").get()) {
  [["phones", "Phones & Tablets", 200, "phone"], ["computers", "Computers", 225, "laptop"], ["electronics", "Electronics", 265, "headphones"], ["fashion", "Fashion", 335, "shirt"],
   ["home", "Home & Furniture", 32, "sofa"], ["farm", "Farm & Food", 95, "plant"], ["vehicles", "Vehicles", 12, "car"], ["books", "Books & Study", 165, "book"]]
    .forEach((c, i) => db.prepare("INSERT INTO categories(id,name,hue,icon,position) VALUES(?,?,?,?,?)").run(c[0], c[1], c[2], c[3], i));
}
const catIds = () => db.prepare("SELECT id FROM categories").all().map((r) => r.id);
const CONDITIONS = ["New", "Like new", "Good", "Fresh"];
const DELIVERY = { pickup: 0, boda: 8000, courier: 25000 };
const PAYMENTS = ["momo", "airtel", "card", "cod"];
const now = () => Date.now();
const q = (sql) => db.prepare(sql);

/* ---------- email alerts (optional) ---------- */
const MAIL_KEY = process.env.RESEND_API_KEY || "";
const MAIL_FROM = process.env.MAIL_FROM || "Trusted Marketplace <onboarding@resend.dev>";
const MAIL_URL = process.env.MAIL_API_URL || "https://api.resend.com/emails";
function sendMail(to, subject, text) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!MAIL_KEY || !recipients.length) return Promise.resolve(false);
  return fetch(MAIL_URL, { method: "POST", headers: { Authorization: "Bearer " + MAIL_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ from: MAIL_FROM, to: recipients, subject, text }) })
    .then((r) => { if (!r.ok) console.error("Email delivery failed with status " + r.status); return r.ok; })
    .catch((e) => { console.error("Email delivery failed: " + e.message); return false; });
}
function notifyAdmins(subject, text) {
  if (ADMIN_EMAILS.length) sendMail(ADMIN_EMAILS, subject, text);
}
function notifyOrder(order, lines, buyer, delivery) {
  const money = (n) => "UGX " + Math.round(n).toLocaleString("en-US");
  const items = lines.map((x) => "- " + x.l.title + " x " + x.qty + " (" + money(x.l.price * x.qty) + ")").join("\n");
  const body = "Order " + order.no + "\n\n" + items + "\n\nDelivery: " + delivery + "\nTotal: " + money(order.total) + "\nPayment plan: " + order.pay + "\n\nBuyer: " + buyer.name + ", " + buyer.phone + "\n";
  notifyAdmins("New order " + order.no, body + "\nOpen the Owner dashboard to manage it.");
  const bySeller = new Map();
  lines.forEach((x) => { if (!bySeller.has(x.l.user_id)) bySeller.set(x.l.user_id, []); bySeller.get(x.l.user_id).push(x); });
  for (const [sid, ls] of bySeller) {
    const seller = q("SELECT email FROM users WHERE id=?").get(sid);
    if (seller && !ADMIN_EMAILS.includes(seller.email)) sendMail(seller.email, "You have a new order " + order.no,
      "Someone ordered your item. Call the buyer to arrange payment and handover.\n\n" + ls.map((x) => "- " + x.l.title + " x " + x.qty).join("\n") + "\n\nBuyer: " + buyer.name + ", " + buyer.phone + "\nDelivery: " + delivery + "\n");
  }
}

/* ---------- helpers ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => new HttpError(400, m);

function hashPassword(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString("hex"); }
function sha(s) { return crypto.createHash("sha256").update(s).digest("hex"); }
function cookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach((p) => {
    const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function secureReq(req) { return req.headers["x-forwarded-proto"] === "https" || req.socket.encrypted; }
function setSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = now() + 30 * 864e5;
  q("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)").run(sha(token), userId, expires);
  res.setHeader("Set-Cookie", `tm_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secureReq(req) ? "; Secure" : ""}`);
}
function clearSession(req, res) {
  const t = cookies(req).tm_session;
  if (t) q("DELETE FROM sessions WHERE token_hash=?").run(sha(t));
  res.setHeader("Set-Cookie", "tm_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}
function currentUser(req) {
  const t = cookies(req).tm_session; if (!t) return null;
  const row = q("SELECT u.id,u.name,u.email,u.phone,u.created_at,u.banned,u.seller_payment_status,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?").get(sha(t));
  if (!row || row.banned) return null;
  if (row.expires < now()) { q("DELETE FROM sessions WHERE token_hash=?").run(sha(t)); return null; }
  return row;
}
function needUser(req) { const u = currentUser(req); if (!u) throw new HttpError(401, "Please sign in first."); return u; }
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, since: new Date(u.created_at).getFullYear(), admin: isAdmin(u), sellerPaymentStatus: u.seller_payment_status || "unpaid" });
function needAdmin(req) { const u = needUser(req); if (!isAdmin(u)) throw new HttpError(403, "Owner access only."); return u; }

const hits = new Map();
function limit(key, max, windowMs) {
  const t = now(), arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) throw new HttpError(429, "Too many attempts. Please wait a few minutes and try again.");
  arr.push(t); hits.set(key, arr);
}
setInterval(() => { const t = now(); for (const [k, v] of hits) if (!v.some((x) => t - x < 36e5)) hits.delete(k); }, 6e5).unref();
const ip = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

const str = (v, max, label, req = true) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (req && !s) throw bad(`${label} is required.`);
  if (s.length > max) throw bad(`${label} is too long.`);
  return s;
};
const int = (v, min, max, label) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${label} is not valid.`);
  return n;
};

function readBody(req, max = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "DELETE") return resolve({});
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return reject(new HttpError(415, "Send JSON."));
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > max) { reject(new HttpError(413, "That upload is too large.")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}")); } catch { reject(bad("Invalid JSON.")); } });
    req.on("error", reject);
  });
}
function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

/* ---------- images ---------- */
function saveImage(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) throw bad("Photo must be a PNG, JPEG or WebP image.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 4 * 1024 * 1024) throw bad("Photo is larger than 4 MB.");
  const sig = buf.subarray(0, 12).toString("latin1");
  const ok = (m[1] === "png" && buf[0] === 0x89 && sig.slice(1, 4) === "PNG") || (m[1] === "jpeg" && buf[0] === 0xff && buf[1] === 0xd8) || (m[1] === "webp" && sig.slice(0, 4) === "RIFF" && sig.slice(8, 12) === "WEBP");
  if (!ok) throw bad("That file is not a valid image.");
  const name = crypto.randomBytes(16).toString("hex") + "." + (m[1] === "jpeg" ? "jpg" : m[1]);
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return "/uploads/" + name;
}

/* ---------- listing shape ---------- */
function shape(r) {
  return {
    id: r.id, title: r.title, category: r.category, price: r.price, condition: r.cond, location: r.location,
    description: r.description, image: r.image, stock: r.stock, status: r.status,
    ageDays: Math.floor((now() - r.created_at) / 864e5),
    seller: { id: r.user_id, name: r.seller_name, since: new Date(r.seller_since).getFullYear(), sales: r.seller_sales || 0 },
  };
}
const LISTING_SQL = `SELECT l.*, u.name AS seller_name, u.created_at AS seller_since,
  (SELECT COALESCE(SUM(oi.qty),0) FROM order_items oi WHERE oi.seller_id=l.user_id) AS seller_sales
  FROM listings l JOIN users u ON u.id=l.user_id`;

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn });

route("POST", "/api/register", (req, res, b) => {
  limit("reg:" + ip(req), 10, 36e5);
  const name = str(b.name, 80, "Name");
  const email = str(b.email, 120, "Email").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad("Enter a valid email address.");
  const phone = str(b.phone, 20, "Mobile number").replace(/[\s-]/g, "");
  if (!/^\+?\d{9,13}$/.test(phone)) throw bad("Enter a valid mobile number.");
  const pw = typeof b.password === "string" ? b.password : "";
  if (pw.length < 8) throw bad("Password must be at least 8 characters.");
  if (q("SELECT 1 FROM users WHERE email=?").get(email)) throw new HttpError(409, "An account with this email already exists. Try signing in.");
  const salt = crypto.randomBytes(16).toString("hex");
  const r = q("INSERT INTO users(name,email,phone,pass_hash,salt,created_at) VALUES(?,?,?,?,?,?)").run(name, email, phone, hashPassword(pw, salt), salt, now());
  setSession(req, res, Number(r.lastInsertRowid));
  const u = q("SELECT * FROM users WHERE id=?").get(Number(r.lastInsertRowid));
  notifyAdmins("New seller registered: " + name, "A new Trusted Market account has registered.\n\nName: " + name + "\nEmail: " + email + "\nPhone: " + phone + "\n\nOpen the Owner dashboard to review the account.");
  return { user: publicUser(u) };
});

route("POST", "/api/login", (req, res, b) => {
  limit("login:" + ip(req), 12, 15 * 6e4);
  const email = str(b.email, 120, "Email").toLowerCase();
  const u = q("SELECT * FROM users WHERE email=?").get(email);
  const pw = typeof b.password === "string" ? b.password : "";
  const candidate = hashPassword(pw, u ? u.salt : "0".repeat(32));
  if (!u || !crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(u.pass_hash, "hex"))) throw new HttpError(401, "Email or password is not correct.");
  if (u.banned) throw new HttpError(403, "This account has been suspended.");
  setSession(req, res, u.id);
  return { user: publicUser(u) };
});

route("POST", "/api/logout", (req, res) => { clearSession(req, res); return { ok: true }; });
route("GET", "/api/me", (req) => { const u = currentUser(req); return { user: u ? publicUser(u) : null }; });

route("GET", "/api/categories", () => ({ categories: q("SELECT id,name,hue AS h,icon AS ic FROM categories ORDER BY position").all() }));
route("GET", "/api/stats", () => {
  const counts = {}; catIds().forEach((c) => (counts[c] = 0));
  q("SELECT category, COUNT(*) n FROM listings WHERE status='active' GROUP BY category").all().forEach((r) => (counts[r.category] = r.n));
  return { counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
});

route("GET", "/api/ads", () => ({ ads: q("SELECT id,title,description,image,contact,ends_at FROM ads WHERE status='approved' AND ends_at>? ORDER BY created_at DESC LIMIT 6").all(now()) }));

route("POST", "/api/ads", (req, res, b) => {
  limit("ad:" + ip(req), 5, 36e5);
  const title = str(b.title, 70, "Advert title");
  const description = str(b.description, 500, "Description");
  const contact = str(b.contact, 20, "Contact number").replace(/[\\s-]/g, "");
  if (!/^\\+?\\d{9,13}$/.test(contact)) throw bad("Enter a valid phone or WhatsApp number.");
  const method = str(b.method, 10, "Payment method").toLowerCase();
  if (!["mtn", "airtel"].includes(method)) throw bad("Choose MTN or Airtel Money.");
  const reference = str(b.reference, 80, "Transaction reference");
  if (!/^[A-Za-z0-9-]{5,80}$/.test(reference)) throw bad("Enter a valid transaction reference.");
  const days = int(b.days, 7, 30, "Advertising duration");
  if (![7,14,30].includes(days)) throw bad("Choose 7, 14 or 30 days.");
  const prices = {7:10000,14:18000,30:30000};
  const image = saveImage(b.image);
  const r = q("INSERT INTO ads(title,description,image,contact,method,reference,days,price,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(title, description, image, contact, method, reference, days, prices[days], now());
  notifyAdmins("New advert awaiting approval", "New advert: " + title + "\\nContact: " + contact + "\\nDuration: " + days + " days\\nPayment: " + method.toUpperCase() + "\\nReference: " + reference + "\\nAmount: UGX " + prices[days].toLocaleString("en-US") + "\\nReview it in the Owner dashboard.");
  return { id: Number(r.lastInsertRowid), status: "pending" };
});

route("GET", "/api/listings", (req, res, b, params, url) => {
  const sp = url.searchParams, where = ["l.status='active'"], args = [];
  const c = sp.get("category"); if (c && catIds().includes(c)) { where.push("l.category=?"); args.push(c); }
  const cond = sp.get("condition"); if (cond && CONDITIONS.includes(cond)) { where.push("l.cond=?"); args.push(cond); }
  const max = +sp.get("max"); if (max > 0) { where.push("l.price<=?"); args.push(Math.round(max)); }
  const text = (sp.get("q") || "").trim().slice(0, 80).toLowerCase();
  if (text) { where.push("(LOWER(l.title) LIKE ? OR LOWER(l.description) LIKE ? OR LOWER(l.location) LIKE ?)"); const like = "%" + text.replace(/[%_]/g, "") + "%"; args.push(like, like, like); }
  const sort = { low: "l.price ASC", high: "l.price DESC" }[sp.get("sort")] || "l.created_at DESC";
  const limitN = Math.min(+sp.get("limit") || 60, 100);
  const rows = db.prepare(`${LISTING_SQL} WHERE ${where.join(" AND ")} ORDER BY ${sort} LIMIT ${limitN}`).all(...args);
  return { listings: rows.map(shape) };
});

route("GET", "/api/listings/:id", (req, res, b, p) => {
  const r = q(LISTING_SQL + " WHERE l.id=?").get(+p.id);
  if (!r) throw new HttpError(404, "This item is not available.");
  return { listing: shape(r) };
});

route("POST", "/api/listings/batch", (req, res, b) => {
  const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 30).map((x) => +x).filter(Boolean);
  const ADMIN_EMAIL = ADMIN_EMAILS[0] || "";
  if (!ids.length) return { listings: [] };
  const rows = db.prepare(`${LISTING_SQL} WHERE l.id IN (${ids.map(() => "?").join(",")})`).all(...ids);
  return { listings: rows.map(shape) };
});

route("GET", "/api/seller/payment", (req) => {
  const u = needUser(req);
  const row = q("SELECT seller_payment_status,seller_payment_method,seller_payment_reference,seller_payment_submitted_at,seller_paid_at FROM users WHERE id=?").get(u.id);
  return { fee: 5000, status: row.seller_payment_status, method: row.seller_payment_method, reference: row.seller_payment_reference, submittedAt: row.seller_payment_submitted_at, paidAt: row.seller_paid_at,
    methods: [{ id: "mtn", number: "0767221161", name: "Nakayemba Hadijah" }, { id: "airtel", number: "0704487389", name: "Muhumuza Traver" }] };
});
route("POST", "/api/seller/payment", (req, res, b) => {
  const u = needUser(req);
  const method = str(b.method, 10, "Payment method").toLowerCase();
  if (!["mtn", "airtel"].includes(method)) throw bad("Choose MTN Mobile Money or Airtel Money.");
  const reference = str(b.reference, 80, "Transaction reference");
  if (!/^[A-Za-z0-9-]{5,80}$/.test(reference)) throw bad("Enter a valid transaction reference.");
  const row = q("SELECT seller_payment_status FROM users WHERE id=?").get(u.id);
  if (row.seller_payment_status === "approved") throw bad("Your seller registration is already approved.");
  if (row.seller_payment_status === "pending") throw bad("Your payment reference is already awaiting Owner verification.");
  q("UPDATE users SET seller_payment_status='pending',seller_payment_method=?,seller_payment_reference=?,seller_payment_submitted_at=?,seller_paid_at=NULL WHERE id=?")
    .run(method, reference, now(), u.id);
  notifyAdmins("Seller payment awaiting verification", "A seller has submitted a UGX 5,000 registration payment for verification.\n\nSeller: " + u.name + "\nEmail: " + u.email + "\nMethod: " + method.toUpperCase() + "\nTransaction reference: " + reference + "\n\nOpen the Owner dashboard to verify the payment.");
  return { status: "pending" };
});

route("POST", "/api/listings", (req, res, b) => {
  const u = needUser(req);
  if (!isAdmin(u) && q("SELECT seller_payment_status FROM users WHERE id=?").get(u.id).seller_payment_status !== "approved")
    throw new HttpError(403, "Complete the UGX 5,000 seller registration payment and wait for Owner approval before publishing listings.");
  limit("list:" + u.id, 30, 36e5);
  const title = str(b.title, 70, "Title");
  if (!catIds().includes(b.category)) throw bad("Choose a category.");
  if (!CONDITIONS.includes(b.condition)) throw bad("Choose a condition.");
  const price = int(b.price, 1, 2e9, "Price");
  const stock = int(b.stock ?? 1, 1, 9999, "Quantity");
  const location = str(b.location, 80, "Location");
  const description = str(b.description || "", 800, "Description", false);
  const image = b.image ? saveImage(b.image) : null;
  const r = q("INSERT INTO listings(user_id,title,category,price,cond,location,description,image,stock,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run(u.id, title, b.category, price, b.condition, location, description, image, stock, now());
  notifyAdmins("New product listing: " + title, "A new product has been posted on Trusted Market.\n\nProduct: " + title + "\nCategory: " + b.category + "\nPrice: UGX " + price.toLocaleString("en-US") + "\nSeller: " + u.name + "\nSeller email: " + u.email + "\nLocation: " + location + "\n\nOpen the Owner dashboard to review the listing.");
  return { id: Number(r.lastInsertRowid) };
});

route("DELETE", "/api/listings/:id", (req, res, b, p) => {
  const u = needUser(req);
  const r = q("SELECT * FROM listings WHERE id=? AND user_id=?").get(+p.id, u.id);
  if (!r) throw new HttpError(404, "Listing not found.");
  q("UPDATE listings SET status='removed' WHERE id=?").run(r.id);
  return { ok: true };
});

route("POST", "/api/offers", (req, res, b) => {
  const u = needUser(req); limit("offer:" + u.id, 30, 36e5);
  const l = q("SELECT * FROM listings WHERE id=? AND status='active'").get(+b.listingId);
  if (!l) throw new HttpError(404, "This item is not available.");
  if (l.user_id === u.id) throw bad("You can not make an offer on your own item.");
  const amount = int(b.amount, 1, 2e9, "Offer");
  q("INSERT INTO offers(listing_id,buyer_id,amount,created_at) VALUES(?,?,?,?)").run(l.id, u.id, amount, now());
  return { ok: true };
});

route("POST", "/api/orders", (req, res, b) => {
  const u = needUser(req); limit("order:" + u.id, 20, 36e5);
  const name = str(b.name, 80, "Name");
  const phone = str(b.phone, 20, "Mobile number").replace(/[\s-]/g, "");
  if (!/^\+?\d{9,13}$/.test(phone)) throw bad("Enter a valid mobile number.");
  if (!(b.delivery in DELIVERY)) throw bad("Choose a delivery option.");
  if (!PAYMENTS.includes(b.pay)) throw bad("Choose a payment method.");
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30);
  if (!items.length) throw bad("Your cart is empty.");
  let subtotal = 0; const lines = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const it of items) {
      const l = q("SELECT * FROM listings WHERE id=? AND status='active'").get(+it.id);
      const qty = int(it.qty, 1, 9999, "Quantity");
      if (!l) throw bad("An item in your cart is no longer available.");
      if (l.user_id === u.id) throw bad("You can not buy your own item.");
      if (qty > l.stock) throw bad(`Only ${l.stock} of "${l.title}" left.`);
      lines.push({ l, qty }); subtotal += l.price * qty;
    }
    const fee = DELIVERY[b.delivery], total = subtotal + fee;
    const no = "SL-" + crypto.randomBytes(3).toString("hex").toUpperCase();
    const status = b.pay === "cod" ? "pay_on_delivery" : "awaiting_payment";
    const o = q("INSERT INTO orders(no,buyer_id,name,phone,delivery,pay,subtotal,fee,total,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .run(no, u.id, name, phone, b.delivery, b.pay, subtotal, fee, total, status, now());
    for (const { l, qty } of lines) {
      q("INSERT INTO order_items(order_id,listing_id,seller_id,title,price,qty) VALUES(?,?,?,?,?,?)").run(Number(o.lastInsertRowid), l.id, l.user_id, l.title, l.price, qty);
      const left = l.stock - qty;
      q("UPDATE listings SET stock=?, status=? WHERE id=?").run(left, left <= 0 ? "sold" : "active", l.id);
    }
    db.exec("COMMIT");
    notifyOrder({ no, total, pay: b.pay }, lines, { name, phone }, b.delivery);
    return { order: { no, total, fee, subtotal, status, delivery: b.delivery, pay: b.pay } };
  } catch (e) { db.exec("ROLLBACK"); throw e; }
});

route("GET", "/api/account", (req) => {
  const u = needUser(req);
  const listings = db.prepare(LISTING_SQL + " WHERE l.user_id=? AND l.status!='removed' ORDER BY l.created_at DESC").all(u.id).map(shape);
  const orders = q("SELECT * FROM orders WHERE buyer_id=? ORDER BY created_at DESC LIMIT 50").all(u.id).map((o) => ({
    no: o.no, total: o.total, status: o.status, pay: o.pay, delivery: o.delivery, created: o.created_at,
    items: q("SELECT oi.title,oi.price,oi.qty,u.name AS seller,u.phone AS seller_phone FROM order_items oi JOIN users u ON u.id=oi.seller_id WHERE oi.order_id=?").all(o.id),
  }));
  const sales = q(`SELECT oi.title, oi.price, oi.qty, o.no, o.status, o.created_at, o.name AS buyer, o.phone AS buyer_phone, o.delivery
    FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.seller_id=? ORDER BY o.created_at DESC LIMIT 50`).all(u.id);
  const offers = q(`SELECT of.amount, of.created_at, l.title, l.price, u.name AS buyer, u.phone AS buyer_phone
    FROM offers of JOIN listings l ON l.id=of.listing_id JOIN users u ON u.id=of.buyer_id WHERE l.user_id=? ORDER BY of.created_at DESC LIMIT 50`).all(u.id);
  return { user: publicUser(u), listings, orders, sales, offers };
});

/* ---------- owner dashboard ---------- */
route("GET", "/api/admin/overview", (req) => {
  needAdmin(req);
  const n = (sql) => q(sql).get().n;
  const stats = {
    users: n("SELECT COUNT(*) n FROM users"), listings: n("SELECT COUNT(*) n FROM listings WHERE status='active'"),
    orders: n("SELECT COUNT(*) n FROM orders"), openOrders: n("SELECT COUNT(*) n FROM orders WHERE status IN ('awaiting_payment','pay_on_delivery')"),
    offers: n("SELECT COUNT(*) n FROM offers"), value: n("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status!='cancelled'"),
  };
  const users = q("SELECT u.id,u.name,u.email,u.phone,u.created_at,u.banned,(SELECT COUNT(*) FROM listings l WHERE l.user_id=u.id AND l.status='active') AS listings FROM users u ORDER BY u.created_at DESC LIMIT 300").all()
    .map((u) => ({ ...u, admin: isAdmin(u) }));
  const listings = db.prepare(LISTING_SQL + " WHERE l.status!='removed' ORDER BY l.created_at DESC LIMIT 300").all().map((r) => ({ ...shape(r), sellerEmail: q("SELECT email FROM users WHERE id=?").get(r.user_id).email }));
  const orders = q("SELECT o.*, u.email AS buyer_email FROM orders o JOIN users u ON u.id=o.buyer_id ORDER BY o.created_at DESC LIMIT 300").all().map((o) => ({
    id: o.id, no: o.no, name: o.name, phone: o.phone, email: o.buyer_email, total: o.total, status: o.status, pay: o.pay, delivery: o.delivery, created: o.created_at,
    items: q("SELECT oi.title,oi.qty,oi.price,u.name AS seller,u.phone AS seller_phone FROM order_items oi JOIN users u ON u.id=oi.seller_id WHERE oi.order_id=?").all(o.id),
  }));
  const sellerPayments = q("SELECT id,name,email,phone,seller_payment_method AS method,seller_payment_reference AS reference,seller_payment_submitted_at AS submitted_at FROM users WHERE seller_payment_status='pending' ORDER BY seller_payment_submitted_at ASC").all();
  const ads = q("SELECT * FROM ads ORDER BY created_at DESC LIMIT 300").all();
  return { stats, users, listings, orders, sellerPayments, ads, mail: { enabled: !!MAIL_KEY, to: ADMIN_EMAILS } };
});
route("POST", "/api/admin/ads/:id/status", (req, res, b, p) => {
  needAdmin(req);
  if (!["approved", "rejected"].includes(b.status)) throw bad("Choose approve or reject.");
  const ad = q("SELECT * FROM ads WHERE id=?").get(+p.id);
  if (!ad) throw new HttpError(404, "Advert not found.");
  if (ad.status !== "pending") throw bad("This advert has already been reviewed.");
  const start = b.status === "approved" ? now() : null;
  const end = start ? start + ad.days * 864e5 : null;
  q("UPDATE ads SET status=?,starts_at=?,ends_at=? WHERE id=?").run(b.status, start, end, ad.id);
  return { ok: true };
});

route("POST", "/api/admin/seller-payments/:id/status", (req, res, b, p) => {
  needAdmin(req);
  if (!["approved", "rejected"].includes(b.status)) throw bad("Choose approve or reject.");
  const seller = q("SELECT id,seller_payment_status FROM users WHERE id=?").get(+p.id);
  if (!seller) throw new HttpError(404, "Seller not found.");
  if (seller.seller_payment_status !== "pending") throw bad("This seller has no payment awaiting verification.");
  q("UPDATE users SET seller_payment_status=?,seller_paid_at=? WHERE id=? AND seller_payment_status='pending'")
    .run(b.status, b.status === "approved" ? now() : null, seller.id);
  return { ok: true };
});
route("POST", "/api/admin/listings/:id/remove", (req, res, b, p) => {
  needAdmin(req);
  if (!q("SELECT 1 FROM listings WHERE id=?").get(+p.id)) throw new HttpError(404, "Listing not found.");
  q("UPDATE listings SET status='removed' WHERE id=?").run(+p.id); return { ok: true };
});
route("POST", "/api/admin/users/:id/ban", (req, res, b, p) => {
  const me = needAdmin(req);
  const u = q("SELECT * FROM users WHERE id=?").get(+p.id);
  if (!u) throw new HttpError(404, "User not found.");
  if (u.id === me.id || isAdmin(u)) throw bad("You can not suspend the owner account.");
  const ban = b.banned ? 1 : 0;
  q("UPDATE users SET banned=? WHERE id=?").run(ban, u.id);
  if (ban) { q("DELETE FROM sessions WHERE user_id=?").run(u.id); q("UPDATE listings SET status='removed' WHERE user_id=? AND status='active'").run(u.id); }
  return { ok: true };
});
route("DELETE", "/api/admin/users/:id", (req, res, b, p) => {
  const me = needAdmin(req);
  const userId = int(p.id, 1, Number.MAX_SAFE_INTEGER, "User");
  const u = q("SELECT * FROM users WHERE id=?").get(userId);
  if (!u) throw new HttpError(404, "User not found.");
  if (u.id === me.id || isAdmin(u)) throw bad("You can not delete the Owner account.");
  const linked = q("SELECT (SELECT COUNT(*) FROM listings WHERE user_id=?) AS listings,(SELECT COUNT(*) FROM orders WHERE buyer_id=?) AS buyer_orders,(SELECT COUNT(*) FROM order_items WHERE seller_id=?) AS seller_orders,(SELECT COUNT(*) FROM offers WHERE buyer_id=? OR listing_id IN (SELECT id FROM listings WHERE user_id=?)) AS offers").get(userId,userId,userId,userId,userId);
  if (linked.listings || linked.buyer_orders || linked.seller_orders || linked.offers)
    throw bad("This account has marketplace activity. Suspend it instead; accounts with listings, orders or offers cannot be deleted.");
  db.exec("BEGIN IMMEDIATE");
  try {
    q("DELETE FROM sessions WHERE user_id=?").run(userId);
    q("DELETE FROM users WHERE id=?").run(userId);
    db.exec("COMMIT");
    return { ok: true };
  } catch (e) { db.exec("ROLLBACK"); throw e; }
});
route("POST", "/api/admin/orders/:id/status", (req, res, b, p) => {
  needAdmin(req);
  const allowed = ["awaiting_payment", "pay_on_delivery", "paid", "completed", "cancelled"];
  if (!allowed.includes(b.status)) throw bad("Unknown status.");
  const o = q("SELECT * FROM orders WHERE id=?").get(+p.id);
  if (!o) throw new HttpError(404, "Order not found.");
  db.exec("BEGIN IMMEDIATE");
  try {
    if (b.status === "cancelled" && o.status !== "cancelled") {
      for (const it of q("SELECT * FROM order_items WHERE order_id=?").all(o.id))
        q("UPDATE listings SET stock=stock+?, status=CASE WHEN status='sold' THEN 'active' ELSE status END WHERE id=?").run(it.qty, it.listing_id);
    } else if (o.status === "cancelled" && b.status !== "cancelled") throw bad("A cancelled order can not be reopened. Ask the buyer to order again.");
    q("UPDATE orders SET status=? WHERE id=?").run(b.status, o.id);
    db.exec("COMMIT"); return { ok: true };
  } catch (e) { db.exec("ROLLBACK"); throw e; }
});

function catFields(b) {
  const name = str(b.name, 40, "Category name");
  const hue = int(b.hue, 0, 360, "Colour");
  if (!ICONS.includes(b.icon)) throw bad("Choose an icon.");
  return { name, hue, icon: b.icon };
}
route("POST", "/api/admin/categories", (req, res, b) => {
  needAdmin(req); const f = catFields(b);
  let id = f.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24) || "category", base = id, n = 2;
  while (q("SELECT 1 FROM categories WHERE id=?").get(id)) id = base + n++;
  const pos = q("SELECT COALESCE(MAX(position),-1)+1 AS p FROM categories").get().p;
  q("INSERT INTO categories(id,name,hue,icon,position) VALUES(?,?,?,?,?)").run(id, f.name, f.hue, f.icon, pos);
  return { id };
});
route("POST", "/api/admin/categories/:id", (req, res, b, p) => {
  needAdmin(req); const f = catFields(b);
  if (!q("SELECT 1 FROM categories WHERE id=?").get(p.id)) throw new HttpError(404, "Category not found.");
  q("UPDATE categories SET name=?,hue=?,icon=? WHERE id=?").run(f.name, f.hue, f.icon, p.id); return { ok: true };
});
route("POST", "/api/admin/categories/:id/delete", (req, res, b, p) => {
  needAdmin(req);
  if (!q("SELECT 1 FROM categories WHERE id=?").get(p.id)) throw new HttpError(404, "Category not found.");
  const n = q("SELECT COUNT(*) n FROM listings WHERE category=? AND status='active'").get(p.id).n;
  if (n) throw bad("This category still has " + n + " active " + (n === 1 ? "listing" : "listings") + ". Remove them first.");
  if (q("SELECT COUNT(*) n FROM categories").get().n <= 1) throw bad("You need at least one category.");
  q("DELETE FROM categories WHERE id=?").run(p.id); return { ok: true };
});

/* ---------- static files ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain", ".webmanifest": "application/manifest+json" };
function serveStatic(req, res, pathname) {
  let root = PUBLIC_DIR, rel = pathname;
  if (pathname.startsWith("/uploads/")) { root = UPLOAD_DIR; rel = pathname.slice(8); }
  if (rel === "/" || rel === "") rel = "/index.html";
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (!path.extname(pathname)) return serveStatic(req, res, "/");
      res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found");
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { "Content-Type": MIME[ext] || "application/octet-stream", "X-Content-Type-Options": "nosniff" };
    headers["Cache-Control"] = pathname === "/sw.js" ? "no-cache" : root === UPLOAD_DIR ? "public, max-age=31536000, immutable" : "no-cache";
    if (ext === ".html") headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'";
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/api/")) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname); if (!m) continue;
        const body = await readBody(req);
        return send(res, 200, await r.fn(req, res, body, m.groups || {}, url));
      }
      throw new HttpError(404, "Not found.");
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    serveStatic(req, res, decodeURIComponent(url.pathname));
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e); send(res, 500, { error: "Something went wrong. Please try again." });
  }
});
setInterval(() => q("DELETE FROM sessions WHERE expires<?").run(now()), 36e5).unref();
if (require.main === module) server.listen(PORT, () => console.log(`Trusted Marketplace is running on http://localhost:${PORT}`));
module.exports = server;
