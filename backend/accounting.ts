import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db.js";
import { kinds, type Line } from "../shared/types.js";
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const amount = z.number().int().min(0).max(2147483647);
const bounded = (n: number) => amount.parse(n);
export const transaction = z.object({
  requestId: z.string().uuid(),
  kind: z.enum(kinds),
  contactId: z.string().optional(),
  paid: amount,
  note: z.string().trim().max(500).default(""),
  items: z
    .array(
      z.object({
        productId: z.string(),
        qty: amount.positive(),
        price: amount.positive(),
      }),
    )
    .max(100)
    .default([]),
});
export type Draft = z.infer<typeof transaction>;
export async function record(input: Draft) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const prior = await tx.entry.findUnique({
            where: { requestId: input.requestId },
          });
          if (prior) return prior;
          const { kind, paid, items } = input;
          const trade = kind === "sale" || kind === "purchase";
          const farmer = kind === "purchase" || kind === "pay";
          const needsContact = trade || kind === "pay" || kind === "receive";
          const contact =
            needsContact && input.contactId
              ? await tx.contact.findUnique({ where: { id: input.contactId } })
              : null;
          if (needsContact && contact?.role !== (farmer ? "farmer" : "buyer"))
            throw new Problem("Choose a matching contact.");
          if (trade !== Boolean(items.length))
            throw new Problem("Check the product lines.");
          if (!trade && !paid) throw new Problem("Enter a positive amount.");
          if (kind === "expense" && !input.note)
            throw new Problem("Describe the expense.");
          const lines: Line[] = [];
          let total = trade ? 0 : paid,
            cost = 0;
          for (const item of items) {
            const p = await tx.product.findUnique({
              where: { id: item.productId },
            });
            if (!p) throw new Problem("Product no longer available.");
            const subtotal = bounded(
              Math.round((item.qty / 1000) * item.price),
            );
            if (!subtotal)
              throw new Problem("The line amount must be at least one cent.");
            const buying = kind === "purchase";
            if (!buying && p.stock < item.qty)
              throw new Problem("Insufficient stock for " + p.name);
            const lineCost = buying
              ? subtotal
              : Math.round(p.stockCost * (item.qty / p.stock));
            await tx.product.update({
              where: { id: p.id },
              data: {
                stock: bounded(p.stock + (buying ? item.qty : -item.qty)),
                stockCost: bounded(
                  p.stockCost + (buying ? lineCost : -lineCost),
                ),
              },
            });
            total = bounded(total + subtotal);
            cost = bounded(cost + lineCost);
            lines.push({ ...item, name: p.name, unit: p.unit, subtotal });
          }
          if (paid > total)
            throw new Problem("Payment exceeds the transaction total.");
          const credit = trade ? total - paid : needsContact ? -paid : 0;
          const prev = contact
            ? (
                await tx.entry.aggregate({
                  where: { contactId: contact.id },
                  _sum: { credit: true },
                })
              )._sum.credit || 0
            : 0;
          if (prev + credit < 0)
            throw new Problem(
              "Payment exceeds the outstanding contact balance.",
            );
          const brand = await tx.settings.findUniqueOrThrow({
            where: { id: 1 },
          });
          const { logoPrint, ...identity } = brand;
          return tx.entry.create({
            data: {
              kind,
              contactId: contact?.id,
              total,
              paid,
              cost,
              cash: ["purchase", "pay", "expense", "withdraw"].includes(kind)
                ? -paid
                : paid,
              credit,
              note: input.note,
              requestId: input.requestId,
              share: randomBytes(32).toString("hex"),
              snapshot: {
                brand: identity,
                logoPrint,
                contact,
                lines,
                accountBalance: prev + credit,
              },
            },
          });
        },
        { isolationLevel: "Serializable", timeout: 15000 },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2034", "P2002"].includes(e.code) &&
        attempt < 4
      )
        continue;
      throw e;
    }
  }
}
