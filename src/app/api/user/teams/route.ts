import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json([], { status: 401 });

  const { data, error } = await supabase
    .from('user_followed_teams')
    .select('*')
    .order('created_at');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { grupoId, teamId, teamName } = await req.json() as {
    grupoId?: string; teamId?: string; teamName?: string;
  };
  if (!grupoId || !teamId || !teamName) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('user_followed_teams')
    .upsert({ user_id: user.id, grupo_id: grupoId, team_id: teamId, team_name: teamName })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const grupoId = req.nextUrl.searchParams.get('grupoId');
  const teamId = req.nextUrl.searchParams.get('teamId');
  if (!grupoId || !teamId) {
    return NextResponse.json({ error: 'Missing params' }, { status: 400 });
  }

  const { error } = await supabase
    .from('user_followed_teams')
    .delete()
    .eq('user_id', user.id)
    .eq('grupo_id', grupoId)
    .eq('team_id', teamId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return new NextResponse(null, { status: 204 });
}
