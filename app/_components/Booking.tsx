"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayKey, formatDay, formatTime } from "../_lib/schedule";
import { trackContactClick, trackLeadSubmitted } from "./analyticsEvents";
import { SectionHeader } from "./Services";

type Contact = { name: string; email: string; phone: string; message: string };

const EMPTY: Contact = { name: "", email: "", phone: "", message: "" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Done =
  | { mode: "calendar"; slot: string; joinUrl: string | null }
  | { mode: "message" };

/**
 * Prise de rendez-vous : un jour, une heure, un nom et un courriel.
 *
 * Rendu à trois endroits : la page /booking, le bas de l'accueil et le bas des
 * deux landings publicitaires. Le calendrier vient au visiteur plutôt que
 * l'inverse : chaque chargement intermédiaire est un point d'abandon.
 *
 * Rien n'est demandé sur le budget ou l'échéancier : ces questions se posent à
 * l'appel. Si l'agenda est injoignable, un message court prend sa place — le
 * visiteur n'est jamais devant un cul-de-sac.
 */
export default function Booking({
  titleAs = "h1",
  eyebrow = "Réserver",
  title,
  sub = "Appel découverte gratuit de 30 minutes sur Teams. Votre lien de rencontre arrive immédiatement.",
  projectType = "",
}: {
  /** "h2" quand le calendrier est intégré à une page qui a déjà son h1. */
  titleAs?: "h1" | "h2";
  eyebrow?: string;
  title?: string;
  sub?: string;
  /** Déduit de la landing d'arrivée, jamais demandé au visiteur. */
  projectType?: "" | "site" | "app";
}) {
  /** `null` pendant le chargement. */
  const [slots, setSlots] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"calendar" | "message">("calendar");
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const [data, setData] = useState<Contact>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Piège à robots : invisible et hors du parcours au clavier. */
  const [honeypot, setHoneypot] = useState("");

  const startedAt = useRef(0);
  /** Un identifiant par créneau choisi : un nouvel essai ne réserve pas deux fois. */
  const requestId = useRef("");
  const card = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);

  const loadSlots = useCallback(async () => {
    let next: string[] = [];
    try {
      const res = await fetch("/api/rendez-vous");
      if (res.ok) next = ((await res.json()) as { slots: string[] }).slots;
    } catch {
      // Agenda injoignable : traité comme un agenda vide, le message suffit.
    }
    setSlots(next);
    if (next.length === 0) setMode("message");
    else setDay((d) => (next.some((s) => dayKey(new Date(s)) === d) ? d : dayKey(new Date(next[0]))));
  }, []);

  useEffect(() => {
    startedAt.current = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- l'état n'est posé qu'après la réponse du serveur
    loadSlots();
  }, [loadSlots]);

  const update = (k: keyof Contact) => (v: string) =>
    setData((d) => ({ ...d, [k]: v }));

  const pickSlot = (s: string) => {
    setSlot(s);
    setError(null);
    requestId.current = crypto.randomUUID();
    // Les champs apparaissent sous les heures, souvent hors de l'écran. On
    // défile jusqu'au bouton de confirmation : tout ce qui reste à faire est visible.
    requestAnimationFrame(() =>
      details.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  };

  const switchMode = (m: "calendar" | "message") => {
    setMode(m);
    setError(null);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    // Le bouton reste actif et l'erreur dit quoi corriger : un bouton grisé
    // laisse la personne deviner ce qui manque.
    if (data.name.trim().length < 2) return setError("Inscrivez votre nom.");
    if (!EMAIL_RE.test(data.email.trim())) {
      return setError("Vérifiez votre adresse courriel.");
    }

    setSubmitting(true);
    setError(null);
    try {
      const common = {
        name: data.name,
        email: data.email,
        projectType,
        website: honeypot,
      };
      const res = await fetch(
        mode === "calendar" ? "/api/rendez-vous" : "/api/booking",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            mode === "calendar"
              ? { ...common, phone: data.phone, start: slot, requestId: requestId.current }
              : {
                  ...common,
                  message: data.message,
                  elapsedMs: Date.now() - startedAt.current,
                },
          ),
        },
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        joinUrl?: string | null;
      } | null;
      if (!res.ok) {
        if (res.status === 409) {
          setSlot("");
          await loadSlots();
        }
        setError(body?.error ?? "L'envoi a échoué.");
        return;
      }
      setDone(
        mode === "calendar"
          ? { mode, slot, joinUrl: body?.joinUrl ?? null }
          : { mode },
      );
      card.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      // Mesuré seulement avec consentement, sans donnée nominative.
      trackLeadSubmitted({ method: mode, projectType });
    } catch {
      setError("La connexion a été interrompue. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  };

  /** Agenda injoignable ou complet : l'en-tête ne doit pas promettre un calendrier. */
  const noCalendar = slots !== null && slots.length === 0;
  const showFields = mode === "message" || slot !== "";

  return (
    // `scroll-mt` : la barre de navigation est fixe, sans quoi une arrivée par
    // l'ancre #booking masque l'en-tête derrière elle.
    <section id="booking" className="relative z-10 scroll-mt-16 px-6 py-10 sm:px-10 md:py-14">
      <div className="mx-auto max-w-5xl">
        <SectionHeader
          titleAs={titleAs}
          eyebrow={eyebrow}
          title={
            title ??
            (noCalendar ? "Parlons de votre projet." : "Choisissez votre moment.")
          }
          sub={
            noCalendar
              ? "Écrivez-nous, on vous propose un moment pour un appel découverte gratuit de 30 minutes."
              : sub
          }
        />

        <motion.div
          ref={card}
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="relative mt-8 scroll-mt-24 overflow-hidden rounded-[2rem] border border-white/12 p-5 sm:p-9"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.015) 100%)",
            backdropFilter: "blur(28px) saturate(180%)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.1), 0 50px 120px -30px rgba(0,0,0,0.7)",
          }}
        >
          {done ? (
            <SuccessView done={done} name={data.name} email={data.email} />
          ) : slots === null ? (
            <LoadingView />
          ) : (
            <form onSubmit={onSubmit} noValidate>
              {mode === "calendar" ? (
                <SlotPicker
                  slots={slots}
                  day={day}
                  slot={slot}
                  onDay={(d) => {
                    setDay(d);
                    setSlot("");
                  }}
                  onSlot={pickSlot}
                />
              ) : (
                <div>
                  <h3 className="text-xl font-semibold tracking-tight text-white">
                    Écrivez-nous
                  </h3>
                  <p className="mt-1.5 text-[15px] text-white/55">
                    On vous répond sous 24&nbsp;heures.
                  </p>
                </div>
              )}

              {showFields && (
                <motion.div
                  key={mode}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className={
                    mode === "calendar" ? "mt-8 border-t border-white/10 pt-7" : "mt-7"
                  }
                >
                  {mode === "calendar" && (
                    <p aria-live="polite" className="mb-5 text-[17px] font-medium text-white first-letter:uppercase">
                      {formatDay(new Date(slot))} à {formatTime(new Date(slot))}
                    </p>
                  )}
                  <div
                    className={`grid grid-cols-1 gap-4 ${
                      mode === "calendar" ? "sm:grid-cols-3" : "sm:grid-cols-2"
                    }`}
                  >
                    <Field
                      label="Nom"
                      name="name"
                      autoComplete="name"
                      required
                      value={data.name}
                      onChange={update("name")}
                    />
                    <Field
                      label="Courriel"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={data.email}
                      onChange={update("email")}
                    />
                    {mode === "calendar" && (
                      <Field
                        label="Téléphone"
                        name="tel"
                        type="tel"
                        autoComplete="tel"
                        value={data.phone}
                        onChange={update("phone")}
                      />
                    )}
                  </div>
                  {mode === "message" && (
                    <div className="mt-4">
                      <Field
                        label="Votre message"
                        name="message"
                        multiline
                        value={data.message}
                        onChange={update("message")}
                      />
                    </div>
                  )}

                  {/* Champ leurre : masqué visuellement, ignoré au clavier et
                      par les lecteurs d'écran. */}
                  <div aria-hidden className="absolute -left-[9999px] top-0 h-0 w-0 overflow-hidden">
                    <label>
                      Ne pas remplir
                      <input
                        type="text"
                        name="website"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </label>
                  </div>
                </motion.div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-6 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-200/90"
                >
                  {error}{" "}
                  Besoin d&apos;aide&nbsp;?{" "}
                  <a
                    href="tel:+15142901648"
                    onClick={() => trackContactClick("phone")}
                    className="link-underline whitespace-nowrap text-white"
                  >
                    514 290-1648
                  </a>
                </div>
              )}

              {showFields && (
                <div ref={details} className="mt-6 flex scroll-mb-8 flex-col gap-5 sm:flex-row sm:items-center">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full shrink-0 rounded-full bg-white px-7 py-3.5 text-[15px] font-medium text-black transition-colors hover:bg-white/90 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                  >
                    {submitting
                      ? "Un instant…"
                      : mode === "calendar"
                        ? "Confirmer mon rendez-vous"
                        : "Envoyer"}
                  </button>
                  {/* Avis de collecte — la Loi 25 exige d'informer la personne
                      des fins de la collecte au moment où elle a lieu. */}
                  <p className="text-[12px] leading-relaxed text-white/45">
                    Vos coordonnées servent uniquement à{" "}
                    {mode === "calendar"
                      ? "organiser cet appel et à y donner suite"
                      : "vous répondre"}
                    .{" "}
                    <Link
                      href="/politique-de-confidentialite"
                      target="_blank"
                      className="link-underline text-white/65 hover:text-white"
                    >
                      Confidentialité
                    </Link>
                  </p>
                </div>
              )}
            </form>
          )}
        </motion.div>

        {/* Toutes les autres façons de nous joindre, sur une seule ligne. */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[14px] text-white/55">
          {!done && slots !== null && slots.length > 0 && (
            <button
              type="button"
              onClick={() => switchMode(mode === "calendar" ? "message" : "calendar")}
              className="link-underline py-1 text-white/85 hover:text-white"
            >
              {mode === "calendar"
                ? "Aucun moment ne convient ? Écrivez-nous"
                : "Choisir un moment dans le calendrier"}
            </button>
          )}
          <a
            href="tel:+15142901648"
            onClick={() => trackContactClick("phone")}
            className="link-underline py-1 hover:text-white"
          >
            514 290-1648
          </a>
          <a
            href="mailto:info@lavoiedigital.ca"
            onClick={() => trackContactClick("email")}
            className="link-underline py-1 hover:text-white"
          >
            info@lavoiedigital.ca
          </a>
        </div>
      </div>
    </section>
  );
}

/* ---------- Calendrier ---------- */

const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midi UTC : le même jour civil au Québec, quelle que soit la saison. */
const noon = (key: string) => new Date(`${key}T12:00:00Z`);

/** Quatre semaines de cinq jours par page : tout tient sur un téléphone. */
const PAGE_DAYS = 20;

const monthLong = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "UTC",
  month: "long",
});

const monthShort = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "UTC",
  month: "short",
});

function SlotPicker({
  slots,
  day,
  slot,
  onDay,
  onSlot,
}: {
  slots: string[];
  day: string;
  slot: string;
  onDay: (day: string) => void;
  onSlot: (slot: string) => void;
}) {
  const byDay = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots) {
      const key = dayKey(new Date(s));
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  }, [slots]);

  // Semaines complètes du lundi au vendredi, à partir de la première
  // disponibilité, prolongées jusqu'à remplir la dernière page.
  const days = useMemo(() => {
    const keys = [...byDay.keys()];
    const first = noon(keys[0]);
    const monday = first.getTime() - (first.getUTCDay() - 1) * DAY_MS;
    const last = noon(keys[keys.length - 1]);
    const out: string[] = [];
    for (let t = monday; t <= last.getTime() || out.length % PAGE_DAYS; t += DAY_MS) {
      const d = new Date(t);
      if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) {
        out.push(d.toISOString().slice(0, 10));
      }
    }
    return out;
  }, [byDay]);

  // La page découle du jour choisi. Les flèches mènent au premier jour libre
  // de la page voisine, en sautant une page sans disponibilité (vacances).
  const page = Math.floor(days.indexOf(day) / PAGE_DAYS);
  const visible = days.slice(page * PAGE_DAYS, (page + 1) * PAGE_DAYS);
  const open = days.filter((d) => byDay.has(d));
  const pageOf = (d: string) => Math.floor(days.indexOf(d) / PAGE_DAYS);
  const nextDay = open.find((d) => pageOf(d) > page);
  const prevPage = Math.max(...open.map(pageOf).filter((p) => p < page));
  const prevDay = open.find((d) => pageOf(d) === prevPage);
  const months = [
    ...new Set(visible.map((d) => monthLong.format(noon(d)))),
  ];

  return (
    <div className="grid gap-8 md:grid-cols-[1.15fr_1fr] md:gap-12">
      <div role="group" aria-label="Choisir un jour">
        <div className="mb-3 flex h-11 items-center justify-between">
          <p aria-live="polite" className="text-[16px] font-medium text-white first-letter:uppercase">
            {months.length > 1
              ? `${months[0]} – ${months[months.length - 1]}`
              : months[0]}
          </p>
          <div className="flex gap-1.5">
            <PageArrow label="Semaines précédentes" target={prevDay} onDay={onDay} flip />
            <PageArrow label="Semaines suivantes" target={nextDay} onDay={onDay} />
          </div>
        </div>
        <div aria-hidden className="grid grid-cols-5 gap-1.5 pb-2 text-center text-[12px] text-white/45">
          {WEEKDAYS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {visible.map((key, i) => {
            const date = noon(key);
            const available = byDay.has(key);
            const selected = key === day;
            const newMonth =
              i === 0 || visible[i - 1].slice(0, 7) !== key.slice(0, 7);
            return (
              <button
                key={key}
                type="button"
                disabled={!available}
                aria-pressed={selected}
                aria-label={formatDay(date)}
                onClick={() => onDay(key)}
                className={`flex h-14 flex-col items-center justify-center rounded-xl text-[16px] font-medium leading-tight transition-colors ${
                  selected
                    ? "bg-white text-black"
                    : available
                      ? "bg-white/[0.07] text-white hover:bg-white/[0.15]"
                      : "text-white/25"
                }`}
              >
                {date.getUTCDate()}
                {newMonth && (
                  <span className="text-[11px] font-normal opacity-65">
                    {monthShort.format(date)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Décalage de la barre des mois : les heures s'alignent sur les jours. */}
      <div role="group" aria-label="Choisir une heure" className="md:pt-14">
        <p className="pb-2 text-[12px] text-white/45">
          <span className="inline-block text-white/85 first-letter:uppercase">
            {formatDay(noon(day))}
          </span>
          , heure du Québec
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {(byDay.get(day) ?? []).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === slot}
              onClick={() => onSlot(s)}
              className={`h-14 rounded-xl border text-[15px] font-medium transition-colors ${
                s === slot
                  ? "border-white bg-white text-black"
                  : "border-white/15 text-white hover:border-white/40 hover:bg-white/[0.06]"
              }`}
            >
              {formatTime(new Date(s))}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function PageArrow({
  label,
  target,
  onDay,
  flip = false,
}: {
  label: string;
  target: string | undefined;
  onDay: (day: string) => void;
  flip?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!target}
      onClick={() => target && onDay(target)}
      className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 text-white transition-colors hover:border-white/40 hover:bg-white/[0.06] disabled:pointer-events-none disabled:opacity-25"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden className={flip ? "rotate-180" : ""}>
        <path d="M5 1l6 6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function LoadingView() {
  return (
    <div role="status" className="grid gap-8 md:grid-cols-[1.15fr_1fr] md:gap-12">
      <span className="sr-only">Chargement des disponibilités…</span>
      {[5, 2].map((cols) => (
        <div
          key={cols}
          aria-hidden
          className="grid gap-1.5 motion-safe:animate-pulse md:pt-[5.25rem]"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
        >
          {Array.from({ length: cols * 4 }, (_, i) => (
            <div key={i} className="h-14 rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ---------- Champ ---------- */

function Field({
  label,
  name,
  value,
  onChange,
  type = "text",
  autoComplete,
  multiline = false,
  required = false,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  multiline?: boolean;
  required?: boolean;
}) {
  // 16 px : en dessous, Safari sur iPhone zoome la page à chaque champ touché.
  const cls =
    "w-full rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-[16px] text-white outline-none transition-colors focus:border-white/45 focus:bg-white/[0.06]";
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-white/65">
        {label}
        {!required && <span className="text-white/40"> (facultatif)</span>}
      </span>
      {multiline ? (
        <textarea
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={4}
          className={cls + " resize-none"}
        />
      ) : (
        <input
          name={name}
          type={type}
          autoComplete={autoComplete}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cls}
        />
      )}
    </label>
  );
}

/* ---------- Succès ---------- */

function SuccessView({
  done,
  name,
  email,
}: {
  done: Done;
  name: string;
  email: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Le formulaire vient de disparaître : sans ça, le focus tombe dans le vide
  // et un lecteur d'écran n'annonce jamais la confirmation.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const firstName = name.trim().split(/\s+/)[0];
  const address = <span className="break-all text-white/90">{email.trim()}</span>;

  return (
    <div className="flex flex-col items-center py-8 text-center">
      <h3
        ref={heading}
        tabIndex={-1}
        className="text-[clamp(1.7rem,3vw,2.3rem)] font-semibold tracking-tight text-white outline-none"
      >
        {done.mode === "calendar"
          ? `C'est réservé, ${firstName}.`
          : `Merci, ${firstName}.`}
      </h3>
      {done.mode === "calendar" ? (
        <>
          <p className="mt-4 text-[18px] text-white">
            <span className="inline-block first-letter:uppercase">
              {formatDay(new Date(done.slot))}
            </span>{" "}
            à {formatTime(new Date(done.slot))}
            <span className="text-white/50"> (heure du Québec)</span>
          </p>
          {done.joinUrl && (
            <a
              href={done.joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-7 rounded-full bg-white px-7 py-3.5 text-[15px] font-medium text-black transition-colors hover:bg-white/90"
            >
              Ouvrir le lien Teams
            </a>
          )}
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-white/60">
            L&apos;invitation avec le lien Teams part à {address}. Vérifiez vos
            indésirables si vous ne la voyez pas d&apos;ici quelques minutes.
          </p>
        </>
      ) : (
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/60">
          On a bien reçu votre message. On vous répond à {address}{" "}
          sous 24&nbsp;heures.
        </p>
      )}
    </div>
  );
}
