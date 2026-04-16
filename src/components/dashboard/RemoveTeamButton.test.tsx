import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { RemoveTeamButton } from './RemoveTeamButton';

const mockRefresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

describe('RemoveTeamButton', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('renders "Dejar de seguir" button', () => {
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    expect(screen.getByRole('button', { name: /dejar de seguir/i })).toBeInTheDocument();
  });

  it('shows confirmation dialog when clicked', async () => {
    const user = userEvent.setup();
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    await user.click(screen.getByRole('button'));
    expect(window.confirm).toHaveBeenCalledOnce();
  });

  it('calls DELETE and refreshes router when confirmed', async () => {
    const user = userEvent.setup();
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    await user.click(screen.getByRole('button'));
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledOnce();
    });
  });

  it('calls DELETE with correct query params', async () => {
    const capturedUrls: string[] = [];
    server.use(
      http.delete('/api/user/teams', ({ request }) => {
        capturedUrls.push(request.url);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    await user.click(screen.getByRole('button'));
    await waitFor(() => expect(capturedUrls).toHaveLength(1));
    expect(capturedUrls[0]).toContain('grupoId=300');
    expect(capturedUrls[0]).toContain('teamId=club1');
  });

  it('does nothing when confirmation is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    await user.click(screen.getByRole('button'));
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('disables button while delete is in progress', async () => {
    server.use(
      http.delete('/api/user/teams', async () => {
        await new Promise(r => setTimeout(r, 50));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    render(<RemoveTeamButton grupoId="300" teamId="club1" />);
    await user.click(screen.getByRole('button'));
    // Button should be disabled immediately after click
    expect(screen.getByRole('button')).toBeDisabled();
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });
});
