// Isolated provider contract fixture used only by the Playwright test server.
import express from "express";
import assert from "node:assert/strict";
import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
export async function startIdentity(pg, stopDatabase) {
  const conn = pg.getPgClient("postgres", "127.0.0.1");
  await conn.connect();
  await conn.query(
    "CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text UNIQUE,email_confirmed_at timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb); CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,aal text,factor_id uuid); CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid,status text,friendly_name text,secret text)",
  );
  await conn.query(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text primary key,name text,public boolean);
    CREATE TABLE storage.objects(bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT ON storage.objects TO authenticated;
    CREATE POLICY fixture_catalogue ON storage.objects FOR SELECT TO authenticated USING(true);`);
  const owner = randomUUID(),
    factor = randomUUID(),
    service = randomBytes(24).toString("hex"),
    url = "http://127.0.0.1:4175";
  Object.assign(process.env, {
    SUPABASE_URL: url,
    SUPABASE_ANON_KEY: "fixture-public",
    SUPABASE_SERVICE_ROLE_KEY: service,
    OWNER_USER_ID: owner,
    OWNER_MFA_FACTOR_ID: factor,
    BANK_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    APP_ORIGIN: "http://127.0.0.1:4174",
  });
  const users = new Map(),
    tokens = new Map(),
    challenges = new Map(),
    mail = new Map(),
    files = new Map();
  const publicUser = (u) => ({
    id: u.id,
    email: u.email,
    app_metadata: u.app_metadata,
    user_metadata: u.user_metadata,
    email_confirmed_at: u.verified ? new Date().toISOString() : null,
    factors:
      u.id === owner
        ? [{ id: factor, factor_type: "totp", status: "verified" }]
        : [],
    aud: "authenticated",
    created_at: new Date().toISOString(),
  });
  async function add(d, id = randomUUID()) {
    const salt = randomBytes(16),
      u = {
        ...d,
        id,
        salt,
        hash: scryptSync(d.password, salt, 32),
        verified: !!d.email_confirm,
      };
    delete u.password;
    await conn.query("INSERT INTO auth.users VALUES($1,$2,$3,$4,$5)", [
      id,
      u.email,
      u.verified ? new Date() : null,
      u.app_metadata,
      u.user_metadata,
    ]);
    users.set(u.email, u);
    return u;
  }
  const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  async function session(u, aal = "aal1", sid = randomUUID(), age = 0) {
    const now = Math.floor(Date.now() / 1000),
      claims = {
        sub: u.id,
        session_id: sid,
        aal,
        exp: now + 3600,
        iat: now,
        amr: [
          {
            method: aal === "aal2" ? "totp" : "password",
            timestamp: now - age,
          },
        ],
      };
    const token =
      encode({ alg: "HS256", typ: "JWT" }) +
      "." +
      encode(claims) +
      "." +
      randomBytes(24).toString("base64url");
    await conn.query(
      "INSERT INTO auth.sessions VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET aal=excluded.aal,factor_id=excluded.factor_id",
      [sid, u.id, aal, aal === "aal2" ? factor : null],
    );
    tokens.set(token, { u, sid });
    return {
      access_token: token,
      refresh_token: randomUUID(),
      expires_in: 3600,
      expires_at: now + 3600,
      token_type: "bearer",
      user: publicUser(u),
    };
  }
  const app = express();
  app.use((req, res, next) => {
    res.set({
      "Access-Control-Allow-Origin": "http://127.0.0.1:4174",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
  app.use(express.json());
  const auth = (req) => tokens.get(req.headers.authorization?.slice(7));
  app.post("/auth/v1/admin/users", async (req, res) => {
    if (req.headers.apikey !== service) return res.sendStatus(403);
    try {
      res.json(publicUser(await add(req.body)));
    } catch {
      res.status(422).json({ message: "Duplicate identity" });
    }
  });
  app.post("/auth/v1/token", async (req, res) => {
    const u = users.get(req.body.email);
    if (
      !u?.verified ||
      !timingSafeEqual(u.hash, scryptSync(req.body.password, u.salt, 32))
    )
      return res.status(400).json({ message: "Invalid login" });
    res.json(await session(u));
  });
  app.get("/auth/v1/user", (req, res) => {
    const s = auth(req);
    if (!s) return res.sendStatus(401);
    res.json(publicUser(s.u));
  });
  app.post("/auth/v1/factors/:factor/challenge", (req, res) => {
    const s = auth(req);
    if (s?.u.id !== owner || req.params.factor !== factor)
      return res.sendStatus(403);
    const id = randomUUID();
    challenges.set(id, s.sid);
    res.json({ id, expires_at: Date.now() / 1000 + 60 });
  });
  app.post("/auth/v1/factors/:factor/verify", async (req, res) => {
    const s = auth(req);
    if (
      s?.u.id !== owner ||
      req.params.factor !== factor ||
      challenges.get(req.body.challenge_id) !== s.sid ||
      req.body.code !== process.env.TEST_OWNER_CODE
    )
      return res.status(403).json({ message: "Invalid verification" });
    challenges.delete(req.body.challenge_id);
    res.json(await session(s.u, "aal2", s.sid));
  });
  for (const route of ["otp", "recover"])
    app.post("/auth/v1/" + route, (req, res) => {
      if (users.has(req.body.email))
        mail.set(req.body.email, { code: randomUUID(), route });
      res.json({});
    });
  app.post("/auth/v1/logout", async (req, res) => {
    const s = auth(req);
    if (s) await conn.query("DELETE FROM auth.sessions WHERE id=$1", [s.sid]);
    res.sendStatus(204);
  });
  app.put("/auth/v1/user", async (req, res) => {
    const s = auth(req);
    if (!s) return res.sendStatus(401);
    if (req.body.password)
      s.u.hash = scryptSync(req.body.password, s.u.salt, 32);
    if (req.body.email)
      mail.set(req.body.email, {
        code: randomUUID(),
        route: "email",
        previous: s.u.email,
      });
    res.json(publicUser(s.u));
  });
  app.post("/test/finish", async (req, res) => {
    if (req.headers["x-fixture-key"] !== process.env.TEST_FIXTURE_KEY)
      return res.sendStatus(403);
    const { db } = await import("../build/backend/db.js");
    await db.$disconnect();
    await conn.end();
    await stopDatabase();
    res.sendStatus(204);
  });
  app.post("/test/aged-session", async (req, res) => {
    const s = auth(req);
    if (!s || req.headers["x-fixture-key"] !== process.env.TEST_FIXTURE_KEY)
      return res.sendStatus(403);
    res.json(await session(s.u, "aal1", randomUUID(), 600));
  });
  app.post("/test/mail", async (req, res) => {
    if (req.headers["x-fixture-key"] !== process.env.TEST_FIXTURE_KEY)
      return res.sendStatus(403);
    const email = req.body.email,
      m = mail.get(email);
    if (!m) return res.sendStatus(404);
    mail.delete(email);
    const u = users.get(m.previous || email);
    if (m.previous) {
      users.delete(u.email);
      u.email = email;
      users.set(email, u);
    }
    u.verified = true;
    await conn.query(
      "UPDATE auth.users SET email_confirmed_at=now(),email=$2 WHERE id=$1",
      [u.id, email],
    );
    res.json(await session(u));
  });
  app.post("/storage/v1/object/sign/:bucket/*path", (req, res) => {
    if (req.headers.apikey !== service) return res.sendStatus(403);
    res.json({
      signedURL:
        "/object/sign/" +
        req.params.bucket +
        "/" +
        req.params.path.join("/") +
        "?token=fixture",
    });
  });
  app.post(
    "/storage/v1/object/:bucket/*path",
    express.raw({ type: () => true, limit: "7mb" }),
    (req, res) => {
      if (req.headers.apikey !== service) return res.sendStatus(403);
      files.set(req.path, req.body);
      res.json({ Key: req.path });
    },
  );
  app.delete("/storage/v1/object/:bucket", (req, res) => {
    if (req.headers.apikey !== service) return res.sendStatus(403);
    res.json([]);
  });
  await new Promise((resolve) => app.listen(4175, "127.0.0.1", resolve));
  return async () => {
    await add(
      {
        email: "owner@example.test",
        password: process.env.TEST_OWNER_PASSWORD,
        email_confirm: true,
        user_metadata: { name: "Test owner", username: "owner" },
        app_metadata: { portal_role: "ADMIN" },
      },
      owner,
    );
    const factorInsert =
      "INSERT INTO auth.mfa_factors(id,user_id,status,friendly_name,secret) VALUES($1,$2,$3,$4,$5)";
    await assert.rejects(
      conn.query(factorInsert, [
        factor,
        owner,
        "unverified",
        "unapproved",
        "fixture",
      ]),
      /Trusted owner enrollment required/,
    );
    const grant = randomBytes(24).toString("hex");
    await conn.query(
      `INSERT INTO "OwnerEnrollment"("ownerId",digest,expires) VALUES($1,encode(sha256(convert_to($2,'UTF8')),'hex'),now()+interval '1 minute')`,
      [owner, grant],
    );
    await conn.query(factorInsert, [
      factor,
      owner,
      "unverified",
      grant,
      "fixture",
    ]);
    await conn.query(
      "UPDATE auth.mfa_factors SET status='verified' WHERE id=$1",
      [factor],
    );
    await assert.rejects(
      conn.query("DELETE FROM auth.mfa_factors WHERE id=$1", [factor]),
      /Trusted MFA recovery required/,
    );
    await conn.query(
      "INSERT INTO storage.objects VALUES('customer-avatars'),('brand-images')",
    );
    await conn.query("BEGIN");
    try {
      await conn.query("SET LOCAL ROLE authenticated");
      assert.deepEqual(
        (await conn.query("SELECT bucket_id FROM storage.objects")).rows,
        [{ bucket_id: "brand-images" }],
      );
      assert.equal(
        (
          await conn.query(
            `SELECT has_table_privilege(current_user,'public."BankAccount"','select') AS allowed`,
          )
        ).rows[0].allowed,
        false,
      );
    } finally {
      await conn.query("ROLLBACK");
    }
  };
}
