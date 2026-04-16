import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { TeamPicker } from './TeamPicker';
import { competiciones } from '@/test/fixtures/fmv';

// ── Module mocks ──────────────────────────────────────────────────────────────

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderPicker(props = {}) {
  return render(
    <TeamPicker initialCompeticiones={competiciones} {...props} />,
  );
}

async function selectCategory(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), '1');
}

async function selectDivision(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByRole('option', { name: '1ª División' })).toBeInTheDocument());
  await user.selectOptions(screen.getByRole('combobox', { name: /división/i }), '100');
}

async function selectGrupo(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByRole('option', { name: 'Grupo A' })).toBeInTheDocument());
  await user.selectOptions(screen.getByRole('combobox', { name: /grupo/i }), '300');
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('TeamPicker', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  // ── Initial render ──────────────────────────────────────────────────────────

  it('renders three dropdowns: Categoría, División, Grupo', () => {
    renderPicker();
    expect(screen.getByRole('combobox', { name: /categoría/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /división/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /grupo/i })).toBeInTheDocument();
  });

  it('does not render a Fase dropdown', () => {
    renderPicker();
    expect(screen.queryByRole('combobox', { name: /fase/i })).not.toBeInTheDocument();
  });

  it('populates Categoría with initialCompeticiones', () => {
    renderPicker();
    const select = screen.getByRole('combobox', { name: /categoría/i });
    expect(within(select).getByRole('option', { name: 'Cadete Femenino' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Juvenil Masculino' })).toBeInTheDocument();
  });

  it('División is disabled until a category is selected', () => {
    renderPicker();
    expect(screen.getByRole('combobox', { name: /división/i })).toBeDisabled();
  });

  // ── Cascade: category → divisions ──────────────────────────────────────────

  it('loads divisions when a category is selected', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await waitFor(() => {
      const select = screen.getByRole('combobox', { name: /división/i });
      expect(within(select).getByRole('option', { name: '1ª División' })).toBeInTheDocument();
    });
  });

  it('shows loading placeholder while divisions are loading', async () => {
    // Delay the fases response so we can see the loading state
    server.use(
      http.get('/api/fmv/divisiones', async () => {
        await new Promise(r => setTimeout(r, 50));
        return HttpResponse.json([{ id: '100', nombre: '1ª División' }]);
      }),
    );
    const user = userEvent.setup();
    renderPicker();
    await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), '1');
    // Immediately check for loading state
    expect(screen.getByRole('combobox', { name: /división/i })).toBeDisabled();
  });

  // ── Cascade: division → (auto Liga) → groups ───────────────────────────────

  it('auto-resolves Liga phase and loads groups when division is selected', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await waitFor(() => {
      const select = screen.getByRole('combobox', { name: /grupo/i });
      expect(within(select).getByRole('option', { name: 'Grupo A' })).toBeInTheDocument();
      expect(within(select).getByRole('option', { name: 'Grupo B' })).toBeInTheDocument();
    });
  });

  it('falls back to first phase when no Liga phase exists', async () => {
    server.use(
      http.get('/api/fmv/fases', () =>
        HttpResponse.json([
          { id: '999', nombre: 'Playoff' },
          { id: '998', nombre: 'Copa' },
        ]),
      ),
      http.get('/api/fmv/grupos', ({ request }) => {
        const faseId = new URL(request.url).searchParams.get('faseId');
        // Should use faseId 999 (first available, no Liga)
        expect(faseId).toBe('999');
        return HttpResponse.json([{ id: '300', nombre: 'Grupo A' }]);
      }),
    );
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Grupo A' })).toBeInTheDocument();
    });
  });

  it('shows no groups when fases are empty', async () => {
    server.use(
      http.get('/api/fmv/fases', () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    // Grupo dropdown remains disabled / empty
    await waitFor(() => {
      const select = screen.getByRole('combobox', { name: /grupo/i });
      expect(select).toBeDisabled();
    });
  });

  // ── Team list ───────────────────────────────────────────────────────────────

  it('shows team list after grupo is selected', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => {
      expect(screen.getByText('CV Alcalá')).toBeInTheDocument();
      expect(screen.getByText('CD Madrid')).toBeInTheDocument();
    });
  });

  it('displays position and points for each team', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => {
      expect(screen.getByText(/#1 · 30 pts/i)).toBeInTheDocument();
    });
  });

  it('shows error when clasificacion fetch fails', async () => {
    server.use(
      http.get('/api/fmv/clasificacion', () => HttpResponse.json({}, { status: 500 })),
    );
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => {
      expect(screen.getByText(/error al cargar/i)).toBeInTheDocument();
    });
  });

  // ── Team selection ──────────────────────────────────────────────────────────

  it('saves team and redirects to /inicio when a team is clicked', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => screen.getByText('CV Alcalá'));
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/inicio');
    });
  });

  it('redirects to custom redirectTo prop', async () => {
    const user = userEvent.setup();
    render(<TeamPicker initialCompeticiones={competiciones} redirectTo="/dashboard" />);
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => screen.getByText('CV Alcalá'));
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/dashboard');
    });
  });

  it('shows saved indicator after a team is selected', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => screen.getByText('CV Alcalá'));
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => {
      expect(screen.getByText(/añadido/i)).toBeInTheDocument();
    });
  });

  it('shows error message when save fails', async () => {
    server.use(
      http.post('/api/user/teams', () => HttpResponse.json({ error: 'DB error' }, { status: 500 })),
    );
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => screen.getByText('CV Alcalá'));
    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));
    await waitFor(() => {
      expect(screen.getByText(/no se pudo guardar/i)).toBeInTheDocument();
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('clears team list when a new grupo is selected', async () => {
    const user = userEvent.setup();
    renderPicker();
    await selectCategory(user);
    await selectDivision(user);
    await selectGrupo(user);
    await waitFor(() => screen.getByText('CV Alcalá'));

    // Now go back and change grupo
    server.use(http.get('/api/fmv/clasificacion', () => HttpResponse.json([])));
    await user.selectOptions(screen.getByRole('combobox', { name: /grupo/i }), '301');
    await waitFor(() => {
      expect(screen.queryByText('CV Alcalá')).not.toBeInTheDocument();
    });
  });
});
