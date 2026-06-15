import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getDatosGrupo } from '@/services/canonical/queries';
import type { Fase, Competicion } from '@/services/canonical/types';

export async function GET(req: NextRequest) {
  const grupoId = req.nextUrl.searchParams.get('grupoId');
  if (!grupoId) return NextResponse.json({ content: null }, { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const result = await getDatosGrupo(supabase, grupoId);
    if (!result) return NextResponse.json({ content: null }, { status: 404 });

    const { grupo } = result;

    const { data: faseData } = await supabase
      .from('fases')
      .select('*')
      .eq('id', grupo.fase_id)
      .single();
    const fase = faseData as Fase | null;

    const { data: competicionData } = await supabase
      .from('competiciones')
      .select('*')
      .eq('id', fase?.competicion_id ?? '')
      .single();
    const competicion = competicionData as Competicion | null;

    return NextResponse.json({
      content: {
        competicion: competicion?.nombre ?? null,
        division: null,
        fase: fase?.nombre ?? null,
        nombre: grupo.nombre,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Error al cargar datos del grupo' }, { status: 502 });
  }
}
