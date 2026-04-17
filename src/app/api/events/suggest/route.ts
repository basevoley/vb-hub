import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import type { EventType } from '@/services/events/types';

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json() as {
    name?: string;
    type?: EventType;
    start_date?: string;
    categories?: string[];
    region?: string | null;
    end_date?: string | null;
    location?: string | null;
    registration_url?: string | null;
    source_url?: string | null;
  };

  if (!body.name || !body.type || !body.start_date) {
    return NextResponse.json({ error: 'Missing required fields: name, type, start_date' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('events')
    .insert({
      ...body,
      status: 'pending',
      submitted_by: user.id,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}
