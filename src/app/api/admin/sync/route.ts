import { type NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { syncSeason } from '@/services/fmv-db/sync/season';
import { syncCalendar } from '@/services/fmv-db/sync/calendar';
import { syncResults } from '@/services/fmv-db/sync/results';
import { syncStandings } from '@/services/fmv-db/sync/standings';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('Authorization');
  if (!auth || auth !== `Bearer ${process.env.SYNC_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const tier = req.nextUrl.searchParams.get('tier');
  const force = req.nextUrl.searchParams.get('force') === 'true';

  if (!tier || !['season', 'calendar', 'results', 'standings'].includes(tier)) {
    return NextResponse.json(
      { error: 'Missing or invalid tier. Use ?tier=season|calendar|results|standings' },
      { status: 400 },
    );
  }

  const supabase = createServiceClient();

  try {
    if (tier === 'season') {
      const result = await syncSeason(supabase, { force });
      return NextResponse.json({ tier, ...result });
    }

    if (tier === 'calendar') {
      const result = await syncCalendar(supabase);
      return NextResponse.json({ tier, ...result });
    }

    if (tier === 'results') {
      const result = await syncResults(supabase);
      return NextResponse.json({ tier, ...result });
    }

    if (tier === 'standings') {
      const result = await syncStandings(supabase);
      return NextResponse.json({ tier, ...result });
    }
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 },
    );
  }
}
