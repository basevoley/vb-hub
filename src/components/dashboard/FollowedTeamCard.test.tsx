import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { FollowedTeamCard } from './FollowedTeamCard';
import { grupoData, makeClasificacion, makePartido, followedTeam } from '@/test/fixtures/fmv';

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
const myRow = makeClasificacion({ nombre: 'CV Alcalá', club_Id: 'club1', posicion: '3', puntos: '18', jugados: '8', ganados: '6', perdidos: '2', sets_a_favor: '20', sets_en_contra: '7' });

describe('FollowedTeamCard', () => {
  // ── Team identity ───────────────────────────────────────────────────────────

  it('renders the team name', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('heading', { name: /cv alcalá/i })).toBeInTheDocument();
  });

  it('renders competition and division info', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText(/cadete femenino/i)).toBeInTheDocument();
    expect(screen.getByText(/1ª división/i)).toBeInTheDocument();
  });

  it('shows group name when it is not Unico', () => {
    const grupoDataWithName = { ...grupoData, nombre: 'Grupo Sur' };
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoDataWithName} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText(/grupo sur/i)).toBeInTheDocument();
  });

  it('handles missing grupoData gracefully', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={null} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('heading', { name: /cv alcalá/i })).toBeInTheDocument();
  });

  // ── Stats row ───────────────────────────────────────────────────────────────

  it('renders standings stats when myRow is provided', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByText('#3')).toBeInTheDocument(); // posicion
    expect(screen.getByText('18')).toBeInTheDocument(); // puntos
    expect(screen.getByText('8')).toBeInTheDocument();  // jugados
    expect(screen.getByText('6')).toBeInTheDocument();  // ganados
    expect(screen.getByText('2')).toBeInTheDocument();  // perdidos
    expect(screen.getByText('20')).toBeInTheDocument(); // sets_a_favor
  });

  it('hides stats row when myRow is null', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={null} nextMatch={null} lastMatch={null} />);
    expect(screen.queryByText('#')).not.toBeInTheDocument();
  });

  // ── Match display ───────────────────────────────────────────────────────────

  it('shows next match section when nextMatch is provided', () => {
    const nextMatch = makePartido({ finalizado: false, sets_local: '0', sets_visitante: '0', fecha: '22/11/2024', hora: '17:00' });
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={nextMatch} lastMatch={null} />);
    expect(screen.getByText('Próximo partido')).toBeInTheDocument();
    expect(screen.getByText('22/11/2024')).toBeInTheDocument();
    expect(screen.getByText('17:00')).toBeInTheDocument();
  });

  it('shows last match section when nextMatch is null but lastMatch is provided', () => {
    const lastMatch = makePartido({ finalizado: true });
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={lastMatch} />);
    expect(screen.getByText('Último partido')).toBeInTheDocument();
  });

  it('shows score for a played match', () => {
    const lastMatch = makePartido({ finalizado: true, sets_local: '3', sets_visitante: '1' });
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={lastMatch} />);
    expect(screen.getByText('3 – 1')).toBeInTheDocument();
  });

  it('prefers nextMatch over lastMatch when both are present', () => {
    const nextMatch = makePartido({ finalizado: false, sets_local: '0', sets_visitante: '0' });
    const lastMatch = makePartido({ finalizado: true });
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={nextMatch} lastMatch={lastMatch} />);
    expect(screen.getByText('Próximo partido')).toBeInTheDocument();
    expect(screen.queryByText('Último partido')).not.toBeInTheDocument();
  });

  it('shows no match section when both nextMatch and lastMatch are null', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.queryByText('Próximo partido')).not.toBeInTheDocument();
    expect(screen.queryByText('Último partido')).not.toBeInTheDocument();
  });

  // ── Navigation ──────────────────────────────────────────────────────────────

  it('renders a link to the group classification page', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    const link = screen.getByRole('link', { name: /ver clasificación/i });
    expect(link).toHaveAttribute('href', '/ligas/300');
  });

  it('renders the remove team button', () => {
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={null} lastMatch={null} />);
    expect(screen.getByRole('button', { name: /dejar de seguir/i })).toBeInTheDocument();
  });

  // ── Team name highlighting ──────────────────────────────────────────────────

  it('bolds the local team name when the followed team is playing at home', () => {
    const nextMatch = makePartido({
      finalizado: false,
      equipo_local: 'CV Alcalá',
      equipo_visitante: 'CD Madrid',
      clubLocalId: 'club1',
      clubVisitanteId: 'club2',
    });
    render(<FollowedTeamCard followed={followedTeam} grupoData={grupoData} myRow={myRow} nextMatch={nextMatch} lastMatch={null} />);
    // The match row renders team names in spans; their parent div gets font-semibold
    const allTeamNameEls = screen.getAllByText('CV Alcalá');
    // Second occurrence is the one in the match row (first is the heading)
    const matchRowSpan = allTeamNameEls[1];
    expect(matchRowSpan.closest('div')).toHaveClass('font-semibold');
  });
});
