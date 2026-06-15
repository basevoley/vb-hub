import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { TeamPicker } from './TeamPicker';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockCategorias = [
  { id: 'cat-1', nombre: 'Cadete', genero: 'Femenino', tipo: 'Pista' },
  { id: 'cat-2', nombre: 'Juvenil', genero: 'Masculino', tipo: 'Pista' },
];
const mockCompeticiones = [{ id: 'comp-1', nombre: '1ª División' }];
const mockEquipos = [
  { id: 'eq-1', nombre: 'CV Alcalá', logo: null, color_local: null },
  { id: 'eq-2', nombre: 'CD Madrid', logo: null, color_local: null },
];

beforeEach(() => {
  mockPush.mockClear();
  server.use(
    http.get('/api/fmv/categorias', () => HttpResponse.json(mockCategorias)),
    http.get('/api/fmv/competiciones', () => HttpResponse.json(mockCompeticiones)),
    http.get('/api/fmv/equipos', () => HttpResponse.json(mockEquipos)),
    http.post('/api/user/teams', () => HttpResponse.json({ ok: true })),
  );
});

async function drillToTeams(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => screen.getByRole('option', { name: /cadete femenino/i }));
  await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), 'cat-1');
  await waitFor(() => screen.getByRole('option', { name: '1ª División' }));
  await user.selectOptions(screen.getByRole('combobox', { name: /competición/i }), 'comp-1');
  await waitFor(() => screen.getByText('CV Alcalá'));
}

describe('TeamPicker', () => {
  it('renders Categoría and Competición dropdowns only', async () => {
    render(<TeamPicker />);
    await waitFor(() => screen.getByRole('combobox', { name: /categoría/i }));
    expect(screen.getByRole('combobox', { name: /competición/i })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /fase/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /grupo/i })).not.toBeInTheDocument();
  });

  it('populates Categoría from API on mount', async () => {
    render(<TeamPicker />);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /cadete femenino/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /juvenil masculino/i })).toBeInTheDocument();
    });
  });

  it('Competición is disabled until a category is selected', async () => {
    render(<TeamPicker />);
    await waitFor(() => screen.getByRole('combobox', { name: /categoría/i }));
    expect(screen.getByRole('combobox', { name: /competición/i })).toBeDisabled();
  });

  it('shows team list after selecting category and competition', async () => {
    const user = userEvent.setup();
    render(<TeamPicker />);
    await drillToTeams(user);
    expect(screen.getByText('CV Alcalá')).toBeInTheDocument();
    expect(screen.getByText('CD Madrid')).toBeInTheDocument();
  });

  it('teams are rendered as clickable buttons', async () => {
    const user = userEvent.setup();
    render(<TeamPicker />);
    await drillToTeams(user);
    expect(screen.getByRole('button', { name: /cv alcalá/i })).toBeInTheDocument();
  });

  it('shows error when equipos fetch fails', async () => {
    server.use(http.get('/api/fmv/equipos', () => HttpResponse.json({}, { status: 500 })));
    const user = userEvent.setup();
    render(<TeamPicker />);
    await waitFor(() => screen.getByRole('option', { name: /cadete femenino/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), 'cat-1');
    await waitFor(() => screen.getByRole('option', { name: '1ª División' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /competición/i }), 'comp-1');
    await waitFor(() => expect(screen.getByText(/error al cargar/i)).toBeInTheDocument());
  });

  it('saves team and redirects to /inicio by default', async () => {
    const user = userEvent.setup();
    render(<TeamPicker />);
    await drillToTeams(user);
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/inicio'));
  });

  it('redirects to custom redirectTo prop', async () => {
    const user = userEvent.setup();
    render(<TeamPicker redirectTo="/dashboard" />);
    await drillToTeams(user);
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'));
  });

  it('shows saved indicator after a team is selected', async () => {
    const user = userEvent.setup();
    render(<TeamPicker />);
    await drillToTeams(user);
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => expect(screen.getByText(/añadido/i)).toBeInTheDocument());
  });

  it('shows error message when save fails', async () => {
    server.use(http.post('/api/user/teams', () => HttpResponse.json({ error: 'DB error' }, { status: 500 })));
    const user = userEvent.setup();
    render(<TeamPicker />);
    await drillToTeams(user);
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => expect(screen.getByText(/no se pudo guardar/i)).toBeInTheDocument());
    expect(mockPush).not.toHaveBeenCalled();
  });
});
