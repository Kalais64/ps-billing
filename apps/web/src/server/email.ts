import type { Db } from "./db";
import { env } from "./env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Uint8Array }[];
}

/**
 * Kirim email. Mode mock (default) hanya mencatat ke tabel email_outbox,
 * mode resend memakai Resend API (isi RESEND_API_KEY & EMAIL_FROM dengan domain terverifikasi).
 */
export async function sendEmail(q: Db, msg: EmailMessage): Promise<"sent" | "logged"> {
  if (env.emailProvider === "mock") {
    await q.query(`insert into email_outbox (to_address, subject, status, provider) values ($1,$2,'logged','mock')`, [msg.to, msg.subject]);
    return "logged";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.emailFrom,
      to: [msg.to],
      subject: msg.subject,
      text: msg.text,
      attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64") })),
    }),
  });
  if (!res.ok) {
    const err = `${res.status} ${(await res.text()).slice(0, 200)}`;
    await q.query(`insert into email_outbox (to_address, subject, status, provider, error) values ($1,$2,'failed','resend',$3)`, [msg.to, msg.subject, err]);
    throw new Error(`Gagal kirim email: ${err}`);
  }
  await q.query(`insert into email_outbox (to_address, subject, status, provider) values ($1,$2,'sent','resend')`, [msg.to, msg.subject]);
  return "sent";
}
