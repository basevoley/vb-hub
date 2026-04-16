'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  grupoId: string;
  teamId: string;
}

export function RemoveTeamButton({ grupoId, teamId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleRemove = async () => {
    if (!confirm('¿Dejar de seguir este equipo?')) return;
    setLoading(true);
    await fetch(`/api/user/teams?grupoId=${grupoId}&teamId=${teamId}`, { method: 'DELETE' });
    setLoading(false);
    router.refresh();
  };

  return (
    <button
      onClick={handleRemove}
      disabled={loading}
      className="text-xs text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
    >
      {loading ? '…' : 'Dejar de seguir'}
    </button>
  );
}
