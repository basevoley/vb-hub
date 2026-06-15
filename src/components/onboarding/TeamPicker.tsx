'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TeamSelector } from '@/components/team-selector/TeamSelector';
import type { TeamRow } from '@/hooks/useGroupCascade';

interface Props {
  redirectTo?: string;
  onSaved?: (teamId: string, teamName: string) => void;
}

export function TeamPicker({ redirectTo = '/inicio', onSaved }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [savedTeamId, setSavedTeamId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  const handleSelect = async (team: TeamRow) => {
    setSaving(true);
    setSaveError('');
    const res = await fetch('/api/user/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: team.id, teamName: team.nombre }),
    });
    setSaving(false);
    if (!res.ok) {
      setSaveError('No se pudo guardar el equipo. Inténtalo de nuevo.');
      return;
    }
    setSavedTeamId(team.id);
    onSaved?.(team.id, team.nombre);
    if (redirectTo) router.push(redirectTo);
  };

  return (
    <div className="space-y-4">
      <TeamSelector
        onSelect={handleSelect}
        selectedTeamId={savedTeamId}
        saving={saving}
      />
      {saveError && <p className="text-sm text-destructive">{saveError}</p>}
    </div>
  );
}
