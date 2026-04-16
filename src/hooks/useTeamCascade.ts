'use client';

import { useEffect, useState } from 'react';
import type { FmvDivision, FmvGrupo, FmvClasificacion } from '@/services/fmv/types';

export type CascadeStatus = 'idle' | 'loading' | 'error';

export interface UseTeamCascadeResult {
  competicionId: string;
  setCompeticionId: (id: string) => void;
  divisiones: FmvDivision[];
  divisionId: string;
  setDivisionId: (id: string) => void;
  divStatus: CascadeStatus;
  grupos: FmvGrupo[];
  grupoId: string;
  setGrupoId: (id: string) => void;
  grupoStatus: CascadeStatus;
  clasificacion: FmvClasificacion[];
  clsStatus: CascadeStatus;
}

export function useTeamCascade(): UseTeamCascadeResult {
  const [competicionId, setCompeticionId] = useState('');

  const [divisiones, setDivisiones] = useState<FmvDivision[]>([]);
  const [divisionId, setDivisionId] = useState('');
  const [divStatus, setDivStatus] = useState<CascadeStatus>('idle');

  const [faseId, setFaseId] = useState('');
  const [grupos, setGrupos] = useState<FmvGrupo[]>([]);
  const [grupoId, setGrupoId] = useState('');
  const [grupoStatus, setGrupoStatus] = useState<CascadeStatus>('idle');

  const [clasificacion, setClasificacion] = useState<FmvClasificacion[]>([]);
  const [clsStatus, setClsStatus] = useState<CascadeStatus>('idle');

  // Category → divisions
  useEffect(() => {
    if (!competicionId) {
      setDivisiones([]); setDivisionId('');
      return;
    }
    setDivStatus('loading');
    setDivisiones([]); setDivisionId('');
    setFaseId(''); setGrupos([]); setGrupoId('');
    setClasificacion([]);

    fetch(`/api/fmv/divisiones?competicionId=${competicionId}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data: FmvDivision[]) => { setDivisiones(data); setDivStatus('idle'); })
      .catch(() => setDivStatus('error'));
  }, [competicionId]);

  // Division → auto-resolve Liga phase → groups
  useEffect(() => {
    if (!divisionId) {
      setFaseId(''); setGrupos([]); setGrupoId('');
      return;
    }
    setGrupoStatus('loading');
    setFaseId(''); setGrupos([]); setGrupoId('');
    setClasificacion([]);

    fetch(`/api/fmv/fases?divisionId=${divisionId}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((fases: { id: string; nombre: string }[]) => {
        const liga = fases.find(f => f.nombre.toLowerCase().includes('liga')) ?? fases[0];
        if (!liga) { setGrupoStatus('idle'); return; }
        setFaseId(liga.id);
        return fetch(`/api/fmv/grupos?faseId=${liga.id}`)
          .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
          .then((data: FmvGrupo[]) => { setGrupos(data); setGrupoStatus('idle'); });
      })
      .catch(() => setGrupoStatus('error'));
  }, [divisionId]);

  // Group → standings
  useEffect(() => {
    if (!grupoId) { setClasificacion([]); return; }
    setClsStatus('loading');
    setClasificacion([]);

    fetch(`/api/fmv/clasificacion?grupoId=${grupoId}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((data: FmvClasificacion[]) => { setClasificacion(data); setClsStatus('idle'); })
      .catch(() => setClsStatus('error'));
  }, [grupoId]);

  return {
    competicionId, setCompeticionId,
    divisiones, divisionId, setDivisionId, divStatus,
    grupos, grupoId, setGrupoId, grupoStatus,
    clasificacion, clsStatus,
  };
}
