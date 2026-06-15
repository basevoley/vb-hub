import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { TeamBrowser } from './TeamBrowser';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const mockCategorias = [
  { id: 'cat-1', nombre: 'Senior', genero: 'Masculino', tipo: 'Pista' },
  { id: 'cat-2', nombre: 'Senior', genero: 'Femenino', tipo: 'Pista' },
];
const mockCompeticiones = [{ id: 'comp-1', nombre: '1ª División Autonómica' }];
const mockEquipos = [
  { id: 'eq-1', nombre: 'CV Alcalá', logo: null, color_local: null },
  { id: 'eq-2', nombre: 'CD Madrid', logo: null, color_local: null },
];

beforeEach(() => {
  server.use(
    http.get('/api/fmv/categorias', () => HttpResponse.json(mockCategorias)),
    http.get('/api/fmv/competiciones', () => HttpResponse.json(mockCompeticiones)),
    http.get('/api/fmv/equipos', () => HttpResponse.json(mockEquipos)),
  );
});

async function drillToTeams(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => screen.getByRole('option', { name: /senior masculino/i }));
  await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), 'cat-1');
  await waitFor(() => screen.getByRole('option', { name: /1ª división/i }));
  await user.selectOptions(screen.getByRole('combobox', { name: /competición/i }), 'comp-1');
  await waitFor(() => screen.getByText('CV Alcalá'));
}

describe('TeamBrowser', () => {
  it('renders Categoría and Competición dropdowns only', async () => {
    render(<TeamBrowser />);
    await waitFor(() => screen.getByRole('combobox', { name: /categoría/i }));
    expect(screen.getByRole('combobox', { name: /competición/i })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /fase/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /grupo/i })).not.toBeInTheDocument();
  });

  it('loads categorías on mount', async () => {
    render(<TeamBrowser />);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /senior masculino/i })).toBeInTheDocument();
    });
  });

  it('loads competiciones after selecting a category', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser />);
    await waitFor(() => screen.getByRole('option', { name: /senior masculino/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), 'cat-1');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /1ª división autonómica/i })).toBeInTheDocument();
    });
  });

  it('shows teams after selecting a competition', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser />);
    await drillToTeams(user);
    expect(screen.getByText('CV Alcalá')).toBeInTheDocument();
    expect(screen.getByText('CD Madrid')).toBeInTheDocument();
  });

  it('teams are display-only (no buttons)', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser />);
    await drillToTeams(user);
    expect(screen.queryByRole('button', { name: /cv alcalá/i })).not.toBeInTheDocument();
  });

  it('shows error when equipos fetch fails', async () => {
    server.use(http.get('/api/fmv/equipos', () => HttpResponse.json({}, { status: 500 })));
    const user = userEvent.setup();
    render(<TeamBrowser />);
    await waitFor(() => screen.getByRole('option', { name: /senior masculino/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), 'cat-1');
    await waitFor(() => screen.getByRole('option', { name: /1ª división/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /competición/i }), 'comp-1');
    await waitFor(() => expect(screen.getByText(/error al cargar/i)).toBeInTheDocument());
  });
});
