# Aathif & Co. Spices — Version 1 requirements addendum

This update governs business identity, interface design and responsive behaviour for the public website and the single-owner management application. Apply it alongside the original master requirements. The original business workflows, accounting rules, database requirements, technology choices and security controls continue to apply. The original master document and application source were unavailable when this addendum was prepared.

## Business identity

Replace the temporary name “AgriTrade” with **Aathif & Co. Spices**. Use **Rooted in Agriculture. Built on Trust.** as the suggested default tagline. Give the owner one settings screen for the business name, tagline, logo and contact information. Supply a simple botanical or leaf mark as the initial identity. Support uploading and replacing the logo and derive a suitable favicon from the configured mark.

Use the configured identity on the public pages, login, dashboard, navigation, browser titles, footer, metadata, reports, purchase receipts, sales invoices, payment receipts and WhatsApp receipt messages. Preserve the identity and details recorded on previously issued documents when the owner changes settings.

## Shared design system

Present a professional agricultural business with a clear connection to local farmers. Use natural photography, generous whitespace and a clear reading order on public pages. Give the owner a quieter, compact workspace with legible figures and prominent daily actions.

| Token | Value | Intended use |
| --- | --- | --- |
| Primary | #173D2B | Brand, primary actions and strong headings |
| Secondary | #24583B | Supporting green surfaces and controls |
| Accent | #D7B775 | Restrained gold detail |
| Background | #F8F7F2 | Warm ivory page background |
| Surface | #FFFFFF | Cards, tables and forms |
| Text | #252A27 | Primary text |
| Secondary text | #758078 | Supporting text where contrast permits |
| Border | #E2E8E2 | Subtle separators |
| Success | #16A34A | Successful outcomes |
| Warning | #D97706 | Attention required |
| Error | #DC2626 | Errors and invalid fields |

Use Playfair Display for public headings and Inter for body copy and the entire dashboard. Self-host optimized fonts where practical, with serif and system sans-serif fallbacks. Share reusable Tailwind tokens for type, colours, spacing, radii, buttons and shadows. Check contrast for each foreground and background pairing, especially small secondary text and status messages. Accompany status colours with meaningful text.

Use Lucide icons, moderate radii, light borders and minimal shadows. Provide lightweight skeletons during loading, contextual empty states, field-specific validation, toast feedback and confirmation dialogs for important operations. Avoid excessive gradients, animation, glass effects, unnecessary popups, tiny text and decorative dashboard content. Production copy should describe actual business information.

## Public pages

Use a branded header linking Home, Products, Today’s Prices and Contact. Collapse navigation into a keyboard-accessible hamburger menu on mobile. The footer includes the configured logo, business name, a short business description, quick links, contact details and copyright.

| Page | Required experience |
| --- | --- |
| Home | Pair an optimized, high-quality agricultural photograph with the configured tagline. Suggested supporting copy is “Connecting local farmers with wholesale markets through reliable agricultural trading.” Link **Today’s Buying Prices** to the price board and **Explore Our Products** to the catalogue. |
| Products | Load categories and individual product types from PostgreSQL. Each category card shows its own image, name, available variety count and **View Products** action. Opening it reveals its product types, each supporting an independent image. Use consistent aspect ratios, object-fit styling and an attractive fallback for missing images. Store category, variety and image references as data. |
| Today’s Prices | Show product thumbnail, category, type, current buying price, unit and last-updated date and time. Support text search and category filtering together. Let the owner control public visibility per price. Apply visibility to the public API response as well as the display. Keep each mobile price visually associated with its unit and product. |
| Contact | Display the configured name, address, telephone, WhatsApp number, opening hours and Google Maps directions. Display contact actions only when their corresponding values are configured. |

The catalogue uses one or two columns on small phones according to available space, two on larger phones, two or three on tablets, three or four on laptops and up to four on desktops.

## Owner workspace

Keep exactly eight main modules in this order: Dashboard, Products, Purchases, Sales, Inventory, Contacts & Payments, Cash Book & Expenses, Reports. Place business settings, backups and logout in the profile menu. Version 1 has a single owner dashboard.

Show six overview cards with readable numbers: today’s purchases, today’s sales, today’s gross profit, available cash, money to receive from wholesale buyers and money to pay to farmers. Use the master requirements’ accounting definitions for these values. Provide six quick actions: **New Purchase**, **New Sale**, **Pay Farmer**, **Receive Payment**, **Update Prices** and **Add Expense**.

On laptops and desktops, use a collapsible left sidebar, branded top bar, page headings, consistent forms and tables, and clear primary actions. On mobile, use a compact header, touch-friendly cards and bottom navigation for Home, Purchases, Sales, Credit and More. Home opens Dashboard, Credit provides access to Contacts & Payments, and More exposes the remaining modules. Respect device safe areas. Use single-column forms, responsive dialogs or full-screen forms, and compact transaction history cards. Keep all daily workflows available on a phone.

## Purchase and sale entry

1. Select a farmer or wholesale buyer with a searchable selector. Allow inline contact creation without losing entered items.
2. Add one or more product lines with a searchable product selector. Populate the current suggested price and allow an owner override. Recalculate each subtotal and the transaction total as quantities and prices change.
3. Support full, partial and credit transactions. Calculate and display the paid or received amount and the outstanding balance according to the payment inputs and existing accounting rules.
4. Present the contact, items, quantities, prices, total, payment and balance together for review before saving. Require only fields needed for the transaction.
5. Prevent duplicate transactions on repeated taps or retries. Confirm a successful save and offer receipt viewing, PDF download, printing and manual WhatsApp sharing.

## Images and performance

Allow independent uploads for every category and product type from a mobile camera, gallery or computer. Provide a preview, replacement and removal. Resize, compress and convert uploads to WebP. Store image files in Supabase Storage and their references in PostgreSQL. Serve responsive sizes, reserve layout space, provide meaningful alternative text and lazy-load off-screen images. Prioritize the visible hero photograph. Use licensed temporary imagery or clearly identified placeholders until the owner provides photographs. Verify loading on a slower connection and a representative low-end phone.

## Receipts and invoices

Generate printer-friendly PDFKit purchase receipts, sales invoices and payment receipts. Include the configured logo when available, business name and contact details, document number, date and time, farmer or buyer details, applicable product details, transaction total, amount paid or received, outstanding balance and payment status. Preserve historical document information across later edits to branding, contacts, products or prices. Support manual WhatsApp Click to Chat with a branded message and a secure receipt link subject to the original security requirements.

## Technology

| Layer | Required stack |
| --- | --- |
| Frontend | React.js, Vite, TypeScript, mobile-first Tailwind CSS, shadcn/ui, React Router and Lucide React |
| Backend | Node.js, Express.js, TypeScript, Prisma ORM and a REST API |
| Database, identity and files | PostgreSQL hosted on Supabase, Supabase Auth and Supabase Storage |
| Documents and sharing | PDFKit and WhatsApp Click to Chat |

Retain Vite as the application framework tooling. Keep dependencies and architecture proportionate to one owner operating a small agricultural collection centre in Sri Lanka.

## Release acceptance

- Inspect the existing codebase and original requirements before implementation. Exercise real workflows against persisted data and preserve previously implemented functionality.
- Test all public pages and owner workflows at **320, 360, 375, 390, 414, 768, 1024, 1280, 1440 and 1920 CSS pixels**. Cover Android phones, iPhones, tablets, laptops and desktops, including portrait and landscape layouts where applicable.
- Check long product names and large monetary values. Verify the page has no unintended horizontal scrolling, overlap, clipped controls or unreadable text. Verify navigation, typography, images, dialogs and any existing charts adapt to available space.
- Verify labelled controls, visible keyboard focus, accessible contrast, reduced-motion support and approximately 44 × 44 CSS pixel touch targets where practical. Check keyboard access through the menu, transaction selectors, dialogs and confirmation.
- Exercise category and variety images independently, public price visibility, search and filtering, owner branding changes, all three payment modes, duplicate-submit prevention and historical receipt fidelity. Verify PDF downloads, printing and manual WhatsApp links.
- Run linting, type checking, tests and production builds. Verify functionality, accessibility, responsive behaviour and performance. Fix discovered defects and record any remaining verification gaps.
