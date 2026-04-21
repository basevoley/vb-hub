import { notFound } from 'next/navigation';

interface Props {
  searchParams: Promise<{ state?: string }>;
}

export default async function YouTubeMockConsentPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === 'production') notFound();

  const { state } = await searchParams;

  if (!state) {
    return (
      <div className="container mx-auto px-4 py-10">
        <p className="text-destructive">Missing state parameter.</p>
      </div>
    );
  }

  const callbackBase = `/api/auth/youtube/callback?state=${encodeURIComponent(state)}`;

  return (
    <div className="container mx-auto px-4 py-10 max-w-sm">
      <div className="rounded-lg border p-6 space-y-4">
        <h1 className="text-lg font-semibold">YouTube Mock Consent</h1>
        <p className="text-sm text-muted-foreground">
          Local dev only. Select a mock account to connect.
        </p>
        <div className="flex flex-col gap-2">
          <a
            href={`${callbackBase}&code=mock-code-1`}
            className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
          >
            Conectar como Mock Account 1
          </a>
          <a
            href={`${callbackBase}&code=mock-code-2`}
            className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
          >
            Conectar como Mock Account 2
          </a>
        </div>
      </div>
    </div>
  );
}
