# Customer and owner portal

## Deployment order

1. Back up the current PostgreSQL database and Storage buckets through your Supabase project. Keep the original database URL. Run `npm ci`, `npm run db:generate`, `npm run db:migrate` and `npm run build`. The three December 9 migrations add portal tables, constraints, indexes, grants and triggers. They leave the trading tables and recorded transactions in place. Use the Supabase database that owns the Auth users. A standalone PostgreSQL database supports the public catalogue but has no Supabase identity service.
2. Set `APP_ORIGIN` to the exact HTTPS origin without a trailing slash. Set the matching Supabase Site URL and allow the origin’s `/login` and `/reset-password` redirect URLs. Serve the UI and API on that origin. Only expose HTTPS through your reverse proxy. If deployed behind a trusted proxy, configure `TRUSTED_PROXY_ADDRESS` with its actual address or network so IP rate limiting distinguishes clients. Restrict direct access to the origin server.
3. Enable email/password Auth, email confirmation, secure email change (old and new email confirmations), password recovery and TOTP enrollment/verification. Disable anonymous sign-in, public Auth signups and unused sign-in providers. Registration goes through Express and the server-only Supabase administration API. Configure Auth SMTP, password and email rate limits, allowed redirects and email templates. Test verification and recovery with the actual sending domain.
4. Configure `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. The server database connection needs access to the application tables and read access to the session identity, owner factor and assurance columns in `auth.sessions`. Migrations require privileges for their Auth triggers and Storage policy. Keep privileged credentials on the server. Use a dedicated Supabase project for this application because the signup trigger governs account creation across the project.
5. Generate 32 cryptographically random bytes, base64 encode them, and set `BANK_ENCRYPTION_KEY` in server secret storage. Back up the key separately from database backups. Keep the same key across restarts and instances. Key replacement requires a controlled decrypt/re-encrypt migration before retiring the old key. Bank writes and full-number views fail closed if the key is unavailable.
6. Set up the owner below, then start the server. A new owner and customer profiles are independent from farmer/buyer contacts. The owner manually confirms identity and links matching records. Account deactivation immediately blocks API reads and writes on the next request, including requests using existing sessions.

## Private owner sign-in and enrollment

Use a private operator terminal on a trusted device. After migrating, set `OWNER_EMAIL` and `OWNER_SETUP_PASSWORD` in that terminal using your secret manager. For an existing owner, supply the exact immutable `OWNER_USER_ID` and that user's existing password. For first-time provisioning with no existing owner, omit the ID and supply a strong new password. Optionally set a normalized `OWNER_USERNAME`. Run:

```sh
node backend/scripts/provision-owner.mjs
```

The script checks for an existing owner and sets the trusted Auth app metadata and database role. It will not promote a registered customer. For a new authenticator it issues a short-lived, single-use enrollment grant and displays the setup key privately. Add it to the owner's authenticator, enter a current code and save the resulting `OWNER_USER_ID` and `OWNER_MFA_FACTOR_ID` in the server environment. For a preexisting verified authenticator, confirm its ownership before pinning its ID. Remove the temporary setup password from the environment and close the operator terminal. Keep the TOTP seed and any authenticator backups private.

Open `/admin/login` directly. Existing `/owner/*` pages and `/api/owner/*` business endpoints still work after authentication. Protected admin APIs require an active, verified ADMIN profile, the configured owner UUID, trusted Auth app metadata, a verified pinned TOTP factor and an AAL2 token backed by a live AAL2 session for that factor. Owner sessions cannot enter the customer portal.

**Lost authenticator.** Verify the owner's identity through a trusted offline process and take the admin application out of service. Change the owner's password through trusted Supabase administration if compromise is suspected. An authorized PostgreSQL operator can perform the following transaction in a private SQL session as `postgres`. Substitute the verified UUIDs after checking the affected account and factor. Never run this during routine sign-in.

```sql
BEGIN;
SET LOCAL spices.mfa_recovery = 'allowed';
DELETE FROM auth.sessions WHERE user_id = '<verified-owner-uuid>'::uuid;
DELETE FROM auth.mfa_factors WHERE user_id = '<verified-owner-uuid>'::uuid AND id = '<lost-factor-uuid>'::uuid;
INSERT INTO public."SecurityAudit" (actor,subject,event)
VALUES ('trusted-operator','<verified-owner-uuid>','owner.mfa.recovery');
COMMIT;
```

Repeat trusted enrollment for the same owner UUID, replace the pinned factor ID, then test MFA before restoring application access. Keep the singleton owner row and business records throughout recovery.

## Customer accounts and privacy

Use `/register` for a farmer/supplier or wholesale buyer. Registration normalizes email and username and reserves them through database constraints. The Auth creation trigger reads the final trusted role at commit and creates the profile and owner notification atomically. Confirmation email is requested for the existing, unconfirmed Auth identity. Customers sign in at `/login` with a password after verifying their email. Password recovery uses Supabase email. Confirmed email changes synchronize the profile in PostgreSQL. Registration and recovery responses are deliberately generic.

The customer portal exposes the current customer's profile, optional bank details, inquiries and notifications. Sensitive bank operations require recent password authentication for customers or recent TOTP authentication for the owner. Full account numbers are bound to their owner with AES-256-GCM. Normal responses contain only the final four digits. The owner should confirm each changed set of details through a trusted contact and record that confirmation before manual payment. A subsequent edit clears confirmation. Bank data is excluded from public responses, email content and the original trading JSON export. The full database requires its own encrypted operational backup.

The migrations create a private `customer-avatars` bucket on Supabase and install a restrictive policy for browser roles, including projects with broader permissive Storage policies. Keep it private. The backend validates image contents, converts to WebP and issues two-minute signed reads only after a profile ownership or owner check. Original public catalogue images stay in their existing bucket.

Customers can request account closure or data removal through a General Inquiry or the business contact page. The owner reviews the request, deactivates access and handles retention or removal according to the applicable business obligations. The app records sensitive actions and keeps existing trading documents intact.

## Optional notification email

Database notifications work without an email service. For optional delivery set `RESEND_API_KEY` and `NOTIFICATION_EMAIL_FROM` for a verified sender in Resend. The server checks recent undelivered notifications once a minute and uses an idempotency key per notification. The message directs the recipient to their usual sign-in page. It contains no bank details, inquiry text or private admin URL. Authentication and recovery email continue through Supabase.

## Verification before rollout

The final local run passed linting, TypeScript checking, the production build, eight unit/integration checks and all six browser tests. The disposable database also exercised the owner enrollment grant, verified-factor removal protection and restrictive avatar policy. The responsive suite checked the public and administrative pages at ten widths from 320 to 1920 CSS pixels. The shared customer portal was checked at 320, 768, 1280 and 1920 pixels. The existing local catalogue remained available after applying all three migrations.

### Changed files

- Existing application files updated: `frontend/src/main.tsx`, `frontend/src/api.ts`, `frontend/src/public.tsx`, `frontend/src/owner.tsx`, `backend/index.ts` and `backend/prisma/schema.prisma`.
- New frontend files: `frontend/src/auth-pages.tsx`, `frontend/src/account-nav.tsx`, `frontend/src/customer.tsx`, `frontend/src/admin-customers.tsx`, `frontend/src/portal-threads.tsx`, `frontend/src/portal-ui.tsx` and `frontend/src/portal.css`.
- New backend and shared files: `backend/auth.ts`, `backend/portal.ts`, `backend/bank-crypto.ts`, `backend/image.ts`, `backend/notification-email.ts` and `shared/portal.ts`.
- New operational files: `backend/scripts/provision-owner.mjs` and this setup guide. Existing configuration updates are in `.env.example`, `README.md`, `package.json` and `package-lock.json`.
- New verification files: `tests/portal-security.test.ts`, `tests/browser/customer.spec.ts`, `tests/browser/signin.ts`, `tests/identity-fixture.mjs` and `tests/browser-teardown.ts`. Existing browser configuration, test server, accounting cleanup and trading browser tests were updated for the MFA flow and disposable database lifecycle.
- Additive migrations: `202612090001_customer_portal` creates the portal records, `202612090002_customer_access` adds authorization constraints and Auth synchronization, and `202612090003_owner_factor` protects authenticator enrollment and private images and tracks optional email delivery.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:browser`. The browser suite creates a fresh PostgreSQL cluster and a loopback-only Auth/Storage contract fixture. The fixture and its credentials live outside the production application. Exercise hosted email delivery, verified email changes, owner TOTP with a physical authenticator, trusted recovery, signed Storage URLs, optional email delivery and real mobile devices in your configured development project before live use.

Supabase setup references are available in the [MFA guide](https://supabase.com/docs/guides/auth/auth-mfa) and [user data guide](https://supabase.com/docs/guides/auth/managing-user-data).

