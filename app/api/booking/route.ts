/**
 * Message court, pour qui ne trouve pas de moment dans l'agenda — et filet de
 * sécurité si le calendrier est injoignable. La réservation elle-même passe
 * par /api/rendez-vous.
 */
import { NextResponse } from "next/server";
import {
  brandedEmail,
  EMAIL_RE,
  escapeHtml,
  notifyStudio,
  PROJECT_TYPE_LABEL,
  sendToClient,
} from "../../_lib/email";

/** En deçà, c'est un robot : personne ne remplit le formulaire en trois secondes. */
const MIN_FILL_MS = 3000;

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!payload) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  // Robots : on répond « ok » sans rien envoyer. Un refus explicite ne ferait
  // qu'indiquer au script quelle heuristique contourner. Si la durée manque,
  // on laisse passer : perdre un vrai lead coûte plus cher qu'un pourriel.
  if (
    payload.website ||
    (typeof payload.elapsedMs === "number" && payload.elapsedMs < MIN_FILL_MS)
  ) {
    console.warn("[booking] robot présumé — ignoré");
    return NextResponse.json({ ok: true });
  }

  const name = text(payload.name, 100);
  const email = text(payload.email, 254);
  const message = text(payload.message, 5000);
  const projectType = PROJECT_TYPE_LABEL[text(payload.projectType, 20)] ?? "—";

  if (!name || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Un nom et un courriel valide sont requis." },
      { status: 400 },
    );
  }

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);

  // Séquentiel : la notification est le seul envoi qui fait réellement exister
  // le lead. Tant qu'elle n'est pas partie, on n'accuse pas réception.
  try {
    await notifyStudio(
      {
        subject: `Nouveau message — ${name}`,
        text: [
          `Nom: ${name}`,
          `Courriel: ${email}`,
          `Page: ${projectType}`,
          ``,
          message || "(aucun message)",
        ].join("\n"),
        html: brandedEmail({
          preheader: `Nouveau message de ${safeName}`,
          title: "Nouveau message",
          lead: `<strong>${safeName}</strong> vous a écrit depuis le site, sans choisir de rendez-vous.`,
          rows: [
            ["Nom", safeName],
            ["Courriel", `<a href="mailto:${safeEmail}" style="color:#fff">${safeEmail}</a>`],
            ["Intérêt", projectType],
          ],
          message: escapeHtml(message),
          cta: { label: "Répondre par courriel", href: `mailto:${safeEmail}` },
        }),
      },
      email,
    );
  } catch (e) {
    // Dernier filet : la demande complète reste lisible dans les journaux.
    console.error(
      "[booking] notification échouée:",
      e,
      JSON.stringify({ name, email, message }),
    );
    return NextResponse.json(
      { error: "L'envoi a échoué de notre côté." },
      { status: 500 },
    );
  }

  // L'accusé de réception est un confort : s'il échoue, le lead est déjà arrivé.
  try {
    await sendToClient(email, {
      subject: "On a bien reçu votre message — Lavoie Digital",
      text: [
        `Bonjour ${name},`,
        ``,
        `Merci de nous avoir écrit. On vous répond sous 24 heures.`,
        ``,
        `À très bientôt,`,
        `Xavier Lavoie — Lavoie Digital`,
      ].join("\n"),
      html: brandedEmail({
        preheader: "On a bien reçu votre message. Réponse sous 24 heures.",
        title: "Merci, on a reçu votre message.",
        lead: `Bonjour <strong>${safeName}</strong>, on vous répond <strong>sous 24 heures</strong>.`,
        rows: [],
        signature: "Xavier Lavoie — Lavoie Digital",
      }),
    });
  } catch (e) {
    console.error("[booking] accusé de réception échoué:", e);
  }

  return NextResponse.json({ ok: true });
}
