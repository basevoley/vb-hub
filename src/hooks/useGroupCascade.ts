'use client';

import { useEffect, useState } from 'react';

export type CascadeStatus = 'idle' | 'loading' | 'error';

export interface Categoria { id: string; nombre: string; genero: string; tipo: string }
export interface Competicion { id: string; nombre: string }
export interface TeamRow { id: string; nombre: string; logo: string | null; color_local: string | null }

export interface UseGroupCascadeResult {
  categorias: Categoria[];
  catStatus: CascadeStatus;
  categoriaId: string;
  setCategoria: (id: string) => void;

  competiciones: Competicion[];
  compStatus: CascadeStatus;
  competicionId: string;
  setCompeticion: (id: string) => void;

  equipos: TeamRow[];
  equiposStatus: CascadeStatus;
}

export function useGroupCascade(): UseGroupCascadeResult {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [catStatus, setCatStatus] = useState<CascadeStatus>('loading');
  const [categoriaId, setCategoriaId] = useState('');

  const [competiciones, setCompeticiones] = useState<Competicion[]>([]);
  const [compStatus, setCompStatus] = useState<CascadeStatus>('idle');
  const [competicionId, setCompeticionId] = useState('');

  const [equipos, setEquipos] = useState<TeamRow[]>([]);
  const [equiposStatus, setEquiposStatus] = useState<CascadeStatus>('idle');

  useEffect(() => {
    fetch('/api/fmv/categorias')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: Categoria[]) => { setCategorias(d); setCatStatus('idle'); })
      .catch(() => setCatStatus('error'));
  }, []);

  useEffect(() => {
    setCompeticiones([]); setCompeticionId('');
    setEquipos([]);
    if (!categoriaId) { setCompStatus('idle'); return; }
    setCompStatus('loading');
    fetch(`/api/fmv/competiciones?categoriaId=${categoriaId}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: Competicion[]) => { setCompeticiones(d); setCompStatus('idle'); })
      .catch(() => setCompStatus('error'));
  }, [categoriaId]);

  useEffect(() => {
    setEquipos([]);
    if (!competicionId) { setEquiposStatus('idle'); return; }
    setEquiposStatus('loading');
    fetch(`/api/fmv/equipos?competicionId=${competicionId}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: TeamRow[]) => { setEquipos(d); setEquiposStatus('idle'); })
      .catch(() => setEquiposStatus('error'));
  }, [competicionId]);

  return {
    categorias, catStatus, categoriaId, setCategoria: setCategoriaId,
    competiciones, compStatus, competicionId, setCompeticion: setCompeticionId,
    equipos, equiposStatus,
  };
}
