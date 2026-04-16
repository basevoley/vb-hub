import { getCompeticiones } from '@/services/fmv/api';
import { GroupSelector } from '@/components/ligas/GroupSelector';

export const metadata = { title: 'Ligas — BaseVoley' };

export default async function LigasPage() {
  // Pre-load Federadas (id=1) categories on the server
  const competiciones = await getCompeticiones('1').catch(() => []);

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Ligas</h1>
      <p className="text-muted-foreground mb-8">
        Selecciona una categoría para encontrar el grupo que buscas.
      </p>
      <GroupSelector initialCompeticiones={competiciones} />
    </div>
  );
}
