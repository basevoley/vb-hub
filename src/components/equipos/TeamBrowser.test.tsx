import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { TeamBrowser } from './TeamBrowser';
import { competiciones } from '@/test/fixtures/fmv';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

async function drillToCascade(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), '1');
  await waitFor(() => expect(screen.getByRole('option', { name: '1ª División' })).toBeInTheDocument());
  await user.selectOptions(screen.getByRole('combobox', { name: /división/i }), '100');
  await waitFor(() => expect(screen.getByRole('option', { name: 'Grupo A' })).toBeInTheDocument());
  await user.selectOptions(screen.getByRole('combobox', { name: /grupo/i }), '300');
  await waitFor(() => expect(screen.getByText('CV Alcalá')).toBeInTheDocument());
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('TeamBrowser', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('renders the cascade dropdowns', () => {
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    expect(screen.getByRole('combobox', { name: /categoría/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /división/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /grupo/i })).toBeInTheDocument();
  });

  it('does not render a Fase dropdown', () => {
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    expect(screen.queryByRole('combobox', { name: /fase/i })).not.toBeInTheDocument();
  });

  it('shows the team list after the full cascade is completed', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    await drillToCascade(user);
    expect(screen.getByText('CV Alcalá')).toBeInTheDocument();
    expect(screen.getByText('CD Madrid')).toBeInTheDocument();
  });

  it('navigates to /ligas/[grupoId] when a team is clicked', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    await drillToCascade(user);

    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));

    expect(mockPush).toHaveBeenCalledOnce();
    expect(mockPush).toHaveBeenCalledWith('/ligas/300');
  });

  it('navigates to the same group regardless of which team is clicked', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    await drillToCascade(user);

    await user.click(screen.getByRole('button', { name: /cd madrid/i }));

    expect(mockPush).toHaveBeenCalledWith('/ligas/300');
  });

  it('shows no save indicator or save-related UI', async () => {
    const user = userEvent.setup();
    render(<TeamBrowser initialCompeticiones={competiciones} />);
    await drillToCascade(user);

    await user.click(screen.getByRole('button', { name: /cv alcalá/i }));

    expect(screen.queryByText(/añadido/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/guardar/i)).not.toBeInTheDocument();
  });

  it('shows error state when clasificacion fetch fails', async () => {
    server.use(
      http.get('/api/fmv/clasificacion', () => HttpResponse.json({}, { status: 500 })),
    );
    const user = userEvent.setup();
    render(<TeamBrowser initialCompeticiones={competiciones} />);

    await user.selectOptions(screen.getByRole('combobox', { name: /categoría/i }), '1');
    await waitFor(() => screen.getByRole('option', { name: '1ª División' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /división/i }), '100');
    await waitFor(() => screen.getByRole('option', { name: 'Grupo A' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /grupo/i }), '300');

    await waitFor(() => {
      expect(screen.getByText(/error al cargar/i)).toBeInTheDocument();
    });
  });
});
