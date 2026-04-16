import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCompeticiones } from '@/services/fmv/api';
import { TeamPicker } from '@/components/onboarding/TeamPicker';

export const metadata = { title: 'Elige tu equipo — BaseVoley' };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const competiciones = await getCompeticiones('1').catch(() => []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-start p-6 pt-16">
      <div className="w-full max-w-2xl space-y-8">
        <div className="text-center">
          <Link href="/" className="text-2xl font-bold tracking-tight">BaseVoley</Link>
          <h1 className="mt-4 text-xl font-semibold">¿Con qué equipo quieres empezar?</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Selecciona tu equipo para personalizar tu espacio con su clasificación y partidos.
          </p>
        </div>

        <TeamPicker initialCompeticiones={competiciones} redirectTo="/inicio" />

        <div className="text-center">
          <Link href="/inicio" className="text-sm text-muted-foreground hover:text-foreground underline-offset-4 hover:underline">
            Saltar por ahora
          </Link>
        </div>
      </div>
    </div>
  );
}
