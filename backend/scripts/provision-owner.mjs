import "dotenv/config";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";
import { createInterface } from "node:readline/promises";
const env = process.env;
if (
  !env.OWNER_EMAIL ||
  !env.OWNER_SETUP_PASSWORD ||
  !env.SUPABASE_URL ||
  !env.SUPABASE_SERVICE_ROLE_KEY ||
  !env.SUPABASE_ANON_KEY
)
  throw Error("Supply the trusted owner setup environment first.");
const auth = { auth: { autoRefreshToken: false, persistSession: false } },
  service = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, auth),
  client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, auth),
  db = new PrismaClient();
const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
});
try {
  const existing = await db.profile.findFirst({ where: { role: "ADMIN" } });
  if (existing && existing.id !== env.OWNER_USER_ID)
    throw Error(
      "An owner already exists. Verify the existing immutable owner ID.",
    );
  const email = env.OWNER_EMAIL.trim().toLowerCase();
  let owner = env.OWNER_USER_ID;
  if (owner) {
    const { data, error } = await service.auth.admin.getUserById(owner);
    if (
      error ||
      data.user?.email?.toLowerCase() !== email ||
      !data.user.email_confirmed_at
    )
      throw Error("Existing verified owner identity does not match.");
    const role = await db.profile.findUnique({ where: { id: owner } });
    if (role && role.role !== "ADMIN")
      throw Error("Choose the dedicated business owner account.");
    const applied = await service.auth.admin.updateUserById(owner, {
      app_metadata: { ...data.user.app_metadata, portal_role: "ADMIN" },
    });
    if (applied.error) throw Error("Owner metadata could not be updated.");
    await db.$transaction([
      db.profile.upsert({
        where: { id: owner },
        update: { verified: true },
        create: {
          id: owner,
          email,
          username: env.OWNER_USERNAME || "business.owner",
          name: "Business owner",
          phone: "",
          verified: true,
          role: "ADMIN",
        },
      }),
      db.securityAudit.create({
        data: {
          actor: "trusted-operator",
          subject: owner,
          event: "owner.provisioned",
        },
      }),
    ]);
  } else {
    const { data, error } = await service.auth.admin.createUser({
      email,
      password: env.OWNER_SETUP_PASSWORD,
      email_confirm: true,
      app_metadata: { portal_role: "ADMIN" },
      user_metadata: {
        username: env.OWNER_USERNAME || "business.owner",
        name: "Business owner",
        phone: "",
      },
    });
    if (error || !data.user)
      throw Error(
        "Owner creation failed. Check Auth and migration configuration.",
      );
    owner = data.user.id;
  }
  console.log("OWNER_USER_ID=" + owner);
  const login = await client.auth.signInWithPassword({
    email,
    password: env.OWNER_SETUP_PASSWORD,
  });
  if (login.error || login.data.user?.id !== owner)
    throw Error("Owner password verification failed.");
  const factors = await client.auth.mfa.listFactors();
  if (factors.error) throw Error("Unable to list authenticators.");
  if (factors.data.totp.length) {
    console.log("OWNER_MFA_FACTOR_ID=" + factors.data.totp[0].id);
  } else {
    const grant = randomBytes(24).toString("hex");
    const digest = createHash("sha256").update(grant).digest("hex");
    await db.$executeRaw`INSERT INTO "OwnerEnrollment"("ownerId",digest,expires) VALUES(${owner},${digest},now()+interval '5 minutes') ON CONFLICT("ownerId") DO UPDATE SET digest=excluded.digest,expires=excluded.expires`;
    const e = await client.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: grant,
    });
    if (e.error) throw Error("Authenticator enrollment failed.");
    console.log(
      "Enter this setup key into the owner authenticator on a private device:",
      e.data.totp.secret,
    );
    const code = await terminal.question(
      "Enter the current authenticator code: ",
    );
    const result = await client.auth.mfa.challengeAndVerify({
      factorId: e.data.id,
      code: code.trim(),
    });
    if (result.error) throw Error("Authenticator verification failed.");
    console.log("OWNER_MFA_FACTOR_ID=" + e.data.id);
  }
} finally {
  terminal.close();
  await client.auth.signOut();
  await db.$disconnect();
}
