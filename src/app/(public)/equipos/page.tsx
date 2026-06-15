import { TeamBrowser } from '@/components/equipos/TeamBrowser';

export const metadata = { title: 'Equipos — BaseVoley' };

export default function EquiposPage() {
  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Equipos</h1>
      <p className="text-muted-foreground mb-8">
        Busca tu equipo para ver su clasificación y partidos.
      </p>
      <TeamBrowser />
    </div>
  );
}
