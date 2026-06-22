import Link from 'next/link';
import { NavLink } from './NavLink';
import { ThemeToggle } from './ThemeToggle';
import { createClient } from '@/lib/supabase/server';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const navItems = [
  { href: '/ligas',    label: 'Competiciones federadas' },
  { href: '/eventos',  label: 'Eventos' },
  { href: '/equipos',  label: 'Equipos' },
  { href: '/partidos', label: 'Partidos' },
];

export async function Header() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-14 items-center gap-6 px-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-lg tracking-tight">
          BaseVoley
        </Link>

        <nav className="hidden md:flex items-center gap-6">
          {navItems.map(item => (
            <NavLink key={item.href} href={item.href}>{item.label}</NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <>
              <Link href="/inicio" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                Mi espacio
              </Link>
              <Link href="/cuenta" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                Mi cuenta
              </Link>
              <Link href="/api/auth/tracker-launch" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                Abrir Tracker
              </Link>
              <form action="/auth/signout" method="post">
                <button type="submit" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                  Cerrar sesión
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                Iniciar sesión
              </Link>
              <Link href="/registro" className={cn(buttonVariants({ size: 'sm' }))}>
                Registrarse
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
