import Link from 'next/link';
import { ShieldX, Ticket, ArrowRight, PenSquare, Home } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Accès refusé',
  description: 'Vous n\'avez pas les autorisations nécessaires pour accéder à cette page.',
};

// Messages contextualisés selon le motif de redirection depuis le middleware
const REASON_COPY = {
  studio: {
    title: 'Accès réservé aux auteurs',
    description:
      'Votre compte ne dispose pas encore du rôle auteur sur Ayibuzz Media. Contactez un administrateur pour activer votre accès au studio.',
    ctaHref: '/articles',
    ctaLabel: 'Lire les articles',
    ctaNote: 'Vous pouvez continuer à découvrir, aimer et commenter les articles publiés.',
  },
  admin: {
    title: 'Espace administrateur protégé',
    description:
      'Cette section est strictement réservée aux administrateurs d\'Ayibuzz Media.',
    ctaHref: '/',
    ctaLabel: 'Retour à l\'accueil',
    ctaNote: 'Si vous pensez qu\'il s\'agit d\'une erreur, reconnectez-vous avec votre compte administrateur.',
  },
  ticket: {
    title: 'Accès Non Autorisé',
    description:
      'Vous n\'avez pas de billet valide pour accéder au flux en direct. Réservez votre place pour profiter de l\'événement Ayibuzz Media.',
    ctaHref: '/events',
    ctaLabel: 'Réserver un billet',
    ctaNote:
      'Vous avez déjà un billet ? Assurez-vous d\'être connecté avec la même adresse e-mail utilisée lors de la réservation.',
  },
} as const;

export default async function UnauthorizedPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const copy =
    reason === 'studio'
      ? REASON_COPY.studio
      : reason === 'admin'
        ? REASON_COPY.admin
        : REASON_COPY.ticket;

  return (
    <div className="min-h-[calc(100dvh-72px)] flex items-center justify-center p-md md:p-lg bg-[var(--gradient-hero)] relative">
      <div className="orb w-[500px] h-[500px] bg-red-500/5 -top-[100px] -right-[100px]" />
      <div className="orb w-[300px] h-[300px] bg-[rgba(14,26,212,0.05)] -bottom-[50px] -left-[50px]" />

      <div className="glass-strong animate-fade-in rounded-2xl p-lg md:p-xl w-full max-w-[520px] relative z-[1] text-center">
        <div className="w-[72px] h-[72px] rounded-full bg-red-500/10 border-2 border-red-500/20 flex items-center justify-center mx-auto mb-lg">
          <ShieldX size={32} color="var(--brand-danger)" />
        </div>

        <h1 className="font-display text-2xl md:text-3xl font-black mb-sm text-[var(--text-primary)]">
          {copy.title}
        </h1>

        <p className="text-[var(--text-muted)] text-sm md:text-base leading-relaxed mb-lg max-w-[380px] mx-auto">
          {copy.description}
        </p>

        <div className="flex flex-col gap-sm items-center">
          <Link
            href={copy.ctaHref}
            className="btn-primary no-underline text-sm md:text-base py-3.5 px-8 inline-flex items-center gap-sm"
          >
            {reason === 'studio' ? (
              <PenSquare size={18} />
            ) : reason === 'admin' ? (
              <Home size={18} />
            ) : (
              <Ticket size={18} />
            )}{' '}
            {copy.ctaLabel} <ArrowRight size={16} />
          </Link>

          {copy.ctaHref !== '/' && (
            <Link href="/" className="btn-ghost no-underline text-xs md:text-sm text-[var(--text-muted)]">
              Retour à l&apos;accueil
            </Link>
          )}
        </div>

        <div className="mt-lg p-4 bg-[rgba(14,26,212,0.04)] rounded-xl border border-[var(--border-subtle)]">
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">{copy.ctaNote}</p>
        </div>
      </div>
    </div>
  );
}
