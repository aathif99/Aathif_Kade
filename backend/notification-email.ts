import { db } from "./db.js";
// The provider's idempotency key also covers an interruption between delivery and recording success.
export function startNotificationEmail() {
  const key = process.env.RESEND_API_KEY,
    from = process.env.NOTIFICATION_EMAIL_FROM;
  if (!key || !from) return;
  let working = false;
  const send = async () => {
    if (working) return;
    working = true;
    try {
      const rows = await db.$queryRaw<
        { id: string; email: string }[]
      >`SELECT n.id,p.email FROM "Notification" n JOIN "Profile" p ON p.id=n."recipientId" WHERE n."emailSentAt" IS NULL AND p.verified AND n.created>now()-interval '23 hours' ORDER BY n.created LIMIT 15`;
      for (const row of rows) {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: AbortSignal.timeout(8000),
          headers: {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
            "Idempotency-Key": "spices-notification-" + row.id,
          },
          body: JSON.stringify({
            from,
            to: [row.email],
            subject: "Account notification",
            text: "There is an update in your trading account. Sign in through your usual account page to view it.",
          }),
        });
        if (!response.ok) break;
        await db.$executeRaw`UPDATE "Notification" SET "emailSentAt"=now() WHERE id=${row.id}`;
      }
    } catch {
      console.error("Notification email delivery unavailable");
    } finally {
      working = false;
    }
  };
  setInterval(() => void send(), 60000).unref();
}
