'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

interface MatchScores {
  teamA: number;
  teamB: number;
}

interface LiveMatchData {
  scores: MatchScores;
  setsWon: MatchScores;
  matchPhase: string;
  currentServer: 'teamA' | 'teamB' | null;
}

interface Props {
  websocketKey: string;
  socketServerUrl: string;
  homeTeamName: string;
  awayTeamName: string;
}

const HANDSHAKE_TIMEOUT_MS = 5000;

export function LiveScoreWidget({ websocketKey, socketServerUrl, homeTeamName, awayTeamName }: Props) {
  const [live, setLive] = useState<LiveMatchData | null>(null);
  const [status, setStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(socketServerUrl, {
      query: { key: websocketKey },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    const timeout = setTimeout(() => {
      if (status === 'connecting') setStatus('offline');
    }, HANDSHAKE_TIMEOUT_MS);

    socket.on('connect', () => {
      socket.emit('handshake', { key: websocketKey });
    });

    socket.on('handshake-response', (data: { matchData?: LiveMatchData }) => {
      clearTimeout(timeout);
      if (data?.matchData) {
        setLive(data.matchData);
        setStatus('live');
      } else {
        setStatus('offline');
      }
    });

    socket.on('matchData', (data: LiveMatchData) => {
      setLive(data);
      setStatus('live');
    });

    socket.on('disconnect', () => setStatus('offline'));

    return () => {
      clearTimeout(timeout);
      socket.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [websocketKey, socketServerUrl]);

  if (status === 'connecting') {
    return (
      <div className="rounded-lg border bg-card p-4 text-center text-sm text-muted-foreground animate-pulse">
        Comprobando retransmisión en directo…
      </div>
    );
  }

  if (status === 'offline' || !live) return null;

  const homeServer = live.currentServer === 'teamA';
  const awayServer = live.currentServer === 'teamB';

  return (
    <div className="rounded-lg border-2 border-red-500/70 bg-card p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500 px-2 py-0.5 text-xs font-semibold text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
          EN DIRECTO
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{homeTeamName} {homeServer && '▶'}</p>
        </div>

        <div className="shrink-0 text-center">
          <div className="text-3xl font-bold tabular-nums">
            {live.scores.teamA} – {live.scores.teamB}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            Sets: {live.setsWon.teamA} – {live.setsWon.teamB}
          </div>
        </div>

        <div className="flex-1 min-w-0 text-right">
          <p className="text-sm font-medium truncate">{awayServer && '◀'} {awayTeamName}</p>
        </div>
      </div>
    </div>
  );
}
