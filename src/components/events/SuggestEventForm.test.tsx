import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { SuggestEventForm } from './SuggestEventForm';

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SuggestEventForm — unauthenticated', () => {
  it('shows login prompt when not authenticated', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated={false} />);

    await user.click(screen.getByText(/¿Conoces un evento\?/i));

    expect(screen.getByRole('link', { name: /iniciar sesión/i })).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });
});

describe('SuggestEventForm — authenticated', () => {
  beforeEach(() => {
    // default MSW handler returns 201
  });

  it('shows the form trigger button initially', () => {
    render(<SuggestEventForm isAuthenticated />);
    expect(screen.getByText(/¿Conoces un evento\?/i)).toBeInTheDocument();
  });

  it('opens the form when trigger is clicked', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));
    expect(screen.getByLabelText(/nombre del evento/i)).toBeInTheDocument();
  });

  it('shows validation error when required fields are empty', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));
    await user.click(screen.getByRole('button', { name: /enviar sugerencia/i }));
    expect(screen.getByText(/obligatorios/i)).toBeInTheDocument();
  });

  it('submits the form with valid data', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));

    await user.type(screen.getByLabelText(/nombre del evento/i), 'Torneo Test');
    await user.selectOptions(screen.getByLabelText(/^tipo/i), 'tournament');
    await user.type(screen.getByLabelText(/fecha inicio/i), '2026-05-10');

    await user.click(screen.getByRole('button', { name: /enviar sugerencia/i }));

    await waitFor(() => {
      expect(screen.getByText(/¡Gracias!/i)).toBeInTheDocument();
    });
  });

  it('shows error when API returns failure', async () => {
    server.use(
      http.post('/api/events/suggest', () => HttpResponse.json({ error: 'Server error' }, { status: 500 })),
    );
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));

    await user.type(screen.getByLabelText(/nombre del evento/i), 'Torneo Test');
    await user.selectOptions(screen.getByLabelText(/^tipo/i), 'tournament');
    await user.type(screen.getByLabelText(/fecha inicio/i), '2026-05-10');

    await user.click(screen.getByRole('button', { name: /enviar sugerencia/i }));

    await waitFor(() => {
      expect(screen.getByText(/server error/i)).toBeInTheDocument();
    });
  });

  it('closes the form when cancel is clicked', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));
    await user.click(screen.getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByLabelText(/nombre del evento/i)).not.toBeInTheDocument();
  });

  it('allows suggesting another event after success', async () => {
    const user = userEvent.setup();
    render(<SuggestEventForm isAuthenticated />);
    await user.click(screen.getByText(/¿Conoces un evento\?/i));

    await user.type(screen.getByLabelText(/nombre del evento/i), 'Torneo Test');
    await user.selectOptions(screen.getByLabelText(/^tipo/i), 'tournament');
    await user.type(screen.getByLabelText(/fecha inicio/i), '2026-05-10');
    await user.click(screen.getByRole('button', { name: /enviar sugerencia/i }));

    await waitFor(() => screen.getByText(/¡Gracias!/i));

    await user.click(screen.getByText(/sugerir otro evento/i));
    expect(screen.getByLabelText(/nombre del evento/i)).toBeInTheDocument();
  });
});
