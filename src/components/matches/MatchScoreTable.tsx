import { type SetResult } from '@/services/matches/types';

interface Props {
  homeTeamName: string;
  awayTeamName: string;
  setResults: SetResult[];
  homeSetsWon: number;
  awaySetsWon: number;
}

export function MatchScoreTable({ homeTeamName, awayTeamName, setResults, homeSetsWon, awaySetsWon }: Props) {
  const sorted = [...setResults].sort((a, b) => a.set_number - b.set_number);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-muted-foreground">
            <th className="py-2 text-left font-medium">Equipo</th>
            {sorted.map(s => (
              <th key={s.set_number} className="py-2 px-3 text-center font-medium">
                Set {s.set_number}
              </th>
            ))}
            <th className="py-2 px-3 text-center font-bold">Sets</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b">
            <td className="py-2 font-medium truncate max-w-[160px]">{homeTeamName}</td>
            {sorted.map(s => (
              <td
                key={s.set_number}
                className={`py-2 px-3 text-center tabular-nums ${s.home_score > s.away_score ? 'font-bold' : 'text-muted-foreground'}`}
              >
                {s.home_score}
              </td>
            ))}
            <td className={`py-2 px-3 text-center tabular-nums font-bold ${homeSetsWon > awaySetsWon ? '' : 'text-muted-foreground'}`}>
              {homeSetsWon}
            </td>
          </tr>
          <tr>
            <td className="py-2 font-medium truncate max-w-[160px]">{awayTeamName}</td>
            {sorted.map(s => (
              <td
                key={s.set_number}
                className={`py-2 px-3 text-center tabular-nums ${s.away_score > s.home_score ? 'font-bold' : 'text-muted-foreground'}`}
              >
                {s.away_score}
              </td>
            ))}
            <td className={`py-2 px-3 text-center tabular-nums font-bold ${awaySetsWon > homeSetsWon ? '' : 'text-muted-foreground'}`}>
              {awaySetsWon}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
