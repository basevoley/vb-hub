'use client';

import Image from 'next/image';
import { Tv } from 'lucide-react';
import { DisconnectAccountButton } from './DisconnectAccountButton';

interface Account {
  id: string;
  platform: string;
  account_name: string;
  account_avatar: string | null;
  expires_at: string | null;
}

interface Props {
  accounts: Account[];
}

export function ConnectedAccountsList({ accounts }: Props) {
  if (accounts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-4">
        No hay cuentas conectadas. Conecta una cuenta de YouTube para crear emisiones programadas.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {accounts.map(account => (
        <li key={account.id} className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="flex items-center gap-3 min-w-0">
            {account.account_avatar ? (
              <Image
                src={account.account_avatar}
                alt={account.account_name}
                width={32}
                height={32}
                className="rounded-full shrink-0"
                unoptimized
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                <Tv className="w-4 h-4 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{account.account_name}</p>
              <p className="text-xs text-muted-foreground capitalize">{account.platform}</p>
            </div>
          </div>
          <DisconnectAccountButton accountId={account.id} />
        </li>
      ))}
    </ul>
  );
}
