import { Router, type Response, type Request } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { type Prisma, type Profile } from "@prisma/client";
import { db } from "./db.js";
import { Problem } from "./accounting.js";
import { guard, recent, name, username, phone, provider } from "./auth.js";
import { categories, roles, statuses } from "../shared/portal.js";
import { encryptNumber, decryptNumber } from "./bank-crypto.js";
import { imageSource } from "./image.js";
export const account = Router(),
  admin = Router();
account.use(guard(false));
admin.use(guard(true));
const me = (res: Response): Profile => res.locals.profile;
const q = (req: Request) =>
  z
    .object({
      page: z.coerce.number().int().min(1).max(50000).default(1),
      search: z.string().trim().max(150).default(""),
    })
    .parse(req.query);
const size = 20;
const ownerId = () => {
  if (!process.env.OWNER_USER_ID)
    throw new Problem("Owner account unavailable.", 503);
  return process.env.OWNER_USER_ID;
};
const notice = (
  recipientId: string,
  kind: string,
  title: string,
  message: string,
  target: string,
) => ({ recipientId, kind, title, message, target });
const audit = (actor: string, subject: string, event: string) => ({
  actor,
  subject,
  event,
});
const customer = async (id: string) => {
  const p = await db.profile.findFirst({
    where: { id, role: { in: [...roles] } },
  });
  if (!p) throw new Problem("Customer unavailable.", 404);
  return p;
};
const bucket = () => provider(true).storage.from("customer-avatars");
async function avatar(p: Profile) {
  if (!p.avatar) return "";
  const { data, error } = await bucket().createSignedUrl(p.avatar, 120);
  if (error) return "";
  return data.signedUrl;
}
async function view(p: Profile) {
  return { ...p, avatar: await avatar(p) };
}
account.get("/profile", async (_r, res) => res.json(await view(me(res))));
account.put("/profile", async (req, res) => {
  const p = me(res),
    v = z
      .strictObject({
        name,
        username,
        phone,
        address: z.string().trim().max(300),
        city: z.string().trim().max(120),
        company: z.string().trim().max(120),
      })
      .parse(req.body);
  if (p.role !== "WHOLESALE_BUYER" && v.company)
    throw new Problem("Company details apply to wholesale buyers.");
  await db.profile.update({ where: { id: p.id }, data: v });
  res.json({ ok: true });
});
account.post("/profile/email", recent, async (req, res) => {
  const email = z.email().max(254).parse(req.body.email).toLowerCase();
  // Use the user's bearer token for a normal, confirmation-required Auth email update.
  const resp = await fetch(process.env.SUPABASE_URL + "/auth/v1/user", {
    method: "PUT",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      Authorization: req.headers.authorization!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email }),
  });
  if (!resp.ok && resp.status >= 500)
    throw new Problem("Email service unavailable.", 503);
  res.json({
    message:
      "Check your email to confirm the change if the address is eligible.",
  });
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
});
async function changeAvatar(p: Profile, next: string) {
  const result = await db.profile.updateMany({
    where: { id: p.id, avatar: p.avatar },
    data: { avatar: next },
  });
  if (!result.count) {
    if (next) await bucket().remove([next]);
    throw new Problem("The picture changed. Refresh and try again.", 409);
  }
  if (p.avatar) await bucket().remove([p.avatar]);
}
account.post("/profile/avatar", upload.single("photo"), async (req, res) => {
  if (!req.file) throw new Problem("Choose a photograph.");
  const p = me(res),
    source = await imageSource(req.file.buffer),
    bytes = await source
      .resize(360, 360, { fit: "cover" })
      .webp({ quality: 78 })
      .toBuffer();
  const key = p.id + "/" + randomUUID() + ".webp",
    result = await bucket().upload(key, bytes, {
      contentType: "image/webp",
      upsert: false,
    });
  if (result.error)
    throw new Problem("Private image storage unavailable.", 503);
  await changeAvatar(p, key);
  res.json({ ok: true });
});
account.delete("/profile/avatar", async (_req, res) => {
  await changeAvatar(me(res), "");
  res.json({ ok: true });
});
const bankFields = z.strictObject({
  holder: name,
  bank: name,
  branch: name,
  number: z.string().regex(/^\d{4,34}$/),
});
const bankSelect = {
  holder: true,
  bank: true,
  branch: true,
  lastFour: true,
  confirmedAt: true,
  updated: true,
} as const;
async function bankView(userId: string) {
  return db.bankAccount.findUnique({ where: { userId }, select: bankSelect });
}
async function reveal(actor: string, userId: string) {
  return db.$transaction(async (tx) => {
    const row = await tx.bankAccount.findUnique({ where: { userId } });
    if (!row) throw new Problem("No bank details saved.", 404);
    const number = decryptNumber(row.cipher, userId);
    await tx.securityAudit.create({
      data: audit(actor, userId, "bank.viewed"),
    });
    return { number };
  });
}
account.get("/bank", async (_req, res) => res.json(await bankView(me(res).id)));
account.post("/bank/reveal", recent, async (_req, res) =>
  res.json(await reveal(me(res).id, me(res).id)),
);
account.put("/bank", recent, async (req, res) => {
  const id = me(res).id,
    { number, ...v } = bankFields.parse(req.body);
  const data = {
    ...v,
    cipher: encryptNumber(number, id),
    lastFour: number.slice(-4),
    confirmedAt: null,
  };
  await db.$transaction([
    db.bankAccount.upsert({
      where: { userId: id },
      create: { userId: id, ...data },
      update: data,
    }),
    db.securityAudit.create({ data: audit(id, id, "bank.updated") }),
    db.notification.create({
      data: notice(
        id,
        "bank",
        "Bank details updated",
        "Review this change in your account.",
        "/account/bank-details",
      ),
    }),
  ]);
  res.json({ ok: true });
});
account.delete("/bank", recent, async (_req, res) => {
  const id = me(res).id;
  await db.$transaction([
    db.bankAccount.delete({ where: { userId: id } }),
    db.securityAudit.create({ data: audit(id, id, "bank.removed") }),
    db.notification.create({
      data: notice(
        id,
        "bank",
        "Bank details removed",
        "Your saved bank information was removed.",
        "/account/bank-details",
      ),
    }),
  ]);
  res.json({ ok: true });
});
admin.post("/session", async (_req, res) => {
  const id = me(res).id;
  await db.securityAudit.create({ data: audit(id, id, "owner.mfa.signin") });
  res.json({ ok: true });
});
admin.get("/users", async (req, res) => {
  const { page, search } = q(req);
  const filters = z
    .object({
      role: z.enum(roles).optional(),
      active: z.enum(["true", "false"]).optional(),
    })
    .parse(req.query);
  const where: Prisma.ProfileWhereInput = {
    role: filters.role || { in: [...roles] },
    active:
      filters.active === undefined ? undefined : filters.active === "true",
    OR: ["name", "username", "phone", "email"].map((k) => ({
      [k]: { contains: search, mode: "insensitive" },
    })),
  };
  const profiles = await db.profile.findMany({
    where,
    orderBy: [{ created: "desc" }, { id: "asc" }],
    skip: (page - 1) * size,
    take: size + 1,
  });
  res.json({
    rows: await Promise.all(profiles.slice(0, size).map(view)),
    more: profiles.length > size,
  });
});
admin.get("/users/:id", async (req, res) => {
  const p = await customer(req.params.id);
  res.json({
    profile: await view(p),
    bank: await bankView(p.id),
    link: await db.contactAccountLink.findUnique({
      where: { userId: p.id },
      include: { contact: true },
    }),
  });
});
admin.post("/users/:id/bank/reveal", recent, async (req, res) =>
  res.json(
    await reveal(me(res).id, (await customer(String(req.params.id))).id),
  ),
);
admin.post("/users/:id/bank/confirm", recent, async (req, res) => {
  const id = (await customer(String(req.params.id))).id,
    updated = z.iso.datetime().parse(req.body.updated);
  await db.$transaction(async (tx) => {
    const result = await tx.bankAccount.updateMany({
      where: { userId: id, updated: new Date(updated) },
      data: { confirmedAt: new Date() },
    });
    if (!result.count)
      throw new Problem(
        "Bank details changed. Verify the latest details.",
        409,
      );
    await tx.securityAudit.create({
      data: audit(me(res).id, id, "bank.confirmed"),
    });
  });
  res.json({ ok: true });
});
admin.put("/users/:id/status", async (req, res) => {
  const id = (await customer(req.params.id)).id,
    { active } = z.strictObject({ active: z.boolean() }).parse(req.body);
  await db.$transaction([
    db.profile.update({ where: { id }, data: { active } }),
    db.securityAudit.create({
      data: audit(
        me(res).id,
        id,
        active ? "account.activated" : "account.deactivated",
      ),
    }),
    db.notification.create({
      data: notice(
        id,
        "account",
        "Account status changed",
        active
          ? "Account access is active."
          : "Account access has been deactivated.",
        "/account/profile",
      ),
    }),
  ]);
  res.json({ ok: true });
});
admin.put("/users/:id/link", async (req, res) => {
  const p = await customer(req.params.id),
    v = z
      .strictObject({
        contactId: z.string().min(1),
        confirmed: z.literal(true),
      })
      .parse(req.body);
  const contact = await db.contact.findUnique({ where: { id: v.contactId } });
  if (
    !p.verified ||
    !contact ||
    contact.role !== (p.role === "FARMER" ? "farmer" : "buyer")
  )
    throw new Problem(
      "Select a verified customer and a matching contact type.",
    );
  await db.$transaction([
    db.contactAccountLink.upsert({
      where: { userId: p.id },
      create: { userId: p.id, contactId: contact.id, linkedBy: me(res).id },
      update: {
        contactId: contact.id,
        linkedBy: me(res).id,
        created: new Date(),
      },
    }),
    db.securityAudit.create({
      data: audit(me(res).id, p.id, "contact.linked." + contact.id),
    }),
  ]);
  res.json({ ok: true });
});
const message = z.string().trim().min(1).max(4000);
account.post("/inquiries", async (req, res) => {
  const {
      category,
      subject,
      message: body,
    } = z
      .strictObject({
        category: z.enum(categories),
        subject: z.string().trim().min(1).max(180),
        message,
      })
      .parse(req.body),
    p = me(res);
  const thread = await db.$transaction(async (tx) => {
    const row = await tx.inquiry.create({
      data: {
        userId: p.id,
        role: p.role,
        category,
        subject,
        messages: { create: { senderId: p.id, message: body } },
      },
    });
    await tx.notification.create({
      data: notice(
        ownerId(),
        "inquiry",
        "New inquiry",
        "A customer submitted an inquiry.",
        "/admin/inquiries?thread=" + row.id,
      ),
    });
    return row;
  });
  res.status(201).json(thread);
});
for (const [router, isAdmin] of [
  [account, false],
  [admin, true],
] as const) {
  const scope = (res: Response) => (isAdmin ? {} : { userId: me(res).id });
  router.get("/summary", async (_req, res) => {
    const where = scope(res);
    const [grouped, newCount, notifications] = await Promise.all([
      db.inquiry.groupBy({ by: ["status"], where, _count: true }),
      db.inquiry.count({
        where: {
          ...where,
          ...(isAdmin ? { adminUnread: true } : { customerUnread: true }),
        },
      }),
      db.notification.count({
        where: { recipientId: me(res).id, readAt: null },
      }),
    ]);
    res.json({
      counts: Object.fromEntries(grouped.map((g) => [g.status, g._count])),
      newCount,
      notifications,
    });
  });
  router.get("/inquiries", async (req, res) => {
    const { page, search } = q(req),
      f = z
        .object({
          status: z.enum(statuses).optional(),
          category: z.enum(categories).optional(),
          userId: z.string().optional(),
        })
        .parse(req.query);
    const numeric = Number(search.replace(/^INQ-/i, ""));
    const where: Prisma.InquiryWhereInput = {
      ...f,
      ...scope(res),
      OR: [
        { subject: { contains: search, mode: "insensitive" } },
        { category: { contains: search, mode: "insensitive" } },
        ...(Number.isInteger(numeric) && numeric > 0 && numeric <= 2147483647
          ? [{ reference: numeric }]
          : []),
        ...(isAdmin
          ? [
              {
                profile: {
                  name: { contains: search, mode: "insensitive" as const },
                },
              },
            ]
          : []),
      ],
    };
    const rows = await db.inquiry.findMany({
      where,
      include: { profile: { select: { name: true, role: true } } },
      orderBy: [{ updated: "desc" }, { id: "asc" }],
      skip: (page - 1) * size,
      take: size + 1,
    });
    res.json({ rows: rows.slice(0, size), more: rows.length > size });
  });
  router.get("/inquiries/:id", async (req, res) => {
    const { page } = q(req),
      id = String(req.params.id);
    const info = await db.$transaction(async (tx) => {
      const thread = await tx.inquiry.findFirst({
        where: { id, ...scope(res) },
        include: { profile: { select: { name: true, role: true } } },
      });
      if (!thread) throw new Problem("Inquiry unavailable.", 404);
      const rows = await tx.inquiryMessage.findMany({
        where: { inquiryId: id },
        include: { sender: { select: { name: true, role: true } } },
        orderBy: { id: "desc" },
        skip: (page - 1) * size,
        take: size + 1,
      });
      await tx.inquiry.updateMany({
        where: { id, updated: thread.updated },
        data: {
          [isAdmin ? "adminUnread" : "customerUnread"]: false,
          updated: thread.updated,
        },
      });
      return {
        thread,
        rows: rows.slice(0, size).reverse(),
        more: rows.length > size,
      };
    });
    res.json(info);
  });
  router.post("/inquiries/:id/messages", async (req, res) => {
    const { message: body } = z.strictObject({ message }).parse(req.body),
      id = String(req.params.id),
      p = me(res);
    await db.$transaction(async (tx) => {
      const match = await tx.inquiry.updateMany({
        where: { id, ...scope(res) },
        data: {
          status: isAdmin ? "Replied" : "Pending",
          resolvedAt: null,
          adminUnread: !isAdmin,
          customerUnread: isAdmin,
        },
      });
      if (!match.count) throw new Problem("Inquiry unavailable.", 404);
      const thread = await tx.inquiry.findUniqueOrThrow({ where: { id } });
      await tx.inquiryMessage.create({
        data: { senderId: p.id, inquiryId: id, message: body },
      });
      await tx.notification.create({
        data: notice(
          isAdmin ? thread.userId : ownerId(),
          "inquiry",
          isAdmin ? "New reply" : "Inquiry follow-up",
          "There is an update to inquiry INQ-" + thread.reference,
          (isAdmin ? "/account" : "/admin") + "/inquiries?thread=" + id,
        ),
      });
    });
    res.json({ ok: true });
  });
  router.get("/notifications/count", async (_req, res) =>
    res.json({
      notifications: await db.notification.count({
        where: { recipientId: me(res).id, readAt: null },
      }),
    }),
  );
  router.get("/notifications", async (req, res) => {
    const { page } = q(req),
      where = { recipientId: me(res).id };
    const rows = await db.notification.findMany({
      where,
      orderBy: [{ created: "desc" }, { id: "asc" }],
      skip: (page - 1) * size,
      take: size + 1,
    });
    res.json({ rows: rows.slice(0, size), more: rows.length > size });
  });
  router.post("/notifications/read", async (req, res) => {
    const v = z
      .strictObject({
        id: z.string().optional(),
        all: z.literal(true).optional(),
      })
      .refine((v) => Boolean(v.id) !== Boolean(v.all))
      .parse(req.body);
    await db.notification.updateMany({
      where: { recipientId: me(res).id, id: v.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ ok: true });
  });
}
admin.put("/inquiries/:id/status", async (req, res) => {
  const { status } = z
    .strictObject({ status: z.enum(["Pending", "Resolved"]) })
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const t = await tx.inquiry.update({
      where: { id: req.params.id },
      data: {
        status,
        customerUnread: true,
        resolvedAt: status === "Resolved" ? new Date() : null,
      },
    });
    await tx.notification.create({
      data: notice(
        t.userId,
        "inquiry",
        "Inquiry status changed",
        "INQ-" + t.reference + " is " + status.toLowerCase() + ".",
        "/account/inquiries?thread=" + t.id,
      ),
    });
  });
  res.json({ ok: true });
});
