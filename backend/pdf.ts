import PDFDocument from "pdfkit";
import type { Response } from "express";
import {
  docNo,
  labels,
  money,
  stamp,
  status,
  type Entry,
} from "../shared/types.js";
export function sendDocument(res: Response, e: Entry) {
  const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true });
  res
    .type("pdf")
    .set(
      "Content-Disposition",
      'inline; filename="' + docNo(e.number) + '.pdf"',
    );
  doc.pipe(res);
  const { brand, logoPrint, contact, lines } = e.snapshot;
  if (logoPrint)
    doc.image(Buffer.from(logoPrint, "base64"), { fit: [64, 52] }).moveDown();
  doc.fillColor("#173D2B").font("Helvetica-Bold").fontSize(22).text(brand.name);
  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#252A27")
    .text(
      [brand.address, brand.phone, brand.whatsapp]
        .filter(Boolean)
        .join("  |  "),
    );
  doc
    .moveDown()
    .fontSize(17)
    .text(e.kind === "sale" ? "Sales invoice" : labels[e.kind] + " receipt");
  doc
    .fontSize(11)
    .text(docNo(e.number) + "   |   " + stamp(e.created) + " (Sri Lanka)");
  if (contact)
    doc
      .moveDown()
      .text(
        [contact.name, contact.phone, contact.address]
          .filter(Boolean)
          .join("\n"),
      );
  for (const line of lines) {
    if (doc.y > 650) doc.addPage();
    doc
      .moveDown()
      .font("Helvetica-Bold")
      .text(line.name)
      .font("Helvetica")
      .text(
        line.qty / 1000 +
          " " +
          line.unit +
          "  x  " +
          money(line.price) +
          "    " +
          money(line.subtotal),
      );
  }
  if (doc.y > 580) doc.addPage();
  doc
    .moveDown()
    .text("Total: " + money(e.total))
    .text("Amount paid / received: " + money(e.paid))
    .text("Transaction outstanding: " + money(Math.max(0, e.total - e.paid)));
  if (contact)
    doc.text(
      "Contact balance after entry: " + money(e.snapshot.accountBalance),
    );
  doc.text("Payment status: " + status(e));
  if (e.note) doc.moveDown().text(e.note);
  doc.end();
}
