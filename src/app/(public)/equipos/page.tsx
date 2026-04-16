import { getCompeticiones } from '@/services/fmv/api';
import { TeamBrowser } from '@/components/equipos/TeamBrowser';

export const metadata = { title: 'Equipos — BaseVoley' };

export default async function EquiposPage() {
  const competiciones = await getCompeticiones('1').catch(() => []);

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Equipos</h1>
      <p className="text-muted-foreground mb-8">
        Busca tu equipo para ver su clasificación y partidos.
      </p>
      <TeamBrowser initialCompeticiones={competiciones} />
    </div>
  );
}
