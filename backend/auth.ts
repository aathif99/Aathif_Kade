import { createClient } from "@supabase/supabase-js";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db } from "./db.js";
import { Problem } from "./accounting.js";
import { roles, normal } from "../shared/portal.js";
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{2,39}$/);
export const name = z.string().trim().min(1).max(120);
export const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d ()-]{7,25}$/)
  .refine((v) => v.replace(/\D/g, "").length >= 7, "Enter a mobile number.");
const email = z.string().trim().email().max(254).transform(normal);
const pass = z.string().min(10).max(128);
export const registration = z
  .strictObject({
    name,
    username,
    email,
    phone,
    role: z.enum(roles),
    company: z.string().trim().max(120).default(""),
    password: pass,
    confirmPassword: pass,
    privacy: z.literal(true),
  })
  .refine((v) => v.password === v.confirmPassword, "Passwords must match.")
  .refine(
    (v) => v.role === "WHOLESALE_BUYER" || !v.company,
    "Company name is for wholesale buyers.",
  );
const env = process.env;
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};
export function provider(privileged = false) {
  if (
    !env.SUPABASE_URL ||
    !env.SUPABASE_ANON_KEY ||
    !env.SUPABASE_SERVICE_ROLE_KEY
  )
    throw new Problem(
      "Account services require a configured Supabase project.",
      503,
    );
  return createClient(
    env.SUPABASE_URL,
    privileged ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY,
    options,
  );
}
export const limiter = (limit: number, windowMs: number) =>
  rateLimit({
    limit,
    windowMs,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Try again later." },
  });
export const limitAuth = limiter(25, 15 * 60 * 1000);
export function guard(admin: boolean): RequestHandler {
  return async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw new Problem("Sign in to continue.", 401);
    const { data, error } = await provider(true).auth.getUser(token);
    if (error || !data.user)
      throw new Problem("Your session expired. Sign in again.", 401);
    const u = data.user,
      p = await db.profile.findUnique({ where: { id: u.id } });
    if (
      !p ||
      !p.active ||
      !u.email_confirmed_at ||
      !p.verified ||
      p.role !== u.app_metadata.portal_role
    )
      throw new Problem("This account cannot access this page.", 403);
    // getUser verifies this exact token with Supabase before claims are inspected.
    const claims = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
    if (!z.uuid().safeParse(claims.session_id).success)
      throw new Problem("Invalid session.", 401);
    const sessions = await db.$queryRaw<
      { factor: string | null; aal: string | null }[]
    >`SELECT factor_id::text AS factor, aal::text AS aal FROM auth.sessions WHERE id=${claims.session_id}::uuid AND user_id=${u.id}::uuid`;
    if (!sessions.length) throw new Problem("Sign in again.", 401);
    if (admin) {
      if (
        p.role !== "ADMIN" ||
        p.id !== env.OWNER_USER_ID ||
        !env.OWNER_MFA_FACTOR_ID ||
        claims.aal !== "aal2" ||
        sessions[0].aal !== "aal2" ||
        sessions[0].factor !== env.OWNER_MFA_FACTOR_ID ||
        !u.factors?.some(
          (f) =>
            f.id === env.OWNER_MFA_FACTOR_ID &&
            f.factor_type === "totp" &&
            f.status === "verified",
        )
      )
        throw new Problem("Authorized owner MFA is required.", 403);
    } else if (
      !(claims.amr || []).some(
        (m: { method: string }) => m.method === "password",
      )
    )
      throw new Problem("Sign in with your email and password.", 403);
    else if (p.role === "ADMIN")
      throw new Problem("Customer access required.", 403);
    res.locals.profile = p;
    res.locals.recent = (claims.amr || []).some(
      (m: { method: string; timestamp: number }) =>
        (admin ? m.method === "totp" : m.method === "password") &&
        m.timestamp * 1000 > Date.now() - 300000 &&
        m.timestamp * 1000 <= Date.now() + 5000,
    );
    next();
  };
}
export const recent: RequestHandler = (_req, res, next) => {
  if (!res.locals.recent)
    throw new Problem(
      "Sign in again to continue with this sensitive action.",
      403,
    );
  next();
};
export const authRoutes = Router();
authRoutes.use("/login", limitAuth);
for (const path of ["/register", "/verification", "/forgot-password"])
  authRoutes.use(path, limiter(12, 15 * 60 * 1000));
const origin = () => {
  if (!env.APP_ORIGIN)
    throw new Problem("The account email redirect is not configured.", 503);
  return new URL(env.APP_ORIGIN).origin;
};
authRoutes.post("/register", async (req, res) => {
  const v = registration.parse(req.body),
    redirect = origin(),
    auth = provider(true);
  if (
    !env.OWNER_USER_ID ||
    !(await db.profile.count({
      where: { id: env.OWNER_USER_ID, role: "ADMIN" },
    }))
  )
    throw new Problem(
      "Registration will open after the business owner is configured.",
      503,
    );
  const { data, error } = await auth.auth.admin.createUser({
    email: v.email,
    password: v.password,
    email_confirm: false,
    app_metadata: { portal_role: v.role },
    user_metadata: {
      username: v.username,
      name: v.name,
      phone: v.phone,
      company: v.company,
    },
  });
  if (data.user) {
    const sent = await provider().auth.signInWithOtp({
      email: v.email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirect + "/login",
      },
    });
    if (sent.error) console.error("Verification email delivery failed");
  } else if (
    error &&
    error.status &&
    error.status >= 500 &&
    error.code !== "unexpected_failure"
  )
    throw new Problem("Registration service unavailable.", 503);
  res.status(202).json({
    message:
      "If the registration can be completed, check your email for a verification link.",
  });
});
authRoutes.post("/verification", async (req, res) => {
  const v = z.strictObject({ email }).parse(req.body);
  await provider().auth.signInWithOtp({
    email: v.email,
    options: { shouldCreateUser: false, emailRedirectTo: origin() + "/login" },
  });
  res.json({ message: "Check your email if the account is eligible." });
});
authRoutes.post("/forgot-password", async (req, res) => {
  const v = z.strictObject({ email }).parse(req.body);
  await provider().auth.resetPasswordForEmail(v.email, {
    redirectTo: origin() + "/reset-password",
  });
  res.json({
    message: "If the account exists, a recovery email will arrive shortly.",
  });
});
authRoutes.post("/login", async (req, res) => {
  const v = z
    .strictObject({
      email,
      password: z.string().min(1).max(256),
      area: z.enum(["customer", "owner"]),
    })
    .parse(req.body);
  const { data, error } = await provider().auth.signInWithPassword({
    email: v.email,
    password: v.password,
  });
  const p =
    data.user && (await db.profile.findUnique({ where: { id: data.user.id } }));
  const owner = v.area === "owner";
  if (
    error ||
    !p?.active ||
    !p.verified ||
    !data.user?.email_confirmed_at ||
    !data.session ||
    data.user.app_metadata.portal_role !== p.role ||
    (owner
      ? p.id !== env.OWNER_USER_ID ||
        p.role !== "ADMIN" ||
        !env.OWNER_MFA_FACTOR_ID
      : p.role === "ADMIN")
  ) {
    if (owner)
      await db.securityAudit.create({
        data: {
          actor: "anonymous",
          subject: "owner",
          event: "owner.signin.denied",
        },
      });
    throw new Problem("Unable to sign in with these details.", 401);
  }
  if (owner)
    await db.securityAudit.create({
      data: { actor: p.id, subject: p.id, event: "owner.password.verified" },
    });
  res.json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    factor: owner ? env.OWNER_MFA_FACTOR_ID : undefined,
  });
});
