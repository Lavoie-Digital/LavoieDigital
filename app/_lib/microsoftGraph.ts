/**
 * Pont vers le calendrier Outlook du studio (Microsoft Graph).
 *
 * Le calendrier est la seule source de vérité : pas de base de données de
 * rendez-vous à synchroniser. Un moment marqué occupé dans Outlook disparaît du
 * site, et une réservation faite sur le site apparaît dans Outlook.
 *
 * Module serveur uniquement : il lit un secret. Ne jamais l'importer depuis un
 * composant client.
 */
import { localDateTime, slotEnd } from "./schedule";

const GRAPH = "https://graph.microsoft.com/v1.0";
const TIMEOUT_MS = 10_000;

function config() {
  const tenant = process.env.MS_TENANT_ID;
  const clientId = process.env.MS_CLIENT_ID;
  const clientSecret = process.env.MS_CLIENT_SECRET;
  const user = process.env.MS_CALENDAR_USER;
  if (!tenant || !clientId || !clientSecret || !user) return null;
  return { tenant, clientId, clientSecret, user };
}

export function isCalendarConfigured() {
  return config() !== null;
}

function requireConfig() {
  const c = config();
  if (!c) throw new Error("Variables MS_* manquantes");
  return c;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const { tenant, clientId, clientSecret } = requireConfig();
  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  if (!res.ok) {
    throw new Error(`Jeton Microsoft refusé (${res.status}): ${await res.text()}`);
  }
  const body = (await res.json()) as { access_token: string; expires_in: number };
  // Une minute de marge : un jeton ne doit pas expirer pendant la requête.
  cachedToken = {
    value: body.access_token,
    expiresAt: Date.now() + (body.expires_in - 60) * 1000,
  };
  return cachedToken.value;
}

async function graph<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${await getToken()}`,
      "Content-Type": "application/json",
      Prefer: 'outlook.timezone="UTC"',
    },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Graph ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as T;
}

type GraphEvent = {
  id: string;
  start: { dateTime: string };
  end: { dateTime: string };
  showAs?: string;
  isCancelled?: boolean;
  transactionId?: string | null;
  onlineMeeting?: { joinUrl?: string | null } | null;
};

export type BusyPeriod = {
  start: number;
  end: number;
  id: string;
  transactionId: string | null;
  joinUrl: string | null;
};

/** Graph rend « 2027-01-14T18:00:00.0000000 », en UTC mais sans le « Z ». */
const parseUtc = (s: string) => Date.parse(`${s.slice(0, 19)}Z`);

/** Périodes occupées. Aucun titre ni participant n'est demandé à Microsoft. */
export async function getBusyPeriods(from: Date, to: Date): Promise<BusyPeriod[]> {
  const { user } = requireConfig();
  const query = new URLSearchParams({
    startDateTime: from.toISOString(),
    endDateTime: to.toISOString(),
    $select: "id,start,end,showAs,isCancelled,transactionId,onlineMeeting",
    $top: "100",
  });
  let url: string | undefined =
    `${GRAPH}/users/${encodeURIComponent(user)}/calendarView?${query}`;
  const busy: BusyPeriod[] = [];

  while (url) {
    const page: { value: GraphEvent[]; "@odata.nextLink"?: string } =
      await graph(url);
    for (const e of page.value) {
      // « Provisoire » bloque aussi : mieux vaut un créneau de moins qu'un
      // conflit d'horaire avec un futur client.
      if (e.isCancelled || e.showAs === "free" || e.showAs === "workingElsewhere") {
        continue;
      }
      busy.push({
        start: parseUtc(e.start.dateTime),
        end: parseUtc(e.end.dateTime),
        id: e.id,
        transactionId: e.transactionId ?? null,
        joinUrl: e.onlineMeeting?.joinUrl ?? null,
      });
    }
    url = page["@odata.nextLink"];
  }
  return busy;
}

export function overlaps(start: Date, period: BusyPeriod) {
  return start.getTime() < period.end && slotEnd(start).getTime() > period.start;
}

/**
 * Crée la réunion Teams dans le calendrier. Outlook envoie lui-même
 * l'invitation au participant, avec le lien.
 */
export async function createTeamsMeeting({
  start,
  subject,
  html,
  attendee,
  transactionId,
}: {
  start: Date;
  subject: string;
  html: string;
  attendee: { name: string; email: string };
  transactionId: string;
}): Promise<{ joinUrl: string | null }> {
  const { user } = requireConfig();
  const base = `${GRAPH}/users/${encodeURIComponent(user)}/events`;
  // Nom Windows du fuseau de l'Est, heure avancée comprise : les invitations
  // affichent ainsi l'heure du Québec plutôt que l'UTC.
  const timeZone = "Eastern Standard Time";

  const event = await graph<GraphEvent>(base, {
    method: "POST",
    body: JSON.stringify({
      subject,
      body: { contentType: "HTML", content: html },
      start: { dateTime: localDateTime(start), timeZone },
      end: { dateTime: localDateTime(slotEnd(start)), timeZone },
      attendees: [
        {
          type: "required",
          emailAddress: { address: attendee.email, name: attendee.name },
        },
      ],
      showAs: "busy",
      isOnlineMeeting: true,
      onlineMeetingProvider: "teamsForBusiness",
      reminderMinutesBeforeStart: 15,
      transactionId,
    }),
  });

  return { joinUrl: event.onlineMeeting?.joinUrl ?? null };
}
