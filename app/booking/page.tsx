import type { Metadata } from "next";
import Booking from "../_components/Booking";

const DESCRIPTION =
  "Choisissez un moment en après-midi pour un appel découverte gratuit de 30 minutes sur Teams, sans engagement. Lien de rencontre envoyé immédiatement.";

export const metadata: Metadata = {
  title: "Réserver un appel — Consultation gratuite",
  description: DESCRIPTION,
  alternates: { canonical: "/booking" },
  keywords: [
    "réserver appel agence web Québec",
    "consultation projet web gratuite",
    "devis site web Québec",
    "contacter développeur web Québec",
    "appel découverte agence web",
  ],
  openGraph: {
    title: "Réserver un appel — Lavoie Digital",
    description: DESCRIPTION,
    url: "/booking",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Réserver un appel — Lavoie Digital",
    description: DESCRIPTION,
  },
};

export default function BookingPage() {
  return (
    <>
      <div className="h-16" />
      {/* Pas de navigation de fin de page : ici, la seule suite est de réserver. */}
      <Booking />
    </>
  );
}
