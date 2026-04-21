import { createClient } from '@/lib/supabase/server';
import { ConnectedAccountsList } from '@/components/account/ConnectedAccountsList';

interface Props {
  searchParams: Promise<{ connected?: string; error?: string }>;
}

interface StoredAccount {
  id: string;
  platform: string;
  account_name: string;
  account_avatar: string | null;
  expires_at: string | null;
}

export const metadata = { title: 'Mi cuenta — BaseVoley' };

export default async function CuentaPage({ searchParams }: Props) {
  const { connected, error } = await searchParams;

  const supabase = await createClient();
  const { data: accounts } = await supabase
    .from('user_connected_accounts')
    .select('id, platform, account_name, account_avatar, expires_at')
    .order('created_at') as { data: StoredAccount[] | null };

  return (
    <div className="container mx-auto px-4 py-10 max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight mb-8">Mi cuenta</h1>

      {connected === 'true' && (
        <div className="mb-6 rounded-md bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 px-4 py-3 text-sm text-green-800 dark:text-green-200">
          Cuenta de YouTube conectada correctamente.
        </div>
      )}

      {error && (
        <div className="mb-6 rounded-md bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
          {error === 'state_mismatch' && 'Error de seguridad al conectar. Inténtalo de nuevo.'}
          {error === 'missing_code' && 'No se recibió el código de autorización.'}
          {error === 'oauth_failed' && 'Error al conectar con YouTube. Inténtalo de nuevo.'}
          {!['state_mismatch', 'missing_code', 'oauth_failed'].includes(error) && 'Error desconocido.'}
        </div>
      )}

      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Plataformas conectadas</h2>
          <a
            href="/api/auth/youtube"
            className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent transition-colors"
          >
            + Conectar YouTube
          </a>
        </div>
        <ConnectedAccountsList accounts={accounts ?? []} />
      </section>
    </div>
  );
}
