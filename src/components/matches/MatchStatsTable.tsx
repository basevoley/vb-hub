import { type MatchStats } from '@/services/matches/types';

interface Props {
  homeTeamName: string;
  awayTeamName: string;
  stats: MatchStats[];
}

interface StatRow {
  label: string;
  key: keyof Omit<MatchStats, 'id' | 'match_id' | 'team_side'>;
}

const STAT_ROWS: StatRow[] = [
  { label: 'Saques',          key: 'serve' },
  { label: 'Aces',            key: 'ace' },
  { label: 'Errores de saque',key: 'serve_error' },
  { label: 'Ataques',         key: 'attack' },
  { label: 'Puntos de ataque',key: 'attack_point' },
  { label: 'Errores de ataque',key: 'attack_error' },
  { label: 'Recepciones',     key: 'reception' },
  { label: 'Errores de recep.',key: 'reception_error' },
  { label: 'Bloqueos',        key: 'block' },
  { label: 'Puntos de bloqueo',key: 'block_point' },
  { label: 'Defensas',        key: 'dig' },
  { label: 'Faltas',          key: 'fault' },
];

export function MatchStatsTable({ homeTeamName, awayTeamName, stats }: Props) {
  const home = stats.find(s => s.team_side === 'home');
  const away = stats.find(s => s.team_side === 'away');

  if (!home || !away) return null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-muted-foreground">
            <th className="py-2 px-3 text-center font-medium truncate max-w-[100px]">{homeTeamName}</th>
            <th className="py-2 text-left font-medium">Estadística</th>
            <th className="py-2 px-3 text-center font-medium truncate max-w-[100px]">{awayTeamName}</th>
          </tr>
        </thead>
        <tbody>
          {STAT_ROWS.map(({ label, key }) => {
            const hv = home[key] as number;
            const av = away[key] as number;
            const homeLeads = hv > av;
            const awayLeads = av > hv;
            return (
              <tr key={key} className="border-b last:border-0">
                <td className={`py-1.5 px-3 text-center tabular-nums ${homeLeads ? 'font-semibold' : 'text-muted-foreground'}`}>
                  {hv}
                </td>
                <td className="py-1.5 text-muted-foreground">{label}</td>
                <td className={`py-1.5 px-3 text-center tabular-nums ${awayLeads ? 'font-semibold' : 'text-muted-foreground'}`}>
                  {av}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
