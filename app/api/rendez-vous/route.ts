/**
 * Agenda public : GET rend les moments libres, POST réserve et crée la réunion
 * Teams. Aucun renseignement personnel n'est stocké par le site : tout vit dans
 * le calendrier Outlook.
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
import {
  createTeamsMeeting,
  getBusyPeriods,
  isCalendarConfigured,
  overlaps,
} from "../../_lib/microsoftGraph";
import {
  candidateSlots,
  formatDay,
  formatTime,
  slotEnd,
} from "../../_lib/schedule";

// Lit l'horloge et l'agenda : jamais prérendu au build.
export const dynamic = "force-dynamic";

/** Les visites rapprochées partagent la même lecture de l'agenda. */
const CACHE_MS = 30_000;
let cache: { slots: string[]; expiresAt: number } | null = null;

/** Créneaux en cours de réservation sur cette instance (double clic simultané). */
const pending = new Set<number>();

/**
 * Plafond global par instance. Chaque réservation envoie une invitation depuis
 * la boîte du studio : sans limite, un script pourrait s'en servir pour écrire
 * à des inconnus et remplir l'agenda. Dix appels réservés en une heure
 * n'arrivent pas dans la vraie vie, et aucune adresse IP n'est à conserver.
 */
const MAX_PER_HOUR = 10;
let recentBookings: number[] = [];

const UNAVAILABLE = "L'agenda est momentanément inaccessible.";

export async function GET() {
  if (!isCalendarConfigured()) {
    return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
  }
  try {
    if (!cache || cache.expiresAt < Date.now()) {
      const candidates = candidateSlots();
      const busy = await getBusyPeriods(
        candidates[0],
        slotEnd(candidates[candidates.length - 1]),
      );
      cache = {
        slots: candidates
          .filter((s) => !busy.some((b) => overlaps(s, b)))
          .map((s) => s.toISOString()),
        expiresAt: Date.now() + CACHE_MS,
      };
    }
    return NextResponse.json(
      { slots: cache.slots },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[rendez-vous] lecture de l'agenda échouée:", e);
    return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
  }
}

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  // Contrairement au formulaire de message, un robot présumé reçoit une vraie
  // erreur : un faux succès ferait croire à une personne qu'elle a un
  // rendez-vous qui n'existe pas.
  if (!payload || payload.website) return fail("Requête invalide.", 400);

  const name = text(payload.name, 80);
  const email = text(payload.email, 254);
  const phone = text(payload.phone, 40);
  const projectType = PROJECT_TYPE_LABEL[text(payload.projectType, 20)] ?? "—";
  const requestId = text(payload.requestId, 36);

  // Le nom apparaît dans l'invitation envoyée : pas de lien possible dedans.
  if (!name || /[<>@/\\]|www\./i.test(name)) {
    return fail("Vérifiez le nom inscrit.", 400);
  }
  if (!EMAIL_RE.test(email)) return fail("Vérifiez l'adresse courriel.", 400);
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return fail("Requête invalide.", 400);
  if (!isCalendarConfigured()) return fail(UNAVAILABLE, 503);

  const startMs = Date.parse(text(payload.start, 30));
  const start = candidateSlots().find((s) => s.getTime() === startMs);
  const taken = () => {
    cache = null;
    return fail("Ce moment vient d'être pris. Choisissez-en un autre.", 409);
  };
  if (!start || pending.has(startMs)) return taken();

  recentBookings = recentBookings.filter((t) => t > Date.now() - 3_600_000);
  if (recentBookings.length >= MAX_PER_HOUR) {
    console.warn("[rendez-vous] plafond horaire atteint");
    return fail("Trop de réservations en ce moment.", 429);
  }

  pending.add(startMs);
  let joinUrl: string | null;
  try {
    // Relecture en direct : la liste affichée peut dater de plusieurs minutes.
    const conflicts = (await getBusyPeriods(start, slotEnd(start))).filter((b) =>
      overlaps(start, b),
    );
    // Même identifiant : la première tentative avait réussi, mais sa réponse
    // s'est perdue en route. On confirme au lieu d'annoncer un conflit.
    const own = conflicts.find((b) => b.transactionId === requestId);
    if (own) {
      return NextResponse.json({ ok: true, joinUrl: own.joinUrl });
    }
    if (conflicts.length > 0) return taken();

    recentBookings.push(Date.now());
    ({ joinUrl } = await createTeamsMeeting({
      start,
      subject: `Appel découverte — ${name} et Lavoie Digital`,
      html: `<p>Bonjour ${escapeHtml(name)},</p>
<p>Votre appel découverte de 30 minutes est confirmé : <strong>${formatDay(start)} à ${formatTime(start)}</strong> (heure du Québec). C'est gratuit et sans engagement.</p>
<p>À l'heure prévue, cliquez sur le lien Teams ci-dessous. Aucune installation n'est nécessaire, le navigateur suffit.</p>
<p>Un empêchement ? Répondez simplement à cette invitation, ou appelez au 514 290-1648.</p>
<p>À bientôt,<br>Xavier Lavoie — Lavoie Digital</p>`,
      attendee: { name, email },
      transactionId: requestId,
    }));
    cache = null;
  } catch (e) {
    console.error(
      "[rendez-vous] réservation échouée:",
      e,
      JSON.stringify({ name, email, phone, start: start.toISOString() }),
    );
    return fail("La réservation a échoué de notre côté.", 502);
  } finally {
    pending.delete(startMs);
  }

  // Le rendez-vous existe déjà dans Outlook : un courriel raté n'annule rien.
  const when = `${formatDay(start)} à ${formatTime(start)}`;
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeUrl = joinUrl ? escapeHtml(joinUrl) : null;
  // Adresse visible en plus du bouton : elle se copie, et survit aux
  // messageries qui n'affichent pas le HTML correctement.
  const linkRow: [string, string] = [
    "Lien Teams",
    safeUrl
      ? `<a href="${safeUrl}" style="color:#fff;word-break:break-all">${safeUrl}</a>`
      : "Dans l'invitation Outlook",
  ];
  const cta = safeUrl
    ? { label: "Rejoindre sur Teams", href: safeUrl }
    : undefined;

  const results = await Promise.allSettled([
    notifyStudio(
      {
        subject: `Nouveau rendez-vous — ${name}, ${when}`,
        text: [
          `Quand: ${when}`,
          `Nom: ${name}`,
          `Courriel: ${email}`,
          `Téléphone: ${phone || "—"}`,
          `Intérêt: ${projectType}`,
          `Teams: ${joinUrl ?? "voir le calendrier Outlook"}`,
        ].join("\n"),
        html: brandedEmail({
          preheader: `${safeName} — ${when}`,
          title: "Nouveau rendez-vous",
          lead: `<strong>${safeName}</strong> a réservé un appel découverte. Il est déjà dans votre calendrier.`,
          rows: [
            ["Quand", when],
            ["Courriel", `<a href="mailto:${safeEmail}" style="color:#fff">${safeEmail}</a>`],
            ["Téléphone", escapeHtml(phone) || "—"],
            ["Intérêt", projectType],
            linkRow,
          ],
          cta,
        }),
      },
      email,
    ),
    // Double de l'invitation Outlook, au cas où elle se perdrait en chemin.
    sendToClient(email, {
      subject: `Votre appel découverte — ${when}`,
      text: [
        `Bonjour ${name},`,
        ``,
        `Votre appel découverte de 30 minutes est confirmé : ${when} (heure du Québec).`,
        ``,
        joinUrl
          ? `Lien Teams : ${joinUrl}`
          : `Le lien Teams se trouve dans l'invitation Outlook envoyée séparément.`,
        ``,
        `Un empêchement ? Écrivez à info@lavoiedigital.ca ou appelez au 514 290-1648.`,
        ``,
        `À bientôt,`,
        `Xavier Lavoie — Lavoie Digital`,
      ].join("\n"),
      html: brandedEmail({
        preheader: `${when}, sur Teams. Votre lien est à l'intérieur.`,
        title: "C'est réservé.",
        lead: `Bonjour <strong>${safeName}</strong>, votre appel découverte est confirmé. À l'heure prévue, cliquez sur le lien Teams : le navigateur suffit, rien à installer.`,
        rows: [
          ["Quand", `${when} (heure du Québec)`],
          ["Durée", "30 minutes, gratuit et sans engagement"],
          linkRow,
          [
            "Empêchement ?",
            `<a href="mailto:info@lavoiedigital.ca" style="color:#fff">info@lavoiedigital.ca</a> ou 514 290-1648`,
          ],
        ],
        cta,
        signature: "Xavier Lavoie — Lavoie Digital",
      }),
    }),
  ]);
  for (const r of results) {
    if (r.status === "rejected") {
      console.error("[rendez-vous] courriel échoué:", r.reason);
    }
  }

  return NextResponse.json({ ok: true, joinUrl });
}
