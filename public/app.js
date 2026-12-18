(function () {
"use strict";
var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
var fmt = function (n) { return "UGX " + Math.round(n).toLocaleString("en-US"); };

var CATS = [];
var HUES = [["Blue", 200], ["Indigo", 225], ["Purple", 265], ["Pink", 335], ["Red", 12], ["Orange", 32], ["Yellow", 50], ["Green", 95], ["Teal", 165]];
var IC = {
 phone: '<rect x="20" y="6" width="24" height="52" rx="5"/><path d="M29 12h6"/><circle cx="32" cy="51" r="2"/>',
 laptop: '<rect x="12" y="14" width="40" height="28" rx="3"/><path d="M5 50h54l-4-8H9z"/>',
 headphones: '<path d="M12 40v-8a20 20 0 0 1 40 0v8"/><rect x="8" y="36" width="10" height="16" rx="4"/><rect x="46" y="36" width="10" height="16" rx="4"/>',
 shirt: '<path d="M22 8L6 16l7 12 7-4v32h24V24l7 4 7-12-16-8c-2 5-6 8-10 8s-8-3-10-8z"/>',
 sofa: '<path d="M12 28v-6a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v6"/><path d="M6 32a5 5 0 0 1 10 0v6h32v-6a5 5 0 0 1 10 0v16H6z"/><path d="M14 52v4M50 52v4"/>',
 plant: '<path d="M32 58V22"/><path d="M32 42c-9 0-15-6-15-15 9 0 15 6 15 15z"/><path d="M32 32c9 0 15-6 15-15-9 0-15 6-15 15z"/><path d="M32 22V8"/>',
 car: '<path d="M6 42V32l9-12h34l9 12v10z"/><circle cx="19" cy="44" r="5"/><circle cx="45" cy="44" r="5"/><path d="M15 32h34"/>',
 book: '<path d="M8 10h20a6 6 0 0 1 6 6v40a6 6 0 0 0-6-6H8z"/><path d="M56 10H36a6 6 0 0 0-6 6v40a6 6 0 0 1 6-6h20z"/>'
};
IC.tag = '<path d="M6 32V8h24l28 28-24 22z"/><circle cx="20" cy="20" r="3"/>';
IC.basket = '<path d="M8 26h48l-5 28H13z"/><path d="M20 26l8-14M44 26l-8-14"/><path d="M22 34v12M32 34v12M42 34v12"/>';
IC.wrench = '<path d="M44 8a12 12 0 0 0-11 16L8 49l7 7 25-25a12 12 0 0 0 16-11l-8 8-8-2-2-8z"/>';
var CONDS = ["New", "Like new", "Good", "Fresh"];
var DELIVERY = { pickup: { n: "Pickup from seller", f: 0 }, boda: { n: "Boda delivery in Kampala", f: 8000 }, courier: { n: "Courier upcountry", f: 25000 } };
var PAY = [["momo", "MTN Mobile Money"], ["airtel", "Airtel Money"], ["cod", "Cash on delivery"]];
var STATUS = { awaiting_payment: ["Awaiting payment", "warn"], pay_on_delivery: ["Pay on delivery", "off"], paid: ["Paid", "ok"], completed: ["Completed", "ok"], cancelled: ["Cancelled", "off"] };

var state = { user: null, cart: {}, f: { q: "", cat: "all", cond: "all", max: "0", sort: "new" }, order: null, draftImg: null, next: null, listings: [] };
try { var sv = JSON.parse(localStorage.getItem("tm-cart") || "{}"); if (sv && typeof sv === "object") state.cart = sv; } catch (e) {}

/* ---------- api ---------- */
function api(method, url, body) {
 return fetch(url, { method: method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
  .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || "Something went wrong."); e.status = r.status; throw e; } return d; }); });
}
function catOf(id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; return { id: id, name: "Other", h: 200, ic: "tag" }; }
function loadCats() { return api("GET", "/api/categories").then(function (d) { CATS = d.categories; renderFootCats(); }).catch(function () {}); }
function renderFootCats() { $("#foot-cats").innerHTML = CATS.slice(0, 5).map(function (c) { return '<li><a href="#browse" data-act="cat" data-id="' + esc(c.id) + '">' + esc(c.name) + '</a></li>'; }).join(""); }
function svg(k) { return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || IC.plant) + '</svg>'; }
function artOf(p) { return p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(p.title) + '" loading="lazy">' : svg(catOf(p.category).ic); }
function tag(p) { return '<span class="tag' + (p.condition === "New" ? " new" : "") + '">' + esc(p.condition) + '</span>'; }
function card(p) { return '<a class="card" href="#product-' + p.id + '"><div class="art" style="--h:' + catOf(p.category).h + '">' + artOf(p) + tag(p) + '</div><div class="cbody"><h3>' + esc(p.title) + '</h3><p class="price">' + fmt(p.price) + '</p><p class="meta">' + esc(p.location) + '</p></div></a>'; }
function initials(n) { return String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join("") || "S"; }
function ago(d) { return d === 0 ? "today" : d === 1 ? "yesterday" : d + " days ago"; }
function saveCart() { try { localStorage.setItem("tm-cart", JSON.stringify(state.cart)); } catch (e) {} }
function cartCount() { var n = 0; for (var k in state.cart) n += state.cart[k]; return n; }
function updateBadge() { var n = cartCount(), el = $("#cartn"), tn = $("#tabcartn"); el.textContent = n; el.setAttribute("data-zero", n ? "0" : "1"); if (tn) { tn.textContent = n; tn.hidden = !n; } }
function renderAuth() {
 var tl = document.querySelector('.tabbar [data-tab="account"] .tl'); if (tl) tl.textContent = state.user ? "Account" : "Sign in";
 var s = $("#authslot");
 s.innerHTML = (state.user && state.user.admin ? '<a class="signin" href="#admin">Owner</a>' : "") + (state.user ? '<a class="who" href="#account" aria-label="Your account"><span class="nm">' + esc(state.user.name.split(" ")[0]) + '</span><span class="avatar">' + esc(initials(state.user.name)) + '</span></a>' : '<a class="signin" href="#login">Sign in</a>');
}
var toastT;
function toast(m) { var t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("on"); }, 2800); }
function go(h) { if (location.hash === "#" + h) route(); else location.hash = h; }
function requireUser(back) { if (state.user) return true; state.next = back; toast("Please sign in to continue"); go("login"); return false; }
function fail(e) { if (e && e.status === 401) { state.user = null; renderAuth(); state.next = location.hash.slice(1); go("login"); } toast(e && e.message ? e.message : "Something went wrong."); }
var CHECK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5l4 4 8-9"/></svg>';
var INFO = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5z"/><path d="M7 10l2 2 4-4"/></svg>';
function setApp(h) { $("#app").innerHTML = h; }
function loading() { setApp('<div class="loading">Loading</div>'); }
function busy(btn, on, label) { if (!btn) return; btn.disabled = on; if (label) btn.textContent = on ? label : btn.getAttribute("data-label"); }

/* ---------- views ---------- */
function viewHome() {
 loading();
 Promise.all([api("GET", "/api/stats"), api("GET", "/api/listings?limit=8"), api("GET", "/api/ads")]).then(function (r) {
  var counts = r[0].counts, total = r[0].total, fresh = r[1].listings, ads = r[2].ads;
  var segs = CATS.map(function (c) { var n = counts[c.id] || 0; return '<button class="seg" data-act="cat" data-id="' + c.id + '" style="--h:' + c.h + ';--n:' + Math.max(n, 1) + '" aria-label="Browse ' + esc(c.name) + '"><span>' + esc(c.name) + '</span><b>' + n + '</b></button>'; }).join("");
  var chips = ["phone", "sofa", "maize", "bike", "laptop"].map(function (w) { return '<button class="chip" type="button" data-act="q" data-q="' + w + '">' + w + '</button>'; }).join("");
  var freshHtml = fresh.length ? '<div class="grid">' + fresh.map(card).join("") + '</div>' : '<div class="empty empty-home"><h3>Nothing is listed yet</h3><p class="muted">Be the first. Create an account and list something in about two minutes.</p><a class="btn primary" href="#sell">List an item</a></div>';
  setApp('<div class="wrap"><section class="hero"><div>' +
   '<p class="eyebrow live"><i></i>' + total + (total === 1 ? " item" : " items") + ' listed right now</p>' +
   '<h1>Buy and sell almost anything, near you.</h1>' +
   '<p class="lede">Trusted Marketplace connects buyers and sellers across Uganda. Find what you need, place an order, and arrange payment and pickup or delivery directly with the seller.</p>' +
   '<form class="search" data-form="search" role="search"><label for="hq" style="position:absolute;left:-9999px">Search Trusted Marketplace</label><input id="hq" type="search" placeholder="Search phones, furniture, maize, bikes" autocomplete="off"><button class="btn primary" type="submit">Search</button></form>' +
   '<div class="chips"><span class="eyebrow">Popular</span>' + chips + '</div></div>' +
   '<div class="silo-wrap"><div class="silo" aria-label="Listings by category"><div class="silo-top"></div>' + segs + '</div><p class="eyebrow">Listings by category. Tap a band to browse.</p></div></section>' +
   '<section class="section"><div class="sec-head"><div><p class="eyebrow">Sponsored</p><h2>Featured adverts</h2></div><a href="#advertise">Advertise here</a></div>' + (ads.length ? '<div class="grid">' + ads.map(function(ad){ return '<a class="card" href="https://wa.me/' + esc(ad.contact.replace(/^0/, "256").replace(/^\+/, "")) + '" target="_blank" rel="noopener"><div class="art"><img src="' + esc(ad.image) + '" alt="' + esc(ad.title) + '" loading="lazy"></div><div class="cbody"><span class="pill warn">Sponsored</span><h3>' + esc(ad.title) + '</h3><p class="meta">' + esc(ad.description) + '</p><p class="meta">Contact: ' + esc(ad.contact) + '</p></div></a>'; }).join("") + '</div>' : '<p class="muted">Promote your business to shoppers across Uganda.</p>') + '</section>' + '<section class="section"><div class="sec-head"><div><p class="eyebrow">Newest first</p><h2>Fresh listings</h2></div><a href="#browse">See everything</a></div>' + freshHtml + '</section>' +
   '<section class="section"><div class="sec-head"><div><p class="eyebrow">From listing to doorstep</p><h2>How a sale works</h2></div><a href="#how-it-works">Full guide</a></div><div class="steps">' +
   '<div class="step"><span class="eyebrow">Step 1</span><h3>Seller lists it</h3><p>Add a photo, a price and where the item is. It goes live straight away.</p></div>' +
   '<div class="step"><span class="eyebrow">Step 2</span><h3>Buyer places an order</h3><p>Pick delivery and how you plan to pay. The seller sees your order and your phone number.</p></div>' +
   '<div class="step"><span class="eyebrow">Step 3</span><h3>Pay and collect</h3><p>The seller calls you to arrange payment and handover. Check the item before you pay.</p></div></div></section>' +
   '<section class="section"><div class="band"><div><p class="eyebrow">Got something to sell?</p><h2 style="margin:8px 0 14px">Turn what you are storing into cash.</h2><p class="muted" style="margin-bottom:20px;max-width:46ch">Create a free account and list in about two minutes. You choose the price and buyers contact you directly.</p><a class="btn primary" href="#sell">Start selling</a></div>' +
   '<ul><li>' + CHECK + 'Free to list, any item, any quantity</li><li>' + CHECK + 'See every order and offer in your account</li><li>' + CHECK + 'Buyers reach you on your mobile number</li><li>' + CHECK + 'Shoppers in Kampala, Entebbe, Jinja and beyond</li></ul></div></section></div>');
 }).catch(fail);
}


function viewAdvertise() {
 var plans = [{d:7,p:10000},{d:14,p:18000},{d:30,p:30000}];
 setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Promote your business</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Advertise on Trusted Market</h1><p class="muted">Upload your advert image, add your details and submit your payment reference. Your advert goes live only after the Owner verifies payment and approves it.</p></div><div class="sellgrid"><form class="form" data-form="advert"><div class="field"><label for="ad-title">Advert title</label><input id="ad-title" maxlength="70" required placeholder="Your shop or product name"></div><div class="field"><label for="ad-desc">Description</label><textarea id="ad-desc" maxlength="500" required placeholder="Tell shoppers what you offer"></textarea></div><div class="field"><label for="ad-contact">Phone or WhatsApp number</label><input id="ad-contact" type="tel" required placeholder="07XXXXXXXX"></div><div class="field"><label for="ad-img">Advert image</label><label class="drop" for="ad-img"><span id="ad-dropmsg">Tap to upload your advert image</span><input id="ad-img" type="file" accept="image/png,image/jpeg,image/webp" hidden></label></div><div class="field"><label for="ad-days">Advertising period</label><select id="ad-days">' + plans.map(function(p){return '<option value="'+p.d+'">'+p.d+' days - '+fmt(p.p)+'</option>';}).join('') + '</select></div><div class="panel"><b>Pay to either number</b><p>MTN: 0767221161 - Nakayemba Hadijah</p><p>Airtel: 0704487389 - Muhumuza Traver</p><label for="ad-method">Payment network</label><select id="ad-method"><option value="mtn">MTN Mobile Money</option><option value="airtel">Airtel Money</option></select><label for="ad-reference">Transaction reference</label><input id="ad-reference" maxlength="80" required placeholder="Enter transaction ID"></div><p class="formerr" id="ad-err" role="alert"></p><button class="btn primary" type="submit">Submit advert for approval</button></form><aside class="sticky"><div class="note"><b>Advertising prices</b><p>7 days: UGX 10,000</p><p>14 days: UGX 18,000</p><p>30 days: UGX 30,000</p></div></aside></div></div>');
}

function viewBrowse() {
 var f = state.f;
 var chips = '<button class="chip" data-act="cat" data-id="all" aria-pressed="' + (f.cat === "all") + '">All</button>' + CATS.map(function (c) { return '<button class="chip" data-act="cat" data-id="' + c.id + '" aria-pressed="' + (f.cat === c.id) + '">' + esc(c.name) + '</button>'; }).join("");
 var conds = '<option value="all">Any condition</option>' + CONDS.map(function (c) { return '<option' + (f.cond === c ? " selected" : "") + '>' + c + '</option>'; }).join("");
 var maxes = [["0", "Any price"], ["100000", "Under UGX 100,000"], ["500000", "Under UGX 500,000"], ["2000000", "Under UGX 2,000,000"]].map(function (m) { return '<option value="' + m[0] + '"' + (f.max === m[0] ? " selected" : "") + '>' + m[1] + '</option>'; }).join("");
 var sorts = [["new", "Newest"], ["low", "Price, low to high"], ["high", "Price, high to low"]].map(function (m) { return '<option value="' + m[0] + '"' + (f.sort === m[0] ? " selected" : "") + '>' + m[1] + '</option>'; }).join("");
 setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Marketplace</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Browse</h1><p class="muted" id="count">&nbsp;</p></div>' +
  '<div class="filters" id="filters"><div class="field grow"><label for="q">Search</label><input id="q" type="search" value="' + esc(f.q) + '" placeholder="Phone, sofa, maize, bike" autocomplete="off"></div>' +
  '<div class="field"><label for="cond">Condition</label><select id="cond">' + conds + '</select></div><div class="field"><label for="max">Price</label><select id="max">' + maxes + '</select></div><div class="field"><label for="sort">Sort by</label><select id="sort">' + sorts + '</select></div></div>' +
  '<div class="chiprow" id="chiprow">' + chips + '</div><div class="grid" id="results"></div><div style="height:24px"></div></div>');
 loadResults();
}
var rt = 0;
function loadResults() {
 var f = state.f, p = [];
 if (f.q.trim()) p.push("q=" + encodeURIComponent(f.q.trim()));
 if (f.cat !== "all") p.push("category=" + f.cat);
 if (f.cond !== "all") p.push("condition=" + encodeURIComponent(f.cond));
 if (+f.max) p.push("max=" + f.max);
 p.push("sort=" + f.sort);
 var token = ++rt;
 api("GET", "/api/listings?" + p.join("&")).then(function (d) {
  if (token !== rt || !$("#results")) return;
  var list = d.listings;
  $("#count").textContent = list.length + (list.length === 1 ? " item" : " items") + (f.cat !== "all" ? " in " + catOf(f.cat).name : "");
  $("#results").innerHTML = list.length ? list.map(card).join("") : '<div class="empty"><h3>Nothing matches yet</h3><p class="muted">Try a different word, clear the filters, or list this item yourself.</p><button class="btn ghost" data-act="clear">Clear filters</button></div>';
  var chips = document.querySelectorAll("#chiprow .chip");
  for (var i = 0; i < chips.length; i++) chips[i].setAttribute("aria-pressed", String(chips[i].getAttribute("data-id") === f.cat));
 }).catch(fail);
}

function viewProduct(id) {
 loading();
 api("GET", "/api/listings/" + id).then(function (d) {
  var p = d.listing, c = catOf(p.category), s = p.seller;
  document.title = "Trusted Marketplace - " + p.title;
  return api("GET", "/api/listings?category=" + p.category + "&limit=5").then(function (r) {
   var rel = r.listings.filter(function (x) { return x.id !== p.id; }).slice(0, 4);
   var own = state.user && state.user.id === s.id;
   var buy = own ? '<p class="note"><b>This is your listing.</b> Manage it from your account.</p>' : p.stock > 0 ? '<div class="actions"><button class="btn primary" data-act="add" data-id="' + p.id + '">Add to cart</button><button class="btn" data-act="buy" data-id="' + p.id + '">Buy now</button><button class="btn ghost" data-act="offer">Make an offer</button></div>' : '<p class="note"><b>Sold out.</b> This item is no longer available.</p>';
   setApp('<div class="wrap"><p class="crumbs"><a href="#browse">Browse</a> / <a href="#browse" data-act="cat" data-id="' + c.id + '">' + esc(c.name) + '</a> / ' + esc(p.title) + '</p>' +
    '<div class="pdp"><div class="art" style="--h:' + c.h + '">' + artOf(p) + tag(p) + '</div><div class="pinfo">' +
    '<div><p class="eyebrow" style="margin-bottom:8px">' + esc(c.name) + '</p><h1 style="font-size:clamp(1.7rem,4vw,2.4rem)">' + esc(p.title) + '</h1></div>' +
    '<p class="big">' + fmt(p.price) + '</p>' +
    '<div class="facts"><span class="fact">' + esc(p.condition) + '</span><span class="fact">' + esc(p.location) + '</span><span class="fact">Listed ' + ago(p.ageDays) + '</span><span class="fact">' + p.stock + ' available</span></div>' +
    (p.description ? '<p>' + esc(p.description).replace(/\n/g, "<br>") + '</p>' : '') + buy +
    '<form class="panel" id="offerbox" data-form="offer" data-id="' + p.id + '" hidden><div class="field"><label for="offeramt">Your offer in UGX</label><input id="offeramt" type="number" inputmode="numeric" min="1" step="500" placeholder="' + Math.round(p.price * 0.9 / 500) * 500 + '"></div><p class="formerr" id="offererr"></p><button class="btn primary" type="submit">Send offer</button><p class="muted" id="offermsg" style="font-size:.9rem"></p></form>' +
    '<div class="hold">' + INFO + '<p>Payment is arranged directly with the seller. Meet in a public place and check the item before you pay.</p></div>' +
    '<div class="panel"><div class="seller"><div class="avatar">' + esc(initials(s.name)) + '</div><div><h3>' + esc(s.name) + '</h3><p class="meta">On Trusted Marketplace since ' + s.since + '. ' + s.sales + (s.sales === 1 ? " item" : " items") + ' sold</p></div></div></div>' +
    '<div><h3 style="margin-bottom:6px">Details</h3><table class="specs"><tbody><tr><th scope="row">Condition</th><td>' + esc(p.condition) + '</td></tr><tr><th scope="row">Location</th><td>' + esc(p.location) + '</td></tr><tr><th scope="row">Category</th><td>' + esc(c.name) + '</td></tr><tr><th scope="row">Available</th><td>' + p.stock + '</td></tr></tbody></table></div>' +
    '<div><h3 style="margin-bottom:6px">Getting it</h3><p class="muted" style="font-size:.95rem">Pickup in ' + esc(p.location) + ' is free. Boda delivery in Kampala is ' + fmt(DELIVERY.boda.f) + '. Courier to other towns is ' + fmt(DELIVERY.courier.f) + '.</p></div></div></div>' +
    (rel.length ? '<section class="section" style="padding-top:8px"><div class="sec-head"><h2>More in ' + esc(c.name) + '</h2></div><div class="grid">' + rel.map(card).join("") + '</div></section>' : '') + '</div>');
  });
 }).catch(function (e) { if (e.status === 404) setApp('<div class="wrap"><div class="empty" style="margin-top:40px"><h3>This item is no longer listed</h3><a class="btn primary" href="#browse">Back to Browse</a></div></div>'); else fail(e); });
}

function viewAuth(mode) {
 var reg = mode === "register";
 setApp('<div class="wrap"><div class="auth"><div class="panel"><div><h1>' + (reg ? "Create your account" : "Welcome back") + '</h1><p class="muted">' + (reg ? "One account to buy and to sell." : "Sign in to sell, order and see your activity.") + '</p></div>' +
  '<form data-form="' + mode + '" class="form" novalidate>' +
  (reg ? '<div class="field"><label for="a-name">Full name</label><input id="a-name" type="text" autocomplete="name"></div>' : '') +
  '<div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email"></div>' +
  (reg ? '<div class="field"><label for="a-phone">Mobile number</label><input id="a-phone" type="tel" inputmode="tel" placeholder="0772 000 000" autocomplete="tel"><p class="meta">Buyers and sellers use this to reach you about orders.</p></div>' : '') +
  '<div class="field"><label for="a-pass">Password</label><input id="a-pass" type="password" autocomplete="' + (reg ? "new-password" : "current-password") + '">' + (reg ? '<p class="meta">At least 8 characters.</p>' : '') + '</div>' +
  '<p class="formerr" id="autherr" role="alert"></p><button class="btn primary block" type="submit" data-label="' + (reg ? "Create account" : "Sign in") + '">' + (reg ? "Create account" : "Sign in") + '</button></form>' +
  '<p class="muted" style="font-size:.95rem">' + (reg ? 'Already have an account? <a href="#login"><b>Sign in</b></a>' : 'New to Trusted Marketplace? <a href="#register"><b>Create an account</b></a>') + '</p></div></div></div>');
}

function viewSell() {
 if (!state.user) { setApp('<div class="wrap"><div class="auth"><div class="panel"><h1>Sign in to sell</h1><p class="muted">Create an account, then complete the one-time UGX 5,000 seller registration.</p><a class="btn primary block" href="#register" data-act="needsell">Create an account</a><a class="btn ghost block" href="#login" data-act="needsell">Sign in</a></div></div></div>'); return; }
 api("GET", "/api/seller/payment").then(function (p) {
  if (p.status !== "approved" && !state.user.admin) {
   var statusText = p.status === "pending" ? "Your payment reference has been submitted. The Owner will verify it before you can publish listings." : p.status === "rejected" ? "Your previous payment submission was not approved. Check the details and submit again." : "All sellers, including existing sellers, must pay the one-time UGX 5,000 seller registration fee before publishing new listings. Pay, then submit your transaction reference.";
   var methods = p.methods.map(function (m) { return '<div class="panel"><b>' + (m.id === "mtn" ? "MTN Mobile Money" : "Airtel Money") + '</b><p class="price">' + esc(m.number) + '</p><p class="muted">Registered name: ' + esc(m.name) + '</p></div>'; }).join("");
   var form = p.status === "pending" ? '<p class="note">Status: Pending verification. Please do not submit another payment.</p>' : '<form class="form" data-form="seller-payment"><div class="field"><label for="seller-method">Payment network</label><select id="seller-method"><option value="mtn">MTN Mobile Money</option><option value="airtel">Airtel Money</option></select></div><div class="field"><label for="seller-reference">Mobile Money transaction reference</label><input id="seller-reference" maxlength="80" required placeholder="Enter transaction ID"></div><p class="formerr" id="sellerpayerr" role="alert"></p><button class="btn primary" type="submit">Submit payment reference</button></form>';
   setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Seller registration</p><h1>Pay UGX 5,000 once</h1><p class="muted">' + statusText + '</p></div><div class="acct"><section><h2>Send payment to either number</h2><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">' + methods + '</div><p class="note">After sending UGX 5,000, enter the transaction reference below. Approval is manual; submitting a reference does not itself confirm payment.</p>' + form + '</section></div></div>');
   return;
  }
  var catOpts = CATS.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + '</option>'; }).join("");
  var condOpts = CONDS.map(function (x) { return '<option>' + x + '</option>'; }).join("");
  setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Sell on Trusted Marketplace</p><h1 style="font-size:clamp(2rem,5vw,3rem)">List an item</h1><p class="muted" style="max-width:56ch">Your seller registration is approved. Fill in the details to publish your listing.</p></div>' +
   '<div class="sellgrid"><form class="form" id="sellform" data-form="sell" novalidate>' +
   '<div class="field"><span class="legend">Photo</span><label class="drop" for="f-img"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="22" height="18" rx="3"/><circle cx="10" cy="12" r="2"/><path d="M4 21l6-6 5 4 4-4 5 5"/></svg><span id="dropmsg">Tap to add a photo</span><input id="f-img" type="file" accept="image/png,image/jpeg,image/webp" hidden></label></div>' +
   '<div class="field"><label for="f-title">What are you selling?</label><input id="f-title" type="text" maxlength="70" placeholder="Samsung Galaxy A54, 128 GB" autocomplete="off"><p class="err" data-err="title"></p></div>' +
   '<div class="row"><div class="field"><label for="f-cat">Category</label><select id="f-cat">' + catOpts + '</select></div><div class="field"><label for="f-cond">Condition</label><select id="f-cond">' + condOpts + '</select></div></div>' +
   '<div class="row"><div class="field"><label for="f-price">Price in UGX</label><input id="f-price" type="number" inputmode="numeric" min="1" step="500" placeholder="150000"><p class="err" data-err="price"></p></div><div class="field"><label for="f-stock">How many do you have?</label><input id="f-stock" type="number" inputmode="numeric" min="1" step="1" value="1"></div></div>' +
   '<div class="field"><label for="f-loc">Where is it?</label><input id="f-loc" type="text" placeholder="Ntinda, Kampala" autocomplete="off"><p class="err" data-err="loc"></p></div>' +
   '<div class="field"><label for="f-desc">Description</label><textarea id="f-desc" maxlength="800" placeholder="Age, condition, what is included, why you are selling"></textarea></div>' +
   '<p class="formerr" id="sellerr" role="alert"></p><button class="btn primary" type="submit" data-label="Publish listing">Publish listing</button></form>' +
   '<aside class="sticky"><p class="eyebrow" style="margin-bottom:10px">Live preview</p><div id="preview" style="max-width:320px"></div></aside></div></div>');
  updatePreview();
 }).catch(fail);
}

function previewProduct() { var cid = $("#f-cat").value; return { id: 0, title: $("#f-title").value.trim() || "Your item title", category: cid, price: +$("#f-price").value || 0, condition: $("#f-cond").value, location: $("#f-loc").value.trim() || "Location", image: state.draftImg }; }
function updatePreview() { var el = $("#preview"); if (el) el.innerHTML = card(previewProduct()).replace('href="#product-0"', 'href="#sell" tabindex="-1"'); }
function shrinkImage(file) {
 return new Promise(function (resolve, reject) {
  if (!file || !file.size) { reject(new Error("Choose a photo file first.")); return; }
  var reader = new FileReader();
  reader.onerror = function () { reject(new Error("The selected photo could not be opened. Try choosing it again from Gallery.")); };
  reader.onload = function () {
   var img = new Image();
   img.onload = function () {
    try {
     var m = 1280, r = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement("canvas");
     c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
     var ctx = c.getContext("2d");
     if (!ctx) throw new Error("Your browser could not prepare the photo.");
     ctx.drawImage(img, 0, 0, c.width, c.height);
     var result = c.toDataURL("image/jpeg", 0.82);
     if (!result || result === "data:,") throw new Error("The photo could not be converted. Try a smaller JPG or PNG.");
     resolve(result);
    } catch (err) { reject(err); }
   };
   img.onerror = function () {
    var kind = file.type || "unknown format";
    reject(new Error("This photo format (" + kind + ") could not be opened by your browser. Try a JPG or PNG photo."));
   };
   img.src = reader.result;
  };
  reader.readAsDataURL(file);
 });
}

/* cart */
function cartItems() {
 var ids = Object.keys(state.cart); if (!ids.length) return Promise.resolve([]);
 return api("POST", "/api/listings/batch", { ids: ids }).then(function (d) {
  var map = {}; d.listings.forEach(function (l) { map[l.id] = l; });
  var out = [], changed = false;
  ids.forEach(function (id) {
   var l = map[id];
   if (!l || l.status !== "active" || l.stock < 1) { delete state.cart[id]; changed = true; return; }
   if (state.cart[id] > l.stock) { state.cart[id] = l.stock; changed = true; }
   out.push({ p: l, q: state.cart[id] });
  });
  if (changed) { saveCart(); updateBadge(); }
  return out;
 });
}
function totals(lines) {
 var sub = lines.reduce(function (a, l) { return a + l.p.price * l.q; }, 0), sel = document.querySelector('input[name="delivery"]:checked'), d = sel ? sel.value : "pickup";
 var fee = lines.length ? DELIVERY[d].f : 0; return { sub: sub, fee: fee, total: sub + fee, d: d };
}
var lastLines = [];
function viewCart() {
 if (state.order) { orderDone(); return; }
 loading();
 cartItems().then(function (lines) {
  lastLines = lines;
  if (!lines.length) { setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Your cart</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Cart</h1></div><div class="empty"><h3>Your cart is empty</h3><p class="muted">Add something from Browse and it will show up here.</p><a class="btn primary" href="#browse">Browse items</a></div></div>'); return; }
  var rows = lines.map(function (l) { var p = l.p, c = catOf(p.category); return '<div class="line"><a class="art" href="#product-' + p.id + '" style="--h:' + c.h + '">' + artOf(p) + '</a><div class="info"><a href="#product-' + p.id + '"><h3>' + esc(p.title) + '</h3></a><p class="meta">' + esc(p.condition) + ' . ' + esc(p.location) + ' . Seller ' + esc(p.seller.name) + '</p><div class="ctl"><div class="qty"><button data-act="dec" data-id="' + p.id + '" aria-label="Fewer">-</button><span>' + l.q + '</span><button data-act="inc" data-id="' + p.id + '" aria-label="More">+</button></div><span class="price">' + fmt(p.price * l.q) + '</span></div><div><button class="linkbtn" data-act="remove" data-id="' + p.id + '">Remove</button></div></div></div>'; }).join("");
  var del = Object.keys(DELIVERY).map(function (k, i) { return '<label class="opt"><input type="radio" name="delivery" value="' + k + '"' + (i === 0 ? " checked" : "") + '>' + esc(DELIVERY[k].n) + '<span class="r">' + (DELIVERY[k].f ? fmt(DELIVERY[k].f) : "Free") + '</span></label>'; }).join("");
  var pay = PAY.map(function (m, i) { return '<label class="opt"><input type="radio" name="pay" value="' + m[0] + '"' + (i === 0 ? " checked" : "") + '>' + m[1] + '</label>'; }).join("");
  var u = state.user || { name: "", phone: "" };
  setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Your cart</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Cart</h1></div><div class="cartgrid"><div class="lines">' + rows + '</div>' +
   '<form class="panel sticky" data-form="checkout" novalidate><h3>Checkout</h3>' +
   (state.user ? '' : '<p class="note"><b>You need an account to order.</b> <a href="#login" data-act="needcart"><u>Sign in</u></a> or <a href="#register" data-act="needcart"><u>create one</u></a>. Your cart is saved.</p>') +
   '<div class="field"><label for="c-name">Full name</label><input id="c-name" type="text" autocomplete="name" value="' + esc(u.name) + '"><p class="err" data-err="name"></p></div>' +
   '<div class="field"><label for="c-phone">Mobile number</label><input id="c-phone" type="tel" inputmode="tel" placeholder="0772 000 000" autocomplete="tel" value="' + esc(u.phone) + '"><p class="err" data-err="phone"></p></div>' +
   '<div class="field"><span class="legend">Delivery</span>' + del + '</div><div class="field"><span class="legend">How you plan to pay the seller</span>' + pay + '</div><div id="sums"></div>' +
   '<p class="formerr" id="ckerr" role="alert"></p><button class="btn primary block" type="submit" data-label="Place order">Place order</button>' +
   '<div class="hold">' + INFO + '<p>Trusted Marketplace does not take payment yet. The seller will call you to arrange payment and handover.</p></div></form></div></div>');
  updateSums();
 }).catch(fail);
}
function updateSums() { var el = $("#sums"); if (!el) return; var t = totals(lastLines); el.innerHTML = '<div class="panel" style="gap:8px"><div class="sum"><span>Items</span><span class="mono">' + fmt(t.sub) + '</span></div><div class="sum"><span>Delivery</span><span class="mono">' + (t.fee ? fmt(t.fee) : "Free") + '</span></div><div class="sum total"><span>Total</span><span class="mono">' + fmt(t.total) + '</span></div></div>'; }
function orderDone() {
 var o = state.order, st = STATUS[o.status] || ["Placed", "off"];
 setApp('<div class="wrap"><div class="done"><p class="eyebrow">Order placed</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Thank you, ' + esc(o.name) + '.</h1><p class="muted">Order <b class="mono" style="color:var(--ink)">' + esc(o.no) + '</b> is recorded and the seller can see it. They will call you on ' + esc(o.phone) + ' to arrange payment and ' + (o.delivery === "pickup" ? "pickup" : "delivery") + '. Check the item before you pay.</p>' +
  '<div class="panel">' + o.lines.map(function (l) { return '<div class="sum"><span>' + esc(l.title) + ' x ' + l.qty + '</span><span class="mono">' + fmt(l.price * l.qty) + '</span></div>'; }).join("") + '<div class="sum"><span>' + esc(DELIVERY[o.delivery].n) + '</span><span class="mono">' + fmt(o.fee) + '</span></div><div class="sum total"><span>Total</span><span class="mono">' + fmt(o.total) + '</span></div><span class="pill ' + st[1] + '" style="align-self:flex-start">' + st[0] + '</span></div>' +
  '<div class="actions"><a class="btn primary" href="#account">See your orders</a><a class="btn ghost" href="#browse">Keep browsing</a></div></div></div>');
}

function viewAccount() {
 if (!state.user) { state.next = "account"; go("login"); return; }
 loading();
 api("GET", "/api/account").then(function (d) {
  var u = d.user;
  var listings = d.listings.length ? d.listings.map(function (p) { return '<div class="rowitem"><div class="l"><a class="art" href="#product-' + p.id + '" style="--h:' + catOf(p.category).h + '">' + artOf(p) + '</a><div class="t"><a href="#product-' + p.id + '"><h3>' + esc(p.title) + '</h3></a><span class="price">' + fmt(p.price) + '</span><span class="meta">' + p.stock + ' left . Listed ' + ago(p.ageDays) + '</span></div></div><div class="r"><span class="pill ' + (p.status === "active" ? "ok" : "off") + '">' + esc(p.status) + '</span>' + (p.status === "active" ? '<button class="linkbtn" data-act="delist" data-id="' + p.id + '">Remove listing</button>' : '') + '</div></div>'; }).join("") : '<div class="empty"><p class="muted">You have not listed anything yet.</p><a class="btn primary" href="#sell">List an item</a></div>';
  var orders = d.orders.length ? d.orders.map(function (o) { var st = STATUS[o.status] || ["Placed", "off"]; return '<div class="rowitem"><div class="t"><h3>Order <span class="mono">' + esc(o.no) + '</span></h3>' + o.items.map(function (i) { return '<span class="meta">' + esc(i.title) + ' x ' + i.qty + ' . Seller ' + esc(i.seller) + ', <span class="mono">' + esc(i.seller_phone) + '</span></span>'; }).join("") + '</div><div class="r"><span class="price">' + fmt(o.total) + '</span><span class="pill ' + st[1] + '">' + st[0] + '</span></div></div>'; }).join("") : '<p class="muted">No purchases yet.</p>';
  var sales = d.sales.length ? d.sales.map(function (s) { return '<div class="rowitem"><div class="t"><h3>' + esc(s.title) + ' x ' + s.qty + '</h3><span class="meta">Buyer ' + esc(s.buyer) + ', <span class="mono">' + esc(s.buyer_phone) + '</span>. ' + esc(DELIVERY[s.delivery] ? DELIVERY[s.delivery].n : s.delivery) + '. Order <span class="mono">' + esc(s.no) + '</span></span></div><div class="r"><span class="price">' + fmt(s.price * s.qty) + '</span></div></div>'; }).join("") : '<p class="muted">No orders on your items yet. Call buyers as soon as one arrives.</p>';
  var offers = d.offers.length ? d.offers.map(function (o) { return '<div class="rowitem"><div class="t"><h3>' + esc(o.title) + '</h3><span class="meta">From ' + esc(o.buyer) + ', <span class="mono">' + esc(o.buyer_phone) + '</span></span></div><div class="r"><span class="price">' + fmt(o.amount) + '</span><span class="meta">Asking ' + fmt(o.price) + '</span></div></div>'; }).join("") : '<p class="muted">No offers yet.</p>';
  setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Your account</p><h1 style="font-size:clamp(2rem,5vw,3rem)">' + esc(u.name) + '</h1><p class="muted">' + esc(u.email) + ' . <span class="mono">' + esc(u.phone) + '</span> . Member since ' + u.since + '</p><div class="actions" style="max-width:360px;margin-top:8px"><a class="btn primary" href="#sell">List an item</a><button class="btn ghost" data-act="logout">Sign out</button></div></div>' +
   '<div class="acct"><section><h2>Orders on your items</h2>' + sales + '</section><section><h2>Offers you received</h2>' + offers + '</section><section><h2>Your listings</h2>' + listings + '</section><section><h2>Your purchases</h2>' + orders + '</section></div></div>');
 }).catch(fail);
}


function dt(t) { return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); }
var adminTab = "orders";
function viewAdmin() {
 if (!state.user) { state.next = "admin"; go("login"); return; }
 if (!state.user.admin) { setApp('<div class="wrap"><div class="empty" style="margin-top:40px"><h3>Owner access only</h3><a class="btn primary" href="#home">Back home</a></div></div>'); return; }
 loading();
 api("GET", "/api/admin/overview").then(function (d) {
  var s = d.stats;
  var tiles = [["Users", s.users], ["Active listings", s.listings], ["Orders", s.orders], ["Open orders", s.openOrders], ["Offers", s.offers], ["Order value", fmt(s.value)]].map(function (t) { return '<div class="panel" style="gap:4px"><span class="eyebrow">' + t[0] + '</span><span class="price" style="font-size:1.35rem">' + t[1] + '</span></div>'; }).join("");
  var tabs = ["orders", "listings", "categories", "users", "seller-payments", "ads"].map(function (t) { return '<button class="chip" data-act="admintab" data-id="' + t + '" aria-pressed="' + (adminTab === t) + '">' + t.charAt(0).toUpperCase() + t.slice(1) + '</button>'; }).join("");
  var body;
  if (adminTab === "orders") body = d.orders.length ? d.orders.map(function (o) {
   var st = STATUS[o.status] || [o.status, "off"], opts = Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === o.status ? " selected" : "") + '>' + STATUS[k][0] + '</option>'; }).join("");
   return '<div class="rowitem"><div class="t"><h3>Order <span class="mono">' + esc(o.no) + '</span> . ' + dt(o.created) + '</h3><span class="meta">Buyer ' + esc(o.name) + ', <span class="mono">' + esc(o.phone) + '</span>, ' + esc(o.email) + '</span>' + o.items.map(function (i) { return '<span class="meta">' + esc(i.title) + ' x ' + i.qty + ' . Seller ' + esc(i.seller) + ', <span class="mono">' + esc(i.seller_phone) + '</span></span>'; }).join("") + '<span class="meta">' + esc(DELIVERY[o.delivery] ? DELIVERY[o.delivery].n : o.delivery) + '</span></div><div class="r"><span class="price">' + fmt(o.total) + '</span><span class="pill ' + st[1] + '">' + st[0] + '</span><select data-admin-order="' + o.id + '" aria-label="Change status" style="min-height:36px;width:auto">' + opts + '</select></div></div>';
  }).join("") : '<p class="muted">No orders yet.</p>';
  else if (adminTab === "listings") body = d.listings.length ? d.listings.map(function (p) {
   return '<div class="rowitem"><div class="l"><a class="art" href="#product-' + p.id + '" style="--h:' + catOf(p.category).h + '">' + artOf(p) + '</a><div class="t"><a href="#product-' + p.id + '"><h3>' + esc(p.title) + '</h3></a><span class="price">' + fmt(p.price) + '</span><span class="meta">By ' + esc(p.seller.name) + ', ' + esc(p.sellerEmail) + '. ' + p.stock + ' left</span></div></div><div class="r"><span class="pill ' + (p.status === "active" ? "ok" : "off") + '">' + esc(p.status) + '</span><button class="linkbtn" data-act="adminremove" data-id="' + p.id + '">Remove listing</button></div></div>';
  }).join("") : '<p class="muted">No listings.</p>';
  else if (adminTab === "ads") body = d.ads.length ? d.ads.map(function(ad){ return '<div class="rowitem"><div class="l"><div class="art"><img src="' + esc(ad.image) + '" alt="' + esc(ad.title) + '"></div><div class="t"><h3>' + esc(ad.title) + '</h3><span class="meta">' + esc(ad.description) + '</span><span class="meta">Contact: ' + esc(ad.contact) + '</span><span class="meta">' + ad.days + ' days - ' + fmt(ad.price) + ' . ' + esc(ad.method.toUpperCase()) + ' reference: ' + esc(ad.reference) + '</span><span class="pill ' + (ad.status === "approved" ? "ok" : ad.status === "pending" ? "warn" : "off") + '">' + esc(ad.status) + '</span></div></div><div class="r">' + (ad.status === "pending" ? '<button class="btn primary" data-act="adapprove" data-id="' + ad.id + '">Approve</button><button class="btn ghost" data-act="adreject" data-id="' + ad.id + '">Reject</button>' : "") + '</div></div>'; }).join("") : '<p class="muted">No adverts submitted yet.</p>';
  else if (adminTab === "seller-payments") body = d.sellerPayments.length ? d.sellerPayments.map(function (p) {
   return '<div class="rowitem"><div class="t"><h3>' + esc(p.name) + '</h3><span class="meta">' + esc(p.email) + ' . <span class="mono">' + esc(p.phone) + '</span></span><span class="meta">' + (p.method === "mtn" ? "MTN Mobile Money" : "Airtel Money") + ' . Reference <b class="mono">' + esc(p.reference) + '</b></span><span class="meta">Submitted ' + dt(p.submitted_at) + '</span></div><div class="r"><button class="btn primary" data-act="sellerpayapprove" data-id="' + p.id + '">Approve</button><button class="btn ghost" data-act="sellerpayreject" data-id="' + p.id + '">Reject</button></div></div>';
  }).join("") : '<p class="muted">No seller payments are waiting for verification.</p>';
  else if (adminTab === "categories") {
   var hueOpts = function (cur) { return HUES.map(function (h) { return '<option value="' + h[1] + '"' + (h[1] === cur ? " selected" : "") + '>' + h[0] + '</option>'; }).join(""); };
   var icoOpts = function (cur) { return Object.keys(IC).map(function (k) { return '<option' + (k === cur ? " selected" : "") + '>' + k + '</option>'; }).join(""); };
   var row = function (c) { var id = c ? c.id : "new"; return '<div class="rowitem"><div class="l"><div class="art" style="--h:' + (c ? c.h : 200) + '">' + svg(c ? c.ic : "tag") + '</div><div class="t" style="flex:1;gap:8px"><input id="cn-' + id + '" type="text" maxlength="40" value="' + esc(c ? c.name : "") + '" placeholder="New category name" aria-label="Category name"><div class="row"><select id="ch-' + id + '" aria-label="Colour">' + hueOpts(c ? c.h : 200) + '</select><select id="ci-' + id + '" aria-label="Icon">' + icoOpts(c ? c.ic : "tag") + '</select></div></div></div><div class="r">' + (c ? '<button class="btn ghost" data-act="catsave" data-id="' + id + '">Save</button><button class="linkbtn" data-act="catdel" data-id="' + id + '">Delete</button>' : '<button class="btn primary" data-act="catadd">Add category</button>') + '</div></div>'; };
   body = CATS.map(row).join("") + '<h3 style="margin-top:8px">Add a category</h3>' + row(null);
  }
  else body = d.users.map(function (u) {
   return '<div class="rowitem"><div class="t"><h3>' + esc(u.name) + (u.admin ? ' <span class="pill ok">Owner</span>' : '') + (u.banned ? ' <span class="pill warn">Suspended</span>' : '') + '</h3><span class="meta">' + esc(u.email) + ' . <span class="mono">' + esc(u.phone) + '</span></span><span class="meta">Joined ' + dt(u.created_at) + ' . ' + u.listings + ' active listings</span></div><div class="r">' + (u.admin ? '' : '<button class="linkbtn" data-act="adminban" data-id="' + u.id + '" data-ban="' + (u.banned ? 0 : 1) + '">' + (u.banned ? "Restore account" : "Suspend account") + '</button><button class="linkbtn" data-act="admindelete" data-id="' + u.id + '">Delete account</button>') + '</div></div>';
  }).join("");
  var mailnote = d.mail.enabled ? "<b>Email alerts are on.</b> New orders are emailed to " + esc(d.mail.to || "sellers") + " and to each seller." : "<b>Email alerts are off.</b> Add RESEND_API_KEY on your host to get an email for every new order.";
  setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Owner dashboard</p><h1 style="font-size:clamp(2rem,5vw,3rem)">Manage the marketplace</h1></div><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr));margin-bottom:22px">' + tiles + '</div><p class="note" style="margin-bottom:14px">' + mailnote + '</p><div class="chiprow">' + tabs + '</div><div class="acct">' + body + '</div></div>');
 }).catch(fail);
}

function viewHow() {
 var faqs = [
  ["How do I know the seller is real?", "Every seller has a profile with the year they joined and how many items they have sold. Read the description carefully and ask for more photos if you need them."],
  ["How do I pay?", "Trusted Marketplace does not process payments yet. After you order, the seller calls you to arrange payment, usually by MTN Mobile Money, Airtel Money or cash. Never pay before you have seen the item or are sure of the seller."],
  ["What does it cost to sell?", "Seller registration costs UGX 5,000 once. Your payment is checked by the Owner before you can publish listings."],
  ["Can I sell food and farm produce?", "Yes. Say when it was harvested and how much you have, and use the quantity field so buyers can order several."],
  ["What if I can not collect the item?", "Choose boda delivery inside Kampala or a courier upcountry at checkout. The delivery fee is shown before you order. You and the seller agree who arranges it."],
  ["Someone behaved badly. What do I do?", "Stop the deal and do not send money. Keep any messages and tell us so we can remove the listing."]
 ].map(function (f) { return '<details><summary>' + f[0] + '</summary><p>' + f[1] + '</p></details>'; }).join("");
 setApp('<div class="wrap"><div class="pagehead"><p class="eyebrow">Guide</p><h1 style="font-size:clamp(2rem,5vw,3rem)">How Trusted Marketplace works</h1><p class="muted" style="max-width:60ch">Trusted Marketplace puts buyers and sellers in touch. Here is what happens from the first listing to the final handshake.</p></div>' +
  '<section class="section" style="padding-top:12px"><div class="steps" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">' +
  '<div class="step"><span class="eyebrow">Step 1</span><h3>List or find</h3><p>Sellers post an item with a photo, price and location. Buyers search or browse by category.</p></div>' +
  '<div class="step"><span class="eyebrow">Step 2</span><h3>Order or offer</h3><p>Add to cart and choose delivery, or send the seller an offer from the item page.</p></div>' +
  '<div class="step"><span class="eyebrow">Step 3</span><h3>Seller calls you</h3><p>The seller sees your order and phone number in their account and calls to arrange the details.</p></div>' +
  '<div class="step"><span class="eyebrow">Step 4</span><h3>Check, pay, collect</h3><p>Look at the item first. Pay when you are happy, and keep your receipt or message.</p></div></div></section>' +
  '<section class="section two"><div><h2>Buying safely</h2><ul class="tips"><li>Meet in a busy, public place and in daylight.</li><li>Test phones, laptops and appliances before you pay.</li><li>For vehicles, check the logbook and the seller\'s ID.</li><li>Do not pay in advance to someone you have not met.</li></ul></div>' +
  '<div><h2>Selling well</h2><ul class="tips"><li>Take photos in daylight from several angles.</li><li>Be honest about scratches and faults.</li><li>Check your account every day for new orders and offers.</li><li>Call buyers quickly. Most sales happen on the first day.</li></ul></div></section>' +
  '<section class="section faq" style="padding-top:0"><h2 style="margin-bottom:12px">Questions people ask</h2>' + faqs + '</section>' +
  '<section class="section"><div class="band"><div><h2>Ready when you are.</h2></div><div class="actions"><a class="btn primary" href="#browse">Browse items</a><a class="btn ghost" href="#sell">Sell an item</a></div></div></section></div>');
}

/* ---------- router ---------- */
function route() {
 var h = (location.hash || "#home").slice(1), m = /^product-(\d+)$/.exec(h), name = m ? "product" : h;
 if (name !== "cart") state.order = null;
 window.scrollTo(0, 0);
 var titles = { advertise: "Advertise", browse: "Browse", sell: "Sell an item", cart: "Cart", "how-it-works": "How it works", home: "Buy and sell near you", login: "Sign in", register: "Create account", account: "Your account", admin: "Owner dashboard" };
 if (m) viewProduct(m[1]);
 else if (name === "browse") viewBrowse();
 else if (name === "advertise") viewAdvertise();
 else if (name === "sell") viewSell();
 else if (name === "cart") viewCart();
 else if (name === "login" || name === "register") { if (state.user) { go("account"); return; } viewAuth(name); }
 else if (name === "account") viewAccount();
 else if (name === "admin") viewAdmin();
 else if (name === "how-it-works") viewHow();
 else { name = "home"; viewHome(); }
 var links = document.querySelectorAll(".nav a");
 for (var i = 0; i < links.length; i++) { if (links[i].getAttribute("data-nav") === name) links[i].setAttribute("aria-current", "page"); else links[i].removeAttribute("aria-current"); }
 var tabKey = { home: "home", browse: "browse", sell: "sell", cart: "cart", account: "account", login: "account", register: "account", admin: "account", product: "browse" }[name] || "";
 var tabs = document.querySelectorAll(".tabbar a");
 for (var j = 0; j < tabs.length; j++) { if (tabs[j].getAttribute("data-tab") === tabKey) tabs[j].setAttribute("aria-current", "page"); else tabs[j].removeAttribute("aria-current"); }
 if (!m) document.title = "Trusted Marketplace - " + (titles[name] || "Marketplace");
 updateBadge();
}

/* ---------- events ---------- */
document.addEventListener("click", function (e) {
 var el = e.target.closest("[data-act]"); if (!el) return;
 var act = el.getAttribute("data-act"), id = el.getAttribute("data-id");
 if (act === "cat") { state.f.cat = id; if ((location.hash || "#home") === "#browse") { loadResults(); } else go("browse"); if (el.tagName === "A") e.preventDefault(); }
 else if (act === "q") { state.f.q = el.getAttribute("data-q"); state.f.cat = "all"; go("browse"); }
 else if (act === "add" || act === "buy") { state.cart[id] = Math.min(99, (state.cart[id] || 0) + 1); saveCart(); updateBadge(); if (act === "buy") go("cart"); else toast("Added to your cart"); }
 else if (act === "inc") { state.cart[id] = Math.min(99, (state.cart[id] || 0) + 1); saveCart(); route(); }
 else if (act === "dec") { state.cart[id] = Math.max(1, (state.cart[id] || 1) - 1); saveCart(); route(); }
 else if (act === "remove") { delete state.cart[id]; saveCart(); route(); toast("Removed from cart"); }
 else if (act === "offer") { if (!requireUser(location.hash.slice(1))) return; var b = $("#offerbox"); if (b) { b.hidden = !b.hidden; if (!b.hidden) $("#offeramt").focus(); } }
 else if (act === "clear") { state.f = { q: "", cat: "all", cond: "all", max: "0", sort: "new" }; viewBrowse(); }
 else if (act === "needsell") { state.next = "sell"; }
 else if (act === "needcart") { state.next = "cart"; }
 else if (act === "logout") { api("POST", "/api/logout", {}).then(function () { state.user = null; renderAuth(); toast("Signed out"); go("home"); }).catch(fail); }
 else if (act === "catsave" || act === "catadd") {
  var cid = act === "catadd" ? "new" : id, curl = act === "catadd" ? "/api/admin/categories" : "/api/admin/categories/" + id;
  api("POST", curl, { name: $("#cn-" + cid).value, hue: +$("#ch-" + cid).value, icon: $("#ci-" + cid).value }).then(function () { return loadCats(); }).then(function () { toast(act === "catadd" ? "Category added" : "Category saved"); viewAdmin(); }).catch(function (er) { toast(er.message); });
 }
 else if (act === "catdel") { api("POST", "/api/admin/categories/" + id + "/delete", {}).then(function () { return loadCats(); }).then(function () { toast("Category deleted"); viewAdmin(); }).catch(function (er) { toast(er.message); }); }
 else if (act === "admintab") { adminTab = id; viewAdmin(); }
 else if (act === "adapprove" || act === "adreject") { api("POST", "/api/admin/ads/" + id + "/status", { status: act === "adapprove" ? "approved" : "rejected" }).then(function(){ toast(act === "adapprove" ? "Advert approved" : "Advert rejected"); viewAdmin(); }).catch(fail); }
 else if (act === "sellerpayapprove" || act === "sellerpayreject") { api("POST", "/api/admin/seller-payments/" + id + "/status", { status: act === "sellerpayapprove" ? "approved" : "rejected" }).then(function () { toast(act === "sellerpayapprove" ? "Seller payment approved" : "Payment rejected"); viewAdmin(); }).catch(fail); }
 else if (act === "adminremove") { api("POST", "/api/admin/listings/" + id + "/remove", {}).then(function () { toast("Listing removed"); viewAdmin(); }).catch(fail); }
 else if (act === "adminban") { api("POST", "/api/admin/users/" + id + "/ban", { banned: el.getAttribute("data-ban") === "1" }).then(function () { toast("Account updated"); viewAdmin(); }).catch(fail); }
 else if (act === "admindelete") {
  if (window.confirm("Permanently delete this account and its pending seller-payment details? This cannot be undone.")) {
   api("DELETE", "/api/admin/users/" + id).then(function () { toast("Account deleted"); viewAdmin(); }).catch(fail);
  }
 }
 else if (act === "delist") { api("DELETE", "/api/listings/" + id).then(function () { toast("Listing removed"); viewAccount(); }).catch(fail); }
});
function onFilter(e) {
 if (!e.target.closest("#filters")) return; var id = e.target.id;
 if (id === "q") state.f.q = e.target.value; else if (id === "cond") state.f.cond = e.target.value; else if (id === "max") state.f.max = e.target.value; else if (id === "sort") state.f.sort = e.target.value;
 clearTimeout(onFilter.t); onFilter.t = setTimeout(loadResults, id === "q" ? 250 : 0);
}
document.addEventListener("input", function (e) { onFilter(e); if (e.target.closest("#sellform")) updatePreview(); });
document.addEventListener("change", function (e) {
 onFilter(e);
 if (e.target.hasAttribute && e.target.hasAttribute("data-admin-order")) { api("POST", "/api/admin/orders/" + e.target.getAttribute("data-admin-order") + "/status", { status: e.target.value }).then(function () { toast("Order updated"); viewAdmin(); }).catch(function (er) { toast(er.message); viewAdmin(); }); return; }
 if (e.target.name === "delivery") updateSums();
 if (e.target.id === "ad-img") { var adFile = e.target.files && e.target.files[0]; if (adFile) $("#ad-dropmsg").textContent = adFile.name + " selected"; }
 if (e.target.id === "f-img") {
  var file = e.target.files && e.target.files[0]; if (!file) return;
  shrinkImage(file).then(function (u) { state.draftImg = u; $("#dropmsg").textContent = "Photo added. Tap to change it."; updatePreview(); }).catch(function (er) { $("#dropmsg").textContent = er.message; });
 }
 if (e.target.closest("#sellform")) updatePreview();
});
function setErr(form, key, msg) { var el = form.querySelector('[data-err="' + key + '"]'); if (el) el.textContent = msg || ""; }
function afterAuth(d) { state.user = d.user; renderAuth(); var n = state.next; state.next = null; toast("Signed in as " + d.user.name.split(" ")[0]); go(n || "account"); }
document.addEventListener("submit", function (e) {
 var form = e.target.closest("form[data-form]"); if (!form) return; e.preventDefault();
 var kind = form.getAttribute("data-form"), btn = form.querySelector('button[type="submit"]');
 if (kind === "search") { state.f.q = $("#hq").value; state.f.cat = "all"; go("browse"); }
 else if (kind === "login" || kind === "register") {
  var body = { email: $("#a-email").value, password: $("#a-pass").value };
  if (kind === "register") { body.name = $("#a-name").value; body.phone = $("#a-phone").value; }
  $("#autherr").textContent = ""; busy(btn, true, "One moment");
  api("POST", "/api/" + kind, body).then(afterAuth).catch(function (er) { busy(btn, false, true); $("#autherr").textContent = er.message; });
 }
 else if (kind === "offer") {
  var v = +$("#offeramt").value; if (!v || v < 1) { $("#offererr").textContent = "Enter an amount in shillings."; return; } $("#offererr").textContent = "";
  api("POST", "/api/offers", { listingId: +form.getAttribute("data-id"), amount: v }).then(function () { $("#offermsg").textContent = "Offer of " + fmt(v) + " sent. The seller will call you on your mobile number if they accept."; $("#offeramt").value = ""; }).catch(function (er) { $("#offererr").textContent = er.message; if (er.status === 401) fail(er); });
 }
 else if (kind === "seller-payment") {
  var reference = $("#seller-reference").value.trim();
  if (!reference) { $("#sellerpayerr").textContent = "Enter the transaction reference."; return; }
  busy(btn, true, "Submitting");
  api("POST", "/api/seller/payment", { method: $("#seller-method").value, reference: reference }).then(function () { toast("Reference submitted for Owner verification"); viewSell(); }).catch(function (er) { busy(btn, false, true); $("#sellerpayerr").textContent = er.message; });
 }
 else if (kind === "advert") {
  var file = $("#ad-img").files && $("#ad-img").files[0];
  if (!file) { $("#ad-err").textContent = "Choose an advert image."; return; }
  $("#ad-err").textContent = ""; busy(btn, true, "Submitting");
  shrinkImage(file).then(function(img){ return api("POST", "/api/ads", { title: $("#ad-title").value, description: $("#ad-desc").value, contact: $("#ad-contact").value, image: img, days: +$("#ad-days").value, method: $("#ad-method").value, reference: $("#ad-reference").value.trim() }); })
   .then(function(){ toast("Advert submitted. It will appear after Owner approval."); go("home"); })
   .catch(function(er){ busy(btn, false, true); $("#ad-err").textContent = er.message; });
 }
 else if (kind === "sell") {
  var t = $("#f-title").value.trim(), pr = +$("#f-price").value, loc = $("#f-loc").value.trim(), bad = false;
  setErr(form, "title", t ? "" : "Add a title so buyers know what this is."); if (!t) bad = true;
  setErr(form, "price", pr > 0 ? "" : "Enter a price in shillings."); if (!(pr > 0)) bad = true;
  setErr(form, "loc", loc ? "" : "Say where the item is."); if (!loc) bad = true;
  if (bad) { toast("Check the highlighted fields"); return; }
  $("#sellerr").textContent = ""; busy(btn, true, "Publishing");
  api("POST", "/api/listings", { title: t, category: $("#f-cat").value, condition: $("#f-cond").value, price: pr, stock: +$("#f-stock").value || 1, location: loc, description: $("#f-desc").value, image: state.draftImg })
   .then(function (d) { state.draftImg = null; toast("Your listing is live"); go("product-" + d.id); })
   .catch(function (er) { busy(btn, false, true); $("#sellerr").textContent = er.message; if (er.status === 401) fail(er); });
 }
 else if (kind === "checkout") {
  if (!requireUser("cart")) return;
  var n = $("#c-name").value.trim(), ph = $("#c-phone").value.replace(/[\s-]+/g, ""), bad2 = false;
  setErr(form, "name", n ? "" : "Enter your name."); if (!n) bad2 = true;
  var okp = /^\+?\d{9,13}$/.test(ph); setErr(form, "phone", okp ? "" : "Enter a valid mobile number."); if (!okp) bad2 = true;
  if (bad2) return;
  var t2 = totals(lastLines); $("#ckerr").textContent = ""; busy(btn, true, "Placing order");
  api("POST", "/api/orders", { name: n, phone: ph, delivery: t2.d, pay: document.querySelector('input[name="pay"]:checked').value, items: lastLines.map(function (l) { return { id: l.p.id, qty: l.q }; }) })
   .then(function (d) {
    var o = d.order; state.order = { name: n.split(" ")[0], phone: ph, no: o.no, status: o.status, delivery: o.delivery, fee: o.fee, total: o.total, lines: lastLines.map(function (l) { return { title: l.p.title, price: l.p.price, qty: l.q }; }) };
    state.cart = {}; saveCart(); updateBadge(); viewCart();
   }).catch(function (er) { busy(btn, false, true); $("#ckerr").textContent = er.message; if (er.status === 401) fail(er); });
 }
});
window.addEventListener("hashchange", route);
if ("serviceWorker" in navigator) window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
Promise.all([loadCats(), api("GET", "/api/me").then(function (d) { state.user = d.user; }).catch(function () {})]).then(function () { renderAuth(); route(); });
})();
