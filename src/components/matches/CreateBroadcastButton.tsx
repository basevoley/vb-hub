'use client';

import { useState, useEffect } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { CreateBroadcastModal } from './CreateBroadcastModal';

interface Props {
  matchId: string;
  homeTeamName: string;
  awayTeamName: string;
  competitionName: string | null;
  scheduledDate: string | null;
  fmvContext?: { fmvMatchId: string };
}

export function CreateBroadcastButton(props: Props) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    );
    supabase.auth.getUser().then(({ data }) => {
      setIsLoggedIn(!!data.user);
    });
  }, []);

  if (!isLoggedIn) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
      >
        Crear emisión
      </button>
      {open && (
        <CreateBroadcastModal
          {...props}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
