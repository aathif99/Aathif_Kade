# Aathif & Co. Spices

A Vite and React public website and single-owner agricultural trading application. Express serves the REST API and built frontend. Prisma stores business records in PostgreSQL. Production sign-in uses Supabase Auth and uploads use Supabase Storage.

## Project folders

- [Frontend](frontend/) contains the React pages and components in `src/`, site images in `public/`, and the Vite, Tailwind and PostCSS configuration.
- [Backend](backend/) contains the Express API, authentication, accounting and receipt code, [Prisma schema and migrations](backend/prisma/), and the private owner provisioning script.
- [Shared](shared/) contains the types and constants used by both. Project-wide tests, the npm lockfile and the development launcher are at the root.

Run npm commands from the project root. `npm run dev` starts both sides; `npm run dev:web` runs Vite alone and `npm run dev:api` runs the configured Express service alone.

## Run the practice workspace

Use Node.js 22.12 or newer and npm. From this folder run:

```sh
npm ci
npm run db:generate
npm run dev
```

Open [the website](http://127.0.0.1:5173/). Without a database URL, the launcher preserves the local PostgreSQL practice database and serves its example catalogue. Private customer and owner operations require configured Supabase Auth. The old one-click practice login has been removed. Connect a development Supabase project for interactive account testing. Run the browser suite for isolated workflow tests with a local identity-provider fixture. Existing local trading records stay in `.local/`.

## Start trading

1. In the owner profile menu, open **Business settings**. Set the business name, tagline, description, logo, address, telephone, WhatsApp, opening hours and directions as available.
2. In **Products**, add categories and product types, set units and buying and selling prices, and choose which buying prices to publish. Images belong to each category or type independently.
3. Record any opening cash with **Cash Book & Expenses → Cash deposit**. Record a purchase to bring stock into inventory. Choose or add a farmer, enter quantities, review prices and confirm the payment.
4. Record a sale against available inventory. Use **Contacts & Payments** to settle outstanding balances. View, download or print a PDF from the confirmation or transaction history. WhatsApp opens a draft for manual sending.
5. Review daily totals on Dashboard and filter **Reports** by Sri Lankan business date. Use the profile menu to download a JSON backup. It includes settings, catalogue, contacts, transaction snapshots and private receipt links. Back up the Storage bucket separately for original uploaded assets.

## Production configuration

1. Use the same Supabase project for Auth, PostgreSQL and Storage. Apply the additive migrations before provisioning the owner. Follow [customer and owner setup](PORTAL-SETUP.md) for mandatory MFA, verification, storage and encryption.

2. Copy `.env.example` to `.env` locally or set equivalent secrets on the server. Set the PostgreSQL connection string, project URL, anon/publishable key, server-only service role key and owner UUID. Use a database connection with migration privileges. Use a direct or session-mode connection for migrations. Configure TLS according to the project’s connection settings.
3. Create a public image bucket named `brand-images` or set `STORAGE_BUCKET`. Give clients public read access to product and brand images. Keep upload, change and delete access restricted to the backend. Application tables have row-level security enabled and direct anonymous/authenticated access revoked by migration.
4. Run the following in the project directory using a build environment with development dependencies available:

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run build
npm start
```

Set `NODE_ENV=production` in the hosting environment. Serve the Express process behind HTTPS with its assigned `PORT` (default 4100). Both the API and UI use the same origin. The production database starts with the default business identity and an empty catalogue. Keep `LOCAL_DEMO` unset. A public HTTPS origin is required for receipt recipients to open shared links. Possession of a receipt link grants access to that receipt. Never expose the service role key or PostgreSQL credentials in frontend variables.

## Accounting conventions

- All amounts use LKR and integer cents. Each quantity uses thousandths of the product’s measurement unit. Line amounts round to the nearest cent. A transaction, product stock quantity or product stock value must fit a signed PostgreSQL integer.
- Inventory uses perpetual weighted-average cost. A purchase adds quantity and acquisition value. A sale removes the matching proportional stock cost. Gross profit is sales revenue less the cost of stock sold. Expenses are separate.
- A partly or wholly unpaid purchase increases the amount payable to its farmer. An unpaid sale increases the amount receivable from its buyer. Subsequent payments settle the contact account. Their receipts record the balance immediately after payment. Previously issued documents retain their original payment status.
- Available cash includes opening deposits, paid portions of purchases and sales, settlements, expenses and withdrawals. The cash book can show a negative balance if opening cash has not been recorded. Daily reporting uses Asia/Colombo time.
- Each submission carries an idempotency key. Inventory, contact credit and cash movements commit in a serializable database transaction. Server checks prevent overselling, overpayment and mismatched contact types.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:browser
```

The integration suite uses a disposable PostgreSQL instance on port 55438. The browser suite serves the production build on 4174 with a separate test database on an automatically selected loopback port. It targets installed Chrome by default. Set `BROWSER_CHANNEL=msedge` to use Edge. The interactive practice workspace uses ports 5173, 4100 and 55437. Browser coverage includes ten widths from 320 to 1920 CSS pixels, mobile transaction entry, PDF generation, price privacy, automated accessibility checks and a throttled mobile homepage. Real-device and hosted-service checks require access to the target devices and Supabase project.

The original design and feature requirements are in [the project addendum](REQUIREMENTS-ADDENDUM.md). Image sources are recorded in [the asset provenance file](frontend/public/brand/PROVENANCE.md).

### Verification

The tests exercise the existing trading application against PostgreSQL and the new portal against a disposable PostgreSQL database and a test-only identity/storage provider. See [portal setup and verification](PORTAL-SETUP.md) for deployment checks and external-service limits.
