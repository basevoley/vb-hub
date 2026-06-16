import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createApiClient(req);
    const { data } = await supabase
      .from('federaciones')
      .select('id, codigo, nombre, logo_url, logo_url_externo')
      .order('nombre');
    return NextResponse.json(data ?? []);
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
