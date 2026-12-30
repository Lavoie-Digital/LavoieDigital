"use client";

import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import Image from "next/image";
import ConstellationField from "./ConstellationField";
import { GoogleRatingPill } from "./GoogleRating";
import MagneticButton from "./MagneticButton";

export default function Hero() {
  // Mouse parallax
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const smx = useSpring(mx, { stiffness: 80, damping: 18, mass: 0.6 });
  const smy = useSpring(my, { stiffness: 80, damping: 18, mass: 0.6 });

  // Rotate logo & shapes off the mouse
  const rotateY = useTransform(smx, [-0.5, 0.5], [-14, 14]);
  const rotateX = useTransform(smy, [-0.5, 0.5], [10, -10]);
  const orb1X = useTransform(smx, [-0.5, 0.5], [-40, 40]);
  const orb1Y = useTransform(smy, [-0.5, 0.5], [-20, 20]);
  const orb2X = useTransform(smx, [-0.5, 0.5], [30, -30]);
  const orb2Y = useTransform(smy, [-0.5, 0.5], [20, -20]);

  const onMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <section
      onMouseMove={onMouseMove}
      onMouseLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      className="relative min-h-[100svh] w-full overflow-hidden"
    >
      {/* Maille de points blancs réactive au curseur */}
      <ConstellationField />

      {/* Scrim central : la maille reste lisible sur les bords, le titre garde
          son contraste au centre. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            "radial-gradient(ellipse 62% 52% at 50% 50%, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.45) 45%, transparent 72%)",
        }}
      />

      {/* Mouse spotlight overlay */}
      <div className="spotlight pointer-events-none absolute inset-0 z-[1]" />

      {/*
        Tout l'écart mobile/desktop de ce bloc existe pour une raison : le hero
        doit tenir dans un seul écran de téléphone, boutons et pastille Google
        comprises. La barre de navigation fixe fait environ 64 px, donc `pt-20`
        suffit à la dégager — `pt-28` laissait 48 px de vide pur.
      */}
      <div className="relative z-10 mx-auto flex min-h-[100svh] max-w-[1400px] flex-col items-center justify-center px-6 pt-20 pb-12 text-center sm:px-10 sm:pt-28 sm:pb-20">
        {/* Tech masthead — live signal · metadata · cursor */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="mb-6 inline-flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.3em] text-white/55 sm:mb-12"
        >
          {/* Live signal bars */}
          <span className="flex items-end gap-[2px]" aria-hidden>
            {[5, 8, 11].map((h, i) => (
              <motion.span
                key={i}
                animate={{ opacity: [0.25, 1, 0.25] }}
                transition={{
                  duration: 1.8,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: i * 0.22,
                }}
                className="w-[2px] rounded-[1px] bg-white/75"
                style={{ height: h }}
              />
            ))}
          </span>

          {/* Metadata with discrete holographic sweep */}
          <span className="relative flex items-center gap-3 overflow-hidden whitespace-nowrap py-1">
            <motion.span
              aria-hidden
              initial={{ x: "-110%", opacity: 1 }}
              animate={{ x: "220%", opacity: [1, 1, 0] }}
              transition={{
                duration: 2.4,
                delay: 0.6,
                ease: "easeInOut",
                times: [0, 0.85, 1],
              }}
              className="pointer-events-none absolute inset-y-0 w-1/3"
              style={{
                background:
                  "linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)",
                mixBlendMode: "overlay",
              }}
            />
            <span className="text-white/80">N°001</span>
            <span className="text-white/20">/</span>
            <span>Studio · Code &amp; Web</span>
            <span className="hidden text-white/20 sm:inline">/</span>
            <span className="hidden sm:inline">Québec, CA</span>
            <span className="hidden text-white/20 sm:inline">/</span>
            <span className="hidden sm:inline">MMXXVI</span>
          </span>

          {/* Decorative hairline */}
          <motion.span
            aria-hidden
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{
              duration: 0.9,
              delay: 0.4,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "left" }}
            className="hidden h-px w-10 bg-gradient-to-r from-white/30 to-transparent sm:block"
          />

          {/* Blinking terminal cursor */}
          <motion.span
            aria-hidden
            animate={{ opacity: [1, 1, 0, 0] }}
            transition={{
              duration: 1.1,
              repeat: Infinity,
              times: [0, 0.5, 0.5, 1],
              ease: "linear",
            }}
            className="inline-block h-3 w-[6px] bg-white/70"
          />
        </motion.div>

        {/* 3D Floating logo */}
        {/* La plaque est purement décorative (`aria-hidden`), donc c'est le
            premier poste qu'on réduit quand la place manque : sur mobile elle
            passe de 128 à 80 px de logo, ce qui libère une cinquantaine de
            pixels sans rien retirer au message. */}
        <div
          className="relative mb-6 [perspective:1400px] sm:mb-12"
          aria-hidden="true"
        >
          {/* Orbiting glass shapes */}
          <motion.div
            style={{ x: orb1X, y: orb1Y }}
            className="pointer-events-none absolute -top-10 -left-24 hidden h-40 w-40 sm:block"
          >
            <div
              className="h-full w-full rounded-[28px] border border-white/15 bg-gradient-to-br from-white/15 to-white/[0.02] backdrop-blur-xl"
              style={{
                transform: "rotateZ(-12deg)",
                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,0.18), 0 30px 80px -20px rgba(0,0,0,0.7)",
              }}
            />
          </motion.div>

          <motion.div
            style={{ x: orb2X, y: orb2Y }}
            className="pointer-events-none absolute -bottom-12 -right-28 hidden h-44 w-44 sm:block"
          >
            <div
              className="h-full w-full rounded-full border border-white/15 bg-gradient-to-br from-white/15 to-white/[0.02] backdrop-blur-xl"
              style={{
                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,0.18), 0 30px 80px -20px rgba(0,0,0,0.7)",
              }}
            />
          </motion.div>

          {/* Logo plate */}
          <motion.div
            initial={{ opacity: 0, scale: 0.85, rotateX: -20 }}
            animate={{ opacity: 1, scale: 1, rotateX: 0 }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
            style={{
              rotateX,
              rotateY,
              transformStyle: "preserve-3d",
            }}
            className="relative inline-block will-change-transform"
          >
            <div
              className="relative rounded-3xl border border-white/10 p-4 sm:p-8"
              style={{
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.02) 100%)",
                backdropFilter: "blur(24px) saturate(180%)",
                boxShadow:
                  "inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -1px 0 rgba(255,255,255,0.04), 0 40px 100px -20px rgba(0,0,0,0.8), 0 0 60px -10px rgba(232,240,255,0.15)",
              }}
            >
              <Image
                src="/logo.png"
                alt="Lavoie Digital"
                width={420}
                height={420}
                priority
                className="h-20 w-20 object-contain sm:h-44 sm:w-44"
                style={{ transform: "translateZ(40px)" }}
              />
              {/* Glossy reflection */}
              <div
                className="pointer-events-none absolute inset-0 rounded-3xl"
                style={{
                  background:
                    "linear-gradient(110deg, transparent 35%, rgba(255,255,255,0.08) 50%, transparent 65%)",
                }}
              />
            </div>
          </motion.div>
        </div>

        {/* Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="display text-balance text-[clamp(2.35rem,8vw,7rem)] text-white"
        >
          On code,{" "}
          <span className="shine inline-block">vous grandissez.</span>
          {/* Inside the h1 on purpose: the slogan carries the brand but no
              keyword, so the descriptive line rides along in the same heading.
              Visitors read the slogan first, crawlers get both. */}
          <span className="mt-4 block text-[clamp(1.05rem,2.3vw,1.5rem)] font-medium leading-snug tracking-tight text-white/45 sm:mt-7">
            Création de sites web et d&apos;applications au Québec.
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="text-pretty mx-auto mt-5 max-w-2xl text-[15px] leading-relaxed text-white/60 sm:mt-8 sm:text-xl"
        >
          Pour les entrepreneurs et les PME du Québec. Code production,
          esthétique hors du commun, suivi client&nbsp;illimité — et des sites
          conçus pour être trouvés sur Google comme dans les réponses des IA.
        </motion.p>

        {/* Preuve sociale juste avant les CTA. Note et nombre d'avis sont
            calculés depuis les avis Google réels. */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="mt-6 sm:mt-10"
        >
          <GoogleRatingPill />
        </motion.div>

        {/* CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.68, ease: [0.22, 1, 0.36, 1] }}
          className="mt-5 flex flex-col items-center gap-3 sm:mt-8 sm:flex-row sm:gap-4"
        >
          <MagneticButton href="#booking">
            Réserver un appel gratuit
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden
            >
              <path
                d="M1 7h12m0 0L7 1m6 6l-6 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </MagneticButton>
          <MagneticButton href="/services" variant="ghost">
            Voir nos services
          </MagneticButton>
        </motion.div>

        {/* Indice de défilement, desktop seulement : sur mobile il disputait la
            place aux CTA dans un hero déjà juste, et le geste de défiler n'a pas
            besoin d'être enseigné sur un téléphone. */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1, delay: 1.2 }}
          className="absolute bottom-8 left-1/2 hidden -translate-x-1/2 text-[10px] uppercase tracking-[0.3em] text-white/35 sm:block"
        >
          <div className="flex flex-col items-center gap-2">
            <span>Défilez</span>
            <motion.div
              animate={{ y: [0, 6, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              className="h-6 w-px bg-gradient-to-b from-white/40 to-transparent"
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
