# Deploying PK Photography (পিকে ফটোগ্রাফি) to Hostinger Web Apps (Node.js + MySQL)

This application is pre-configured for **dual database operation**:
- **Local / Preview Mode:** Automatically uses SQLite (`data/pkphotography.db`) when `DB_HOST` and `DB_NAME` are left blank.
- **Hostinger Production Mode:** Automatically connects to **MySQL** via `mysql2/promise` when `DB_HOST`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` are set in `.env`, and auto-creates all tables and initial seed records on first startup.

---

## 1. Create a MySQL Database in Hostinger hPanel
1. Log in to **Hostinger hPanel** → **Databases** → **Management**.
2. Create a new MySQL database and user (note the **Database Name**, **Username**, **Password**, and **Host** — typically `localhost` or `127.0.0.1` on Hostinger).
3. No manual SQL import is required; the Express server runs idempotent `CREATE TABLE IF NOT EXISTS` migrations automatically on first boot.

---

## 2. Deploy the Repository to Hostinger Node.js Web App
1. In hPanel, open **Websites** → **Add Website** → **Node.js Web App** (or connect your GitHub repository / upload the project ZIP excluding `node_modules/` and `data/`).
2. Configure the Node.js runtime settings:
   - **Node.js Version:** `22.x` (recommended — supports native TypeScript stripping for `node server.ts`) or `20.x` with `npx tsx server.ts`.
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Start Command:** `npm start` (runs `node server.ts`; for Node 20, set start command to `npx tsx server.ts`).
   - **Port:** Uses `process.env.PORT` (defaults to `3000`).

---

## 3. Configure Production Environment Variables
Copy `.env.example` to `.env` (or add the variables inside Hostinger's **Environment Variables** panel):

```env
NODE_ENV=production
PORT=3000
APP_URL=https://pkphotography.com

# Strong random secret (generate via: openssl rand -hex 32)
JWT_SECRET=replace-with-a-64-char-random-hex-secret

# Hostinger MySQL Credentials (use Hostinger's auto-injected DATABASE_URL, OR DB_HOST/DB_NAME)
DATABASE_URL=mysql://u123456789_pkuser:your-strong-mysql-password@127.0.0.1:3306/u123456789_pkphoto
# Optional individual fallback variables if DATABASE_URL is not set:
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=u123456789_pkuser
DB_PASSWORD=your-strong-mysql-password
DB_NAME=u123456789_pkphoto

# First-boot Super Admin Credentials (override defaults before first start)
ADMIN_EMAIL=admin@pkphotography.com
ADMIN_PASSWORD=replace-with-strong-admin-password

# Live SMTP Email (Hostinger Email or Zoho/Gmail SMTP)
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=bookings@pkphotography.com
SMTP_PASS=your-email-password
SMTP_FROM="PK Photography <bookings@pkphotography.com>"

# Live Payment Gateways (optional — leave blank to keep Sandbox Preview mode)
SSLCOMMERZ_STORE_ID=
SSLCOMMERZ_STORE_PASSWD=
BKASH_APP_KEY=
BKASH_APP_SECRET=
BKASH_USERNAME=
BKASH_PASSWORD=
NAGAD_MERCHANT_ID=
STRIPE_SECRET_KEY=
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
```

---

## 4. Persistent `uploads/` Storage
Uploaded WebP portfolio photos, hero slides, watermarks, blog covers, and client proofing originals are written to `/uploads` relative to the project root.
- Ensure your Hostinger deployment preserves the `uploads/` directory across redeployments (do not wipe `uploads/` during CI/CD deploys).
- You can periodically inspect and clean orphaned uploaded files safely from **Admin → Settings → Backups & Cleanup**.

---

## 5. Post-Deployment Checklist
1. **Verify SSL & Domain:** Enable free SSL in hPanel so `APP_URL`, canonical tags, `/sitemap.xml`, and `/image-sitemap.xml` resolve over `https://`.
2. **Sign in to Admin Portal:** Visit `https://yourdomain.com/admin/login` with your configured Super Admin credentials.
3. **Rotate Default Password:** If you booted with the default credentials, immediately change your password in **Admin → Settings → Team & Roles**.
4. **Configure Studio Settings & SEO:**
   - Upload your studio logo, favicon, and watermark PNG in **Admin → Settings → Brand & Protection**.
   - Add your **Google Analytics 4 Measurement ID (`G-XXXXXXX`)** and **Google Search Console** verification token in **Admin → Settings → Analytics & Alerts**.
   - Submit `https://yourdomain.com/sitemap.xml` and `https://yourdomain.com/image-sitemap.xml` in Google Search Console.
5. **Backups:** Download a full JSON database backup anytime from **Admin → Settings → Backups & Cleanup**, alongside Hostinger's scheduled MySQL backups.
