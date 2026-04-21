import Image from 'next/image';
import { Tv } from 'lucide-react';
import type { MatchStream } from '@/services/matches/types';

interface Props {
  streams: MatchStream[];
}

export function StreamCards({ streams }: Props) {
  if (!streams || streams.length === 0) return null;

  return (
    <section>
      <h2 className="text-lg font-semibold mb-3">Retransmisiones</h2>
      <ul className="space-y-2">
        {streams.map(stream => (
          <li key={stream.id}>
            <a
              href={stream.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent transition-colors"
            >
              {stream.account_avatar ? (
                <Image
                  src={stream.account_avatar}
                  alt={stream.account_name ?? stream.platform}
                  width={28}
                  height={28}
                  className="rounded-full shrink-0"
                  unoptimized
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center shrink-0">
                  <Tv className="w-4 h-4 text-muted-foreground" />
                </div>
              )}
              <span className="text-sm font-medium truncate flex-1">
                {stream.account_name ?? stream.platform}
              </span>
              {stream.is_official && (
                <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                  Oficial
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
