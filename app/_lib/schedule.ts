/**
 * Règles de l'agenda public : quels moments sont offerts à la réservation.
 *
 * C'est ici — et seulement ici — qu'on change les heures, la durée ou le
 * préavis. Les disponibilités réelles (rendez-vous déjà pris, vacances)
 * viennent du calendrier Outlook : voir microsoftGraph.ts.
 */
export const TIME_ZONE = "America/Toronto";

/** Durée d'un appel découverte, en minutes. */
export const SLOT_MINUTES = 30;

/** Après-midi seulement : premier appel à 13 h, le dernier finit à 17 h. */
const FIRST_START_MINUTE = 13 * 60;
const LAST_END_MINUTE = 17 * 60;

/**
 * On n'offre que quelques heures par jour, différentes d'un jour à l'autre, et
 * une journée par semaine reste fermée : les après-midi servent aussi à livrer.
 */
const MIN_SLOTS_PER_DAY = 2;
const MAX_SLOTS_PER_DAY = 4;

/** Préavis minimal : personne ne réserve un appel qui commence dans dix minutes. */
const MIN_NOTICE_MS = 3 * 60 * 60 * 1000;

/**
 * Fenêtre offerte, en jours civils à partir d'aujourd'hui : elle avance donc
 * toute seule. 11 semaines tiennent dans trois pages du calendrier affiché.
 */
export const HORIZON_DAYS = 77;

/**
 * Absences ponctuelles, « AAAA-MM-JJ ». Une date passée peut être retirée sans
 * conséquence. Bloquer la journée dans Outlook (« Occupé ») a le même effet.
 */
const DAYS_OFF = new Set(["2027-01-04"]);

const DAY_MS = 24 * 60 * 60 * 1000;

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function localParts(date: Date) {
  const p = Object.fromEntries(
    partsFormat.formatToParts(date).map((x) => [x.type, x.value]),
  );
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}`,
  };
}

/** Jour civil au Québec, « 2027-01-14 ». */
export function dayKey(date: Date) {
  return localParts(date).day;
}

/** Date et heure du Québec sans décalage, « 2027-01-14T13:30:00 ». */
export function localDateTime(date: Date) {
  const { day, time } = localParts(date);
  return `${day}T${time}`;
}

/**
 * Heure du Québec → instant réel. Le décalage est relu pour chaque date, donc
 * le passage à l'heure avancée est géré. (Le changement d'heure a lieu à 2 h
 * du matin : aucune ambiguïté possible l'après-midi.)
 */
function fromLocal(day: string, minuteOfDay: number) {
  const guess = Date.parse(`${day}T00:00:00Z`) + minuteOfDay * 60_000;
  const offset = Date.parse(`${localDateTime(new Date(guess))}Z`) - guess;
  return new Date(guess - offset);
}

/**
 * Nombre pseudo-aléatoire tiré d'un texte (FNV-1a, puis brassage). Surtout pas
 * Math.random : l'horaire doit rester identique d'une visite à l'autre et d'un
 * serveur à l'autre, sinon un moment affiché serait refusé à la réservation.
 */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Dimanche de Pâques, à minuit UTC (algorithme grégorien anonyme). */
function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - d + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Jours fériés du Québec, plus la veille du jour de l'An. */
function isHoliday(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  const time = Date.UTC(year, month - 1, date);
  const monday = new Date(time).getUTCDay() === 1;

  switch (month) {
    case 1:
      return date === 1;
    case 3:
    case 4:
      return time === easter(year) - 2 * DAY_MS; // Vendredi saint
    case 5:
      return monday && date >= 18 && date <= 24; // Journée des patriotes
    case 6:
      return date === 24 || (monday && date === 25); // Fête nationale
    case 7:
      return date === 1 || (monday && date === 2); // Fête du Canada
    case 9:
      return monday && date <= 7; // Fête du Travail
    case 10:
      return monday && date >= 8 && date <= 14; // Action de grâce
    case 12:
      return date === 25 || date === 31;
    default:
      return false;
  }
}

/** Heures offertes ce jour-là, en minutes depuis minuit. */
function offeredMinutes(day: string, weekday: number) {
  const monday = new Date(Date.parse(`${day}T00:00:00Z`) - (weekday - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  if (weekday === 1 + (hash(`fermé ${monday}`) % 5)) return [];

  const all: number[] = [];
  for (
    let minute = FIRST_START_MINUTE;
    minute + SLOT_MINUTES <= LAST_END_MINUTE;
    minute += SLOT_MINUTES
  ) {
    all.push(minute);
  }
  const count =
    MIN_SLOTS_PER_DAY +
    (hash(`nombre ${day}`) % (MAX_SLOTS_PER_DAY - MIN_SLOTS_PER_DAY + 1));
  return all
    .sort((a, b) => hash(`${day} ${a}`) - hash(`${day} ${b}`))
    .slice(0, count)
    .sort((a, b) => a - b);
}

/** Tous les débuts possibles selon les règles, sans égard à l'agenda réel. */
export function candidateSlots(now = new Date()): Date[] {
  const today = Date.parse(`${dayKey(now)}T00:00:00Z`);
  const earliest = now.getTime() + MIN_NOTICE_MS;
  const slots: Date[] = [];

  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const date = new Date(today + i * DAY_MS);
    const weekday = date.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    const day = date.toISOString().slice(0, 10);
    if (isHoliday(day) || DAYS_OFF.has(day)) continue;

    for (const minute of offeredMinutes(day, weekday)) {
      const start = fromLocal(day, minute);
      if (start.getTime() >= earliest) slots.push(start);
    }
  }
  return slots;
}

export function slotEnd(start: Date) {
  return new Date(start.getTime() + SLOT_MINUTES * 60_000);
}

/** « jeudi 14 janvier » */
export function formatDay(date: Date) {
  return new Intl.DateTimeFormat("fr-CA", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

/** « 13 h 30 » */
export function formatTime(date: Date) {
  return new Intl.DateTimeFormat("fr-CA", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
