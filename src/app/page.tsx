import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';

export default function HomePage() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <div className="container mx-auto px-4 py-16 text-center">
          <h1 className="text-4xl font-bold tracking-tight mb-4">BaseVoley</h1>
          <p className="text-lg text-muted-foreground max-w-xl mx-auto">
            Voley base en España. Ligas, eventos, equipos y resultados en directo.
            Próximamente.
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
