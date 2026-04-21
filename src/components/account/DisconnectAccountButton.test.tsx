import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { DisconnectAccountButton } from './DisconnectAccountButton';

const mockRefresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

describe('DisconnectAccountButton', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('renders Desconectar button', () => {
    render(<DisconnectAccountButton accountId="acc-1" />);
    expect(screen.getByRole('button', { name: /desconectar/i })).toBeInTheDocument();
  });

  it('does nothing when user cancels confirm', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<DisconnectAccountButton accountId="acc-1" />);
    await user.click(screen.getByRole('button'));
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('calls DELETE and refreshes router on confirm', async () => {
    const user = userEvent.setup();
    render(<DisconnectAccountButton accountId="acc-1" />);
    await user.click(screen.getByRole('button'));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledOnce());
  });

  it('calls DELETE with correct accountId param', async () => {
    const capturedUrls: string[] = [];
    server.use(
      http.delete('/api/user/connected-accounts', ({ request }) => {
        capturedUrls.push(request.url);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    render(<DisconnectAccountButton accountId="acc-42" />);
    await user.click(screen.getByRole('button'));
    await waitFor(() => expect(capturedUrls).toHaveLength(1));
    expect(capturedUrls[0]).toContain('accountId=acc-42');
  });

  it('disables button while loading', async () => {
    let resolve!: () => void;
    server.use(
      http.delete('/api/user/connected-accounts', () =>
        new Promise<Response>(r => { resolve = () => r(new HttpResponse(null, { status: 204 })); }),
      ),
    );
    const user = userEvent.setup();
    render(<DisconnectAccountButton accountId="acc-1" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toBeDisabled();
    resolve();
    await waitFor(() => expect(screen.getByRole('button')).not.toBeDisabled());
  });
});
