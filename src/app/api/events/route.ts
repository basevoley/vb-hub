import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { EventType, EventStatus } from '@/services/events/types';

function isAdmin(user: { app_metadata?: Record<string, unknown> } | null): boolean {
  return user?.app_metadata?.is_admin === true;
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();

  const { searchParams } = req.nextUrl;
  const type = searchParams.get('type') as EventType | null;
  const region = searchParams.get('region');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const featuredOnly = searchParams.get('featured') === 'true';

  let query = supabase
    .from('events')
    .select('*, organizer:organizers(*)')
    .eq('status', 'published')
    .order('start_date', { ascending: true });

  if (type) query = query.eq('type', type);
  if (region) query = query.eq('region', region);
  if (from) query = query.gte('start_date', from);
  if (to) query = query.lte('start_date', to);
  if (featuredOnly) query = query.eq('featured', true);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json() as {
    name?: string;
    type?: EventType;
    start_date?: string;
    status?: EventStatus;
    categories?: string[];
    region?: string | null;
    end_date?: string | null;
    location?: string | null;
    registration_url?: string | null;
    source_url?: string | null;
    image_url?: string | null;
    organizer_id?: string | null;
    featured?: boolean;
  };

  if (!body.name || !body.type || !body.start_date) {
    return NextResponse.json({ error: 'Missing required fields: name, type, start_date' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('events')
    .insert({
      ...body,
      status: body.status ?? 'published',
      submitted_by: user.id,
    })
    .select('*, organizer:organizers(*)')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}
