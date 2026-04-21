'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  accountId: string;
}

export function DisconnectAccountButton({ accountId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleDisconnect = async () => {
    if (!confirm('¿Desconectar esta cuenta de YouTube?')) return;
    setLoading(true);
    await fetch(`/api/user/connected-accounts?accountId=${accountId}`, { method: 'DELETE' });
    setLoading(false);
    router.refresh();
  };

  return (
    <button
      onClick={handleDisconnect}
      disabled={loading}
      className="text-xs text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 shrink-0"
    >
      {loading ? '…' : 'Desconectar'}
    </button>
  );
}
