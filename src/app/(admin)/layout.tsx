import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || user.app_metadata?.is_admin !== true) {
    redirect('/');
  }

  return (
    <div className="container mx-auto px-4 py-10">
      <div className="flex items-center gap-3 mb-8">
        <span className="text-xs font-medium px-2 py-0.5 rounded bg-destructive/15 text-destructive">
          Admin
        </span>
        <span className="text-sm text-muted-foreground">{user.email}</span>
      </div>
      {children}
    </div>
  );
}
