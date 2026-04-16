import { createClient } from '@/lib/supabase/server';

export default async function InicioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <div className="container mx-auto px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight mb-2">Mi espacio</h1>
      <p className="text-muted-foreground mb-6">
        Bienvenido, <span className="text-foreground font-medium">{user?.email}</span>
      </p>
      <p className="text-muted-foreground">
        Próximamente — equipos que sigues, próximos partidos y eventos relevantes.
      </p>
    </div>
  );
}
