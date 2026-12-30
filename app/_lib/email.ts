/** Courriels transactionnels : envoi par SendGrid et gabarit de marque. */
import sgMail from "@sendgrid/mail";

export const PROJECT_TYPE_LABEL: Record<string, string> = {
  app: "Application web",
  site: "Site web",
};

export const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Mail = { subject: string; text: string; html: string };

/** Lève une erreur si la configuration manque ou si SendGrid refuse l'envoi. */
async function send(to: string, mail: Mail, replyTo?: string) {
  const apiKey = process.env.SENDGRID_API_KEY;
  const fromEmail = process.env.SENDGRID_FROM_EMAIL;
  if (!apiKey || !fromEmail) throw new Error("Variables SENDGRID_* manquantes");
  sgMail.setApiKey(apiKey);
  try {
    await sgMail.send({
      to,
      from: {
        email: fromEmail,
        name: process.env.SENDGRID_FROM_NAME || "Lavoie Digital",
      },
      replyTo,
      ...mail,
    });
  } catch (e) {
    const err = e as { response?: { body?: unknown }; message?: string };
    throw new Error(
      `SendGrid: ${err.message} ${JSON.stringify(err.response?.body ?? {})}`,
    );
  }
}

/** Avis interne au studio. Répondre au courriel répond à la personne. */
export async function notifyStudio(mail: Mail, replyTo: string) {
  const to = process.env.SENDGRID_TO_EMAIL;
  if (!to) throw new Error("SENDGRID_TO_EMAIL manquante");
  await send(to, mail, replyTo);
}

export async function sendToClient(to: string, mail: Mail) {
  await send(to, mail);
}

/* ---------- Branded HTML email shell ---------- */

export function brandedEmail({
  preheader,
  title,
  lead,
  rows,
  message,
  cta,
  signature,
}: {
  preheader: string;
  title: string;
  lead: string;
  rows: [string, string][];
  message?: string;
  cta?: { label: string; href: string };
  signature?: string;
}) {
  const rowsHtml = rows
    .map(
      ([label, value]) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.08);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:12px;color:rgba(255,255,255,0.5);letter-spacing:0.12em;text-transform:uppercase;width:38%;vertical-align:top">${label}</td>
        <td style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.08);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;color:#fff;vertical-align:top">${value}</td>
      </tr>`,
    )
    .join("");

  const messageBlock = message
    ? `
    <p style="margin:32px 0 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:rgba(255,255,255,0.4)">Message du client</p>
    <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:18px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;line-height:1.6;color:rgba(255,255,255,0.85);white-space:pre-wrap">${message}</div>`
    : "";

  const ctaBlock = cta
    ? `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:36px 0 0">
      <tr>
        <td style="border-radius:999px;background:#ffffff">
          <a href="${cta.href}" style="display:inline-block;padding:14px 26px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;font-weight:600;color:#000;text-decoration:none;border-radius:999px">${cta.label} →</a>
        </td>
      </tr>
    </table>`
    : "";

  const signatureBlock = signature
    ? `
    <p style="margin:40px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;color:rgba(255,255,255,0.65)">À très bientôt,<br/><strong style="color:#fff">${signature}</strong></p>`
    : "";

  return `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${title}</title>
  </head>
  <body style="margin:0;padding:0;background:#000;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;color:transparent">${preheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#000">
      <tr>
        <td align="center" style="padding:40px 16px">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background:linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.012));border:1px solid rgba(255,255,255,0.1);border-radius:28px;overflow:hidden">
            <tr>
              <td style="padding:36px 36px 0">
                <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;letter-spacing:0.28em;text-transform:uppercase;color:rgba(255,255,255,0.55)">Lavoie Digital · Studio code &amp; web</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 36px 8px">
                <h1 style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:32px;line-height:1.05;letter-spacing:-0.02em;color:#fff;font-weight:700">${title}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 36px 8px">
                <p style="margin:14px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:16px;line-height:1.55;color:rgba(255,255,255,0.7)">${lead}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 36px 0">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  ${rowsHtml}
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:0 36px 36px">
                ${messageBlock}
                ${ctaBlock}
                ${signatureBlock}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 36px 26px;border-top:1px solid rgba(255,255,255,0.08)">
                <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:rgba(255,255,255,0.35)">Québec · Est. 2026 · lavoiedigital.ca</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
