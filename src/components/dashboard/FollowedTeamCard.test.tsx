import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { FollowedTeamCard } from './FollowedTeamCard';
import { breadcrumb, makeClasificacion, makePartido, followedTeam } from '@/test/fixtures/canonical';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

// All values unique to avoid ambiguous getByText queries
const myRow = makeClasificacion({ equipo_nombre: 'CV Alcalá', equipo_id: 'eq-1', posicion: 3, puntos: 18, jugados: 8, ganados: 6, perdidos: 2, sets_favor: 20, sets_contra: 7 });

describe('FollowedTeamCard', () => {
  // ── Team identity ───────────────────────────────────────────────────────────

  it('renders the team name', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('heading', { name: /cv alcalá/i })).toBeInTheDocument();
  });

  it('renders competition and fase info', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText(/cadete femenino/i)).toBeInTheDocument();
    expect(screen.getByText(/liga/i)).toBeInTheDocument();
  });

  it('shows group name when it is not Unico', () => {
    const bc = { ...breadcrumb, grupo: { ...breadcrumb.grupo, nombre: 'Grupo Sur' } };
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={bc} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText(/grupo sur/i)).toBeInTheDocument();
  });

  it('handles missing breadcrumb gracefully', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={null} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('heading', { name: /cv alcalá/i })).toBeInTheDocument();
  });

  // ── Stats row ───────────────────────────────────────────────────────────────

  it('renders standings stats when myRow is provided', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText('#3')).toBeInTheDocument(); // posicion
    expect(screen.getByText('18')).toBeInTheDocument(); // puntos
    expect(screen.getByText('8')).toBeInTheDocument();  // jugados
    expect(screen.getByText('6')).toBeInTheDocument();  // ganados
    expect(screen.getByText('2')).toBeInTheDocument();  // perdidos
    expect(screen.getByText('20')).toBeInTheDocument(); // sets_favor
  });

  it('hides stats row when myRow is null', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={null} nextMatch={null} lastMatch={null} />);
    expect(screen.queryByText('#')).not.toBeInTheDocument();
  });

  // ── Match display ───────────────────────────────────────────────────────────

  it('shows next match section when nextMatch is provided', () => {
    const nextMatch = makePartido({ estado: 'Programado', sets_local: null, sets_visitante: null, fecha_real: '2024-11-22T17:00:00Z' });
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={nextMatch} lastMatch={null} />);
    expect(screen.getByText('Próximo partido')).toBeInTheDocument();
    expect(screen.getByText('22/11')).toBeInTheDocument();
  });

  it('shows last match section when nextMatch is null but lastMatch is provided', () => {
    const lastMatch = makePartido({ estado: 'Jugado' });
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={lastMatch} />);
    expect(screen.getByText('Último partido')).toBeInTheDocument();
  });

  it('shows score for a played match', () => {
    const lastMatch = makePartido({ estado: 'Jugado', sets_local: 3, sets_visitante: 1 });
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={lastMatch} />);
    expect(screen.getByText('3 – 1')).toBeInTheDocument();
  });

  it('prefers nextMatch over lastMatch when both are present', () => {
    const nextMatch = makePartido({ estado: 'Programado', sets_local: null, sets_visitante: null });
    const lastMatch = makePartido({ estado: 'Jugado' });
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={nextMatch} lastMatch={lastMatch} />);
    expect(screen.getByText('Próximo partido')).toBeInTheDocument();
    expect(screen.queryByText('Último partido')).not.toBeInTheDocument();
  });

  it('shows no match section when both nextMatch and lastMatch are null', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.queryByText('Próximo partido')).not.toBeInTheDocument();
    expect(screen.queryByText('Último partido')).not.toBeInTheDocument();
  });

  // ── Navigation ──────────────────────────────────────────────────────────────

  it('renders a link to the group classification page', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    const link = screen.getByRole('link', { name: /ver clasificación/i });
    expect(link).toHaveAttribute('href', '/ligas/300');
  });

  it('renders the remove team button', () => {
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('button', { name: /dejar de seguir/i })).toBeInTheDocument();
  });

  // ── Team name highlighting ──────────────────────────────────────────────────

  it('bolds the local team name when the followed team is playing at home', () => {
    const nextMatch = makePartido({
      estado: 'Programado',
      sets_local: null,
      sets_visitante: null,
      equipo_local_id: 'eq-1',
      equipo_visitante_id: 'eq-2',
      home_nombre: 'CV Alcalá',
      away_nombre: 'CD Madrid',
    });
    render(<FollowedTeamCard followed={followedTeam} breadcrumb={breadcrumb} myRow={myRow} nextMatch={nextMatch} lastMatch={null} />);
    // The match row renders team names in spans; their parent div gets font-semibold
    const allTeamNameEls = screen.getAllByText('CV Alcalá');
    // Second occurrence is the one in the match row (first is the heading)
    const matchRowSpan = allTeamNameEls[1];
    expect(matchRowSpan.closest('div')).toHaveClass('font-semibold');
  });
});
