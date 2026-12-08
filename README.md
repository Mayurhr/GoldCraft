# GoldCraft — Smart Gold & Silver Jewellery Billing & Shop Management

A responsive full-stack web application designed for Indian goldsmith and jewellery shops. Built with React, TypeScript, Tailwind CSS, Recharts, Express.js, Mongoose (MongoDB Atlas), JWT + bcrypt RBAC, and PDFKit.

## Features

- **Admin Dashboard** with live KPIs computed from recorded transactions, today's gold & silver rates strip, 14-day sales trend, 6-month revenue comparison, recent transactions, recent customers, and low-stock alerts.
- **Quick Billing** for Gold (24K, 22K, 20K, 18K, 14K) and Silver (999, 925, 900, 800) with returning customer mobile lookup, multi-item support, catalogue inventory auto-deduction, custom jewellery photo upload (device/camera), per-gram/percentage/fixed making charges, percentage/weight wastage, stone charges, discounts, CGST/SGST split, rounding, and authoritative server-side decimal-safe calculations.
- **Immutable Invoices & PDF Generation** via PDFKit with sequential invoice numbering, locked rate snapshots, full/partial/unpaid tracking, and audited cancellation with reason & optional stock restoration.
- **Public Customer E-Bill Page** (`/invoice/:token`) secured by a 192-bit random access token with PDF download, print, and shop contact links.
- **Gold & Silver Rate Tracker & History** with manual batch entry, historical snapshots (never overwritten), 8 comparison ranges, Recharts line/bar analytics, and CSV export.
- **Customers, Catalogue, Inventory, Payments, Notifications, Reports (PDF/CSV + Expenses + Honest Profit Estimate), Shop Settings, and RBAC User Management.**

## Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Optional* | MongoDB Atlas connection string. *When empty, stores data locally in `/data/goldcraft-db.json`.* |
| `JWT_SECRET` | Recommended | Random 32+ char signing key for session tokens (ephemeral key used if unset). |
| `ADMIN_INITIAL_EMAIL` | Optional | Initial admin email if provisioning via env instead of the first-run setup UI. |
| `ADMIN_INITIAL_PASSWORD` | Optional | Initial admin password (min 8 chars). Overrides claimed fallback password when set. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional | Cloud jewellery image uploads (falls back to `/uploads/`). |
| `METAL_RATE_API_URL`, `METAL_RATE_API_KEY` | Optional | External HTTPS bullion rate feed (falls back to manual rates). |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta WhatsApp Business Cloud API for e-bill delivery. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | Optional | Twilio SMS delivery for e-bills. |

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. On first launch without `ADMIN_INITIAL_PASSWORD`, create the owner account directly via the **First-Run Shop Setup** form. You may optionally populate clearly marked demo data (removable anytime under **Shop Settings**).

### Production Build

```bash
npm run build
NODE_ENV=production npm start
```
