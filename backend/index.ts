import sharp from "sharp";
import { startNotificationEmail } from "./notification-email.js";
import "dotenv/config";
import express from "express";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { imageSource } from "./image.js";
import { authRoutes, guard, limiter } from "./auth.js";
import { account, admin } from "./portal.js";
import { z, ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "./db.js";
import { transaction, record, Problem } from "./accounting.js";
import { sendDocument } from "./pdf.js";
import { type Entry } from "../shared/types.js";

const app = express(),
  env = process.env;
if (
  env.NODE_ENV === "production" &&
  (!env.APP_ORIGIN || new URL(env.APP_ORIGIN).protocol !== "https:")
)
  throw Error("Set APP_ORIGIN to the public HTTPS origin.");
if (env.TRUSTED_PROXY_ADDRESS)
  app.set("trust proxy", env.TRUSTED_PROXY_ADDRESS);
const local = env.LOCAL_DEMO === "1" && env.NODE_ENV !== "production";
if (
  local &&
  !["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL!).hostname)
)
  throw Error("Practice mode requires local PostgreSQL");
const supa = local
  ? null
  : createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
if (!local && (!env.OWNER_USER_ID || !env.SUPABASE_ANON_KEY))
  throw Error("Set the owner ID and Supabase configuration.");

const mediaDirectory = env.MEDIA_DIRECTORY || ".local/media";
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  });
  if (req.path.startsWith("/api")) res.set("Cache-Control", "no-store");
  if (env.NODE_ENV === "production")
    res.set("Strict-Transport-Security", "max-age=31536000");
  if (
    local &&
    (!["127.0.0.1", "localhost", "[::1]"].includes(req.hostname) ||
      (req.headers.origin &&
        !["127.0.0.1", "localhost", "[::1]"].includes(
          new URL(req.headers.origin).hostname,
        )))
  )
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: "256kb" }));
app.use("/api", limiter(1200, 60000));
app.use((req, res, next) => {
  if (
    /^\/(account|owner|admin|login|register|reset-password|forgot-password)(\/|$)/.test(
      req.path,
    )
  )
    res.set("X-Robots-Tag", "noindex, nofollow");
  if (
    env.NODE_ENV === "production" &&
    req.headers.origin &&
    req.headers.origin !== env.APP_ORIGIN
  )
    return res.sendStatus(403);
  next();
});
app.use("/api/public", authRoutes);
app.use("/api/account", account);
app.use("/api/admin", admin);
const identity = () =>
  db.settings.findUniqueOrThrow({
    where: { id: 1 },
    omit: { logoPrint: true, id: true },
  });
app.get("/api/public", async (_req, res) => {
  const [brand, categories, rows] = await Promise.all([
    identity(),
    db.category.findMany({ orderBy: { name: "asc" } }),
    db.product.findMany({
      select: {
        id: true,
        categoryId: true,
        name: true,
        unit: true,
        image: true,
        buy: true,
        visible: true,
        priceUpdated: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);
  res.json({
    brand,
    categories,
    products: rows.map(({ visible, buy, ...p }) => ({
      ...p,
      buy: visible ? buy : null,
    })),
    demo: local,
    auth: !env.SUPABASE_URL
      ? null
      : { url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY },
  });
});

app.get("/api/receipt/:share", async (req, res) => {
  const row = await db.entry.findUnique({ where: { share: req.params.share } });
  if (!row) throw new Problem("Receipt unavailable.", 404);
  sendDocument(res, row as unknown as Entry);
});
app.use("/api/owner", guard(true));
const readState = async () => {
  const [brand, categories, products, contacts, entries] =
    await db.$transaction(
      [
        identity(),
        db.category.findMany({ orderBy: { name: "asc" } }),
        db.product.findMany({ orderBy: { name: "asc" } }),
        db.contact.findMany({ orderBy: { name: "asc" } }),
        db.$queryRaw`
      SELECT number, created, kind, share, "contactId", total, paid, credit, cash, cost, note,
             snapshot #>> '{brand,name}' AS "issuedBy"
        FROM "Entry"
       ORDER BY number DESC
    `,
      ],
      { isolationLevel: "RepeatableRead" },
    );
  return { brand, categories, products, contacts, entries };
};
app.get("/api/owner/state", async (_req, res) => res.json(await readState()));
app.get("/api/owner/backup", async (_req, res) => {
  const [settings, categories, products, contacts, entries] =
    await db.$transaction(
      [
        db.settings.findMany(),
        db.category.findMany(),
        db.product.findMany(),
        db.contact.findMany(),
        db.entry.findMany(),
      ],
      { isolationLevel: "RepeatableRead" },
    );
  res.attachment("aathif-business-backup.json").json({
    version: 1,
    exported: new Date(),
    settings,
    categories,
    products,
    contacts,
    entries,
  });
});
const name = z.string().trim().min(1).max(150),
  short = z.string().trim().max(300);
const media = z
  .string()
  .max(2048)
  .refine(
    (s) =>
      !s ||
      (local
        ? s.startsWith("/demo-media/")
        : s.startsWith(
            env.SUPABASE_URL +
              "/storage/v1/object/public/" +
              (env.STORAGE_BUCKET || "brand-images") +
              "/",
          )),
    "Select an uploaded image.",
  );
const settings = z.object({
  name,
  tagline: short,
  description: z.string().trim().max(700),
  address: short,
  phone: short,
  whatsapp: short,
  hours: short,
  maps: z.union([z.literal(""), z.string().url().startsWith("https://")]),
  logo: media,
});
app.put("/api/owner/settings", async (req, res) => {
  const data = settings.parse(req.body);
  const previous = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
  let logoPrint = previous.logoPrint;
  if (data.logo !== previous.logo) {
    logoPrint = "";
    if (data.logo) {
      const key = data.logo.split("/").pop()!;
      if (!/^[a-f0-9-]+-large\.webp$/.test(key))
        throw new Problem("Invalid logo.");
      let input: Buffer;
      if (local) input=await readFile(path.join(mediaDirectory,key));
      else {
        const { data: file, error } = await supa!.storage
          .from(env.STORAGE_BUCKET || "brand-images")
          .download(key);
        if (error || !file) throw new Problem("Logo unavailable.");
        input = Buffer.from(await file.arrayBuffer());
      }
      logoPrint = (
        await sharp(input)
          .resize({ width: 160, height: 160, fit: "inside" })
          .png()
          .toBuffer()
      ).toString("base64");
    }
  }
  await db.settings.update({ where: { id: 1 }, data: { ...data, logoPrint } });
  res.json({ ok: true });
});
const category = z.object({ name, image: media });
app.post("/api/owner/categories", async (req, res) =>
  res.json(await db.category.create({ data: category.parse(req.body) })),
);
app.put("/api/owner/categories/:id", async (req, res) =>
  res.json(
    await db.category.update({
      where: { id: req.params.id },
      data: category.parse(req.body),
    }),
  ),
);
const product = z.object({
  categoryId: name,
  name,
  unit: z.string().trim().min(1).max(24),
  image: media,
  buy: z.number().int().positive().max(2147483647),
  sell: z.number().int().positive().max(2147483647),
  visible: z.boolean(),
});
app.post("/api/owner/products", async (req, res) =>
  res.json(await db.product.create({ data: product.parse(req.body) })),
);
app.put("/api/owner/products/:id", async (req, res) => {
  const data = product.parse(req.body),
    previous = await db.product.findUniqueOrThrow({
      where: { id: req.params.id },
    });
  if (
    previous.unit !== data.unit &&
    (await db.entry.count({
      where: {
        snapshot: {
          path: ["lines"],
          array_contains: [{ productId: previous.id }],
        },
      },
    }))
  )
    throw new Problem(
      "This product has trading history. Create a new product for a different unit.",
    );
  res.json(
    await db.product.update({
      where: { id: req.params.id },
      data: {
        ...data,
        ...(data.buy !== previous.buy ? { priceUpdated: new Date() } : {}),
      },
    }),
  );
});
app.post("/api/owner/contacts", async (req, res) =>
  res.json(
    await db.contact.create({
      data: z
        .object({
          name,
          role: z.enum(["farmer", "buyer"]),
          phone: short,
          address: short,
        })
        .parse(req.body),
    }),
  ),
);
app.post("/api/owner/entries", async (req, res) => {
  const result = await record(transaction.parse(req.body));
  res.json({ number: result.number, share: result.share });
});
app.post(
  "/api/owner/images",
  express.raw({
    type: ["image/jpeg", "image/png", "image/webp"],
    limit: "10mb",
  }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body))
      throw new Problem("Choose a JPEG, PNG or WebP image.");
    const source = await imageSource(req.body);
    const id = randomUUID(),
      bucket = env.STORAGE_BUCKET || "brand-images";
    let url = "";
    for (const [variant, width] of [
      ["small", 360],
      ["large", 1200],
    ] as const) {
      const key = id + "-" + variant + ".webp",
        buffer = await source
          .clone()
          .resize({
            width,
            height: width,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 79 })
          .toBuffer();
      if (local) {
        await mkdir(mediaDirectory, { recursive: true });
        await writeFile(path.join(mediaDirectory, key), buffer);
        url = "/demo-media/" + key;
      } else {
        const { error } = await supa!.storage.from(bucket).upload(key, buffer, {
          contentType: "image/webp",
          cacheControl: "31536000",
        });
        if (error) throw new Problem("Image storage unavailable.", 503);
        url = supa!.storage.from(bucket).getPublicUrl(key).data.publicUrl;
      }
    }
    res.json({ url });
  },
);
if (local) app.use("/demo-media", express.static(mediaDirectory));
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Unknown endpoint." }),
);
app.use(express.static("frontend/dist"));
app.get("/{*rest}", (_req, res) =>
  res.sendFile(path.resolve("frontend/dist/index.html")),
);
app.use(((err, req, res, next) => {
  void req;
  void next;
  const status =
    err.name === "MulterError"
      ? 400
      : err instanceof Problem
        ? err.status
        : err instanceof ZodError
          ? 400
          : err instanceof Prisma.PrismaClientKnownRequestError &&
              ["P2002", "P2003", "P2025"].includes(err.code)
            ? 409
            : err.status || 500;
  if (status >= 500)
    console.error(
      "Request failed",
      req.method,
      req.route?.path,
      err.code || err.name,
      err.meta?.code || "",
    );
  res.status(status).json({
    error:
      err instanceof Problem
        ? err.message
        : err instanceof ZodError
          ? "Check " +
            err.issues
              .map((i: any) => i.path.join(".") + " (" + i.message + ")")
              .join(", ")
          : status === 409
            ? "The record already exists or has changed."
            : status === 413
              ? "File is too large."
              : "The request could not be completed.",
  });
}) as express.ErrorRequestHandler);
await db.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
startNotificationEmail();
app.listen(
  Number(env.PORT) || 4100,
  local ? "127.0.0.1" : env.HOST || "0.0.0.0",
  () => console.log("Spices API ready on port " + (env.PORT || 4100)),
);
