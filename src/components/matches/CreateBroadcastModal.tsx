'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface ConnectedAccount {
  id: string;
  platform: string;
  account_name: string;
  account_avatar: string | null;
}

interface BroadcastSuccess {
  watchUrl: string;
  streamKey: string;
}

interface Props {
  matchId: string;
  homeTeamName: string;
  awayTeamName: string;
  competitionName: string | null;
  scheduledDate: string | null;
  fmvContext?: { fmvMatchId: string };
  onClose: () => void;
}

function buildTitle(home: string, away: string, competition: string | null): string {
  return competition ? `${competition}: ${home} vs ${away}` : `${home} vs ${away}`;
}

function buildDescription(home: string, away: string): string {
  return `Retransmisión en directo del partido ${home} vs ${away}.\n\nSigue el marcador en tiempo real en BaseVoley.`;
}

export function CreateBroadcastModal({
  matchId,
  homeTeamName,
  awayTeamName,
  competitionName,
  scheduledDate,
  fmvContext,
  onClose,
}: Props) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);

  const [accountId, setAccountId] = useState('');
  const [scheduledAt, setScheduledAt] = useState(scheduledDate ?? '');
  const [title, setTitle] = useState(buildTitle(homeTeamName, awayTeamName, competitionName));
  const [description, setDescription] = useState(buildDescription(homeTeamName, awayTeamName));
  const [privacyStatus, setPrivacyStatus] = useState<'public' | 'unlisted' | 'private'>('public');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<BroadcastSuccess | null>(null);

  useEffect(() => {
    fetch('/api/user/connected-accounts')
      .then(r => r.json())
      .then((data: unknown) => {
        const list = Array.isArray(data) ? (data as ConnectedAccount[]) : [];
        setAccounts(list);
        if (list.length > 0) setAccountId(list[0].id);
      })
      .catch(() => setAccounts([]))
      .finally(() => setAccountsLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const endpoint = fmvContext ? '/api/matches/new/streams' : `/api/matches/${matchId}/streams`;

    const body = {
      accountId,
      scheduledAt: new Date(scheduledAt).toISOString(),
      title,
      description,
      privacyStatus,
      ...(fmvContext && {
        fmvMatchId:      fmvContext.fmvMatchId,
        homeTeamName,
        awayTeamName,
        competitionName: competitionName ?? undefined,
      }),
    };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({})) as { error?: string };
        setError(errBody.error ?? 'Error al crear la emisión');
        return;
      }

      const data = await res.json() as BroadcastSuccess;
      setSuccess(data);
      router.refresh();
    } catch {
      setError('Error de conexión. Inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-lg border shadow-lg w-full max-w-md">
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b">
          <h2 className="text-lg font-semibold">Crear emisión programada</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        <div className="px-6 py-4">
          {success ? (
            <div className="space-y-4">
              <p className="text-sm text-green-700 dark:text-green-300 font-medium">
                ¡Emisión creada correctamente!
              </p>
              <div className="space-y-2 text-sm">
                <p>
                  <span className="font-medium">URL de emisión: </span>
                  <a
                    href={success.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline break-all"
                  >
                    {success.watchUrl}
                  </a>
                </p>
                <p>
                  <span className="font-medium">Clave de stream: </span>
                  <code className="bg-muted px-1.5 py-0.5 rounded text-xs break-all">{success.streamKey}</code>
                </p>
              </div>
              <button
                onClick={onClose}
                className="w-full rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
              >
                Cerrar
              </button>
            </div>
          ) : accountsLoading ? (
            <p className="text-sm text-muted-foreground py-4">Cargando cuentas…</p>
          ) : accounts.length === 0 ? (
            <div className="space-y-3 py-2">
              <p className="text-sm text-muted-foreground">
                Necesitas conectar una cuenta de YouTube antes de crear una emisión.
              </p>
              <a
                href="/cuenta"
                className="inline-flex items-center text-sm underline underline-offset-2 hover:text-foreground transition-colors"
              >
                Ir a Mi cuenta →
              </a>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="account">Cuenta de YouTube</label>
                <select
                  id="account"
                  value={accountId}
                  onChange={e => setAccountId(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  required
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.account_name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="scheduledAt">Fecha y hora</label>
                <input
                  id="scheduledAt"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={e => setScheduledAt(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="title">Título</label>
                <input
                  id="title"
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="description">Descripción</label>
                <textarea
                  id="description"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={3}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="privacy">Privacidad</label>
                <select
                  id="privacy"
                  value={privacyStatus}
                  onChange={e => setPrivacyStatus(e.target.value as typeof privacyStatus)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="public">Público</option>
                  <option value="unlisted">No listado</option>
                  <option value="private">Privado</option>
                </select>
              </div>

              {error && (
                <p className="text-sm text-destructive">{error}</p>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {loading ? 'Creando…' : 'Crear emisión'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
