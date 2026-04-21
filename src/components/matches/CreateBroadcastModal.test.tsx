import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { CreateBroadcastModal } from './CreateBroadcastModal';

const mockRefresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

const defaultProps = {
  matchId: 'match-1',
  homeTeamName: 'CV Madrid',
  awayTeamName: 'CV Barcelona',
  competitionName: 'Liga Madrileña',
  scheduledDate: null,
  onClose: vi.fn(),
};

const mockAccount = { id: 'acc-1', platform: 'youtube', account_name: 'My Channel', account_avatar: null };

describe('CreateBroadcastModal', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
    server.use(
      http.get('/api/user/connected-accounts', () => HttpResponse.json([mockAccount])),
      http.post('/api/matches/:id/streams', () =>
        HttpResponse.json({ streamId: 's1', matchId: 'match-1', watchUrl: 'https://youtube.com/watch?v=x', streamKey: 'sk-1' }, { status: 201 }),
      ),
    );
  });

  it('renders the modal title', () => {
    render(<CreateBroadcastModal {...defaultProps} />);
    expect(screen.getByText('Crear emisión programada')).toBeInTheDocument();
  });

  it('shows empty-account state when no accounts are connected', async () => {
    server.use(http.get('/api/user/connected-accounts', () => HttpResponse.json([])));
    render(<CreateBroadcastModal {...defaultProps} />);
    await waitFor(() =>
      expect(screen.getByText(/necesitas conectar una cuenta/i)).toBeInTheDocument(),
    );
  });

  it('auto-generates title from match data', async () => {
    render(<CreateBroadcastModal {...defaultProps} />);
    await waitFor(() => screen.getByLabelText(/título/i));
    const titleInput = screen.getByLabelText(/título/i) as HTMLInputElement;
    expect(titleInput.value).toContain('CV Madrid');
    expect(titleInput.value).toContain('CV Barcelona');
  });

  it('calls onClose when cancel is clicked', async () => {
    const onClose = vi.fn();
    render(<CreateBroadcastModal {...defaultProps} onClose={onClose} />);
    await waitFor(() => screen.getByLabelText(/título/i));
    await userEvent.click(screen.getByRole('button', { name: /cancelar/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows success state after successful submission', async () => {
    const user = userEvent.setup();
    render(<CreateBroadcastModal {...defaultProps} />);
    await waitFor(() => screen.getByLabelText(/fecha y hora/i));

    await user.type(screen.getByLabelText(/fecha y hora/i), '2026-05-01T18:00');
    await user.click(screen.getByRole('button', { name: /crear emisión/i }));

    await waitFor(() =>
      expect(screen.getByText(/emisión creada correctamente/i)).toBeInTheDocument(),
    );
    expect(mockRefresh).toHaveBeenCalledOnce();
  });

  it('shows error message on API failure', async () => {
    server.use(
      http.post('/api/matches/:id/streams', () =>
        HttpResponse.json({ error: 'YouTube API error' }, { status: 502 }),
      ),
    );
    const user = userEvent.setup();
    render(<CreateBroadcastModal {...defaultProps} />);
    await waitFor(() => screen.getByLabelText(/fecha y hora/i));

    await user.type(screen.getByLabelText(/fecha y hora/i), '2026-05-01T18:00');
    await user.click(screen.getByRole('button', { name: /crear emisión/i }));

    await waitFor(() =>
      expect(screen.getByText('YouTube API error')).toBeInTheDocument(),
    );
  });
});
