import { GroupSelector } from '@/components/ligas/GroupSelector';

export const metadata = { title: 'Competiciones federadas — BaseVoley' };

export default function LigasPage() {
  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Competiciones federadas</h1>
      <p className="text-muted-foreground mb-8">
        Selecciona una federación y una competición para encontrar el grupo que buscas.
      </p>
      <GroupSelector />
    </div>
  );
}
