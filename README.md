# Trusted Marketplace

A real online marketplace: user accounts, listings with photos, search, cart, orders, offers and a seller dashboard.
No npm packages to install. It needs only **Node.js 22.13 or newer**.

## Run it on your computer

    node server.js

Open http://localhost:3000. Data is saved in the `data/` folder (a SQLite database plus uploaded photos).

## Put it online (Render, simplest option)

1. Create a free account at github.com and upload this folder as a new repository.
2. Create an account at render.com and choose **New > Web Service**, then connect the repository.
3. Settings: Runtime **Node**, Build command empty, Start command `node server.js`.
4. Add a **Disk** (Render paid plan, from about $7 a month) mounted at `/var/data`,
   and set the environment variable `DATA_DIR=/var/data`.
   Without a disk, accounts and listings are erased on every restart.
5. Add another environment variable: `ADMIN_EMAIL` set to the email address you will use as the owner.
6. Optional but recommended, email alerts for new orders: create a free account at resend.com, make an API key, and add two more variables:
   `RESEND_API_KEY` (the key) and `MAIL_FROM` (for example `Trusted Marketplace <orders@yourdomain.com>`).
   Without your own domain verified at Resend, emails can only be sent to the email you signed up to Resend with, so the owner alert works but seller alerts will not.
7. Deploy. Render gives you an `https://` address. Add your own domain under Settings > Custom Domains.

Other hosts that work the same way: Railway, Fly.io, or any Linux server (use `node server.js` behind Nginx or Caddy with HTTPS).

## Email alerts

If `RESEND_API_KEY` is set, every new order is emailed to the owner (`ADMIN_EMAIL`) and to each seller involved. If the email service is down, the order still goes through and the problem is written to the server log. The Owner dashboard shows whether alerts are on.

## Owner dashboard

Whoever signs up with the email set in `ADMIN_EMAIL` becomes the owner. A new **Owner** link appears in the top bar. From it you can:
- see all users, listings and orders, with totals
- change an order's status (awaiting payment, paid, completed, cancelled; cancelling puts the stock back)
- remove any listing
- add, rename, recolour or delete categories (a category can only be deleted when it has no active listings)
- suspend or restore any account (suspending also removes that person's listings)

**Important:** create your owner account yourself, immediately after the site goes live, before sharing the address with anyone. The first person to register with that email becomes the owner.

## Install on a phone

Once the site is online at an `https://` address:
- **Android (Chrome):** open the site, tap the menu (three dots), then **Install app** or **Add to Home screen**.
- **iPhone (Safari):** open the site, tap the Share button, then **Add to Home Screen**.

It opens full screen with its own icon. Installing does not work on `http://` addresses or plain `localhost` from another device.

## What is real, and what is not yet

Real: sign up and sign in (passwords hashed with scrypt), listings, photos, search, stock levels,
orders, offers, and an account page where sellers see orders and buyer phone numbers.

Not built yet:
- **Online payment.** Orders are recorded and the seller calls the buyer to arrange payment.
  To take MTN or Airtel Money, add a provider such as Flutterwave or Pesapal. Their account needs your business documents.
- **SMS notifications and password reset.**
- **Ratings and reviews.**

## Files

- `server.js` the whole backend (API, database, sessions, file serving)
- `public/` the website (`index.html`, `app.js`, `style.css`)
- `data/` created on first run; back it up regularly
