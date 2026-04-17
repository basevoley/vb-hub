import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { EventAdminTable } from './EventAdminTable';
import { makeEvent, pendingEvent, publishedEvents } from '@/test/fixtures/events';

// ── Module mocks ──────────────────────────────────────────────────────────────

const mockRefresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('EventAdminTable', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
  });

  it('shows empty state when no events', () => {
    render(<EventAdminTable events={[]} />);
    expect(screen.getByText(/no hay eventos/i)).toBeInTheDocument();
  });

  it('renders event rows', () => {
    render(<EventAdminTable events={publishedEvents} />);
    expect(screen.getByText('Torneo Ciudad de Madrid')).toBeInTheDocument();
    expect(screen.getByText('Campus de Verano Valencia')).toBeInTheDocument();
  });

  it('shows Pendiente status badge for pending events', () => {
    render(<EventAdminTable events={[pendingEvent]} />);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('shows Publicado status badge for published events', () => {
    render(<EventAdminTable events={publishedEvents} />);
    expect(screen.getAllByText('Publicado')).toHaveLength(2);
  });

  it('shows Aprobar button only for non-published events', () => {
    const events = [makeEvent({ status: 'pending' }), makeEvent({ id: 'evt-2', status: 'published' })];
    render(<EventAdminTable events={events} />);
    expect(screen.getAllByRole('button', { name: /aprobar/i })).toHaveLength(1);
  });

  it('approves event and refreshes on Aprobar click', async () => {
    const user = userEvent.setup();
    render(<EventAdminTable events={[pendingEvent]} />);
    await user.click(screen.getByRole('button', { name: /aprobar/i }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledOnce());
  });

  it('shows error when approve API fails', async () => {
    server.use(
      http.patch('/api/events/:id', () => HttpResponse.json({ error: 'Failed' }, { status: 500 })),
    );
    const user = userEvent.setup();
    render(<EventAdminTable events={[pendingEvent]} />);
    await user.click(screen.getByRole('button', { name: /aprobar/i }));
    await waitFor(() => expect(screen.getByText(/error al aprobar/i)).toBeInTheDocument());
  });

  it('shows Eliminar button for all events', () => {
    render(<EventAdminTable events={publishedEvents} />);
    expect(screen.getAllByRole('button', { name: /eliminar/i })).toHaveLength(2);
  });

  it('deletes event after confirmation and refreshes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<EventAdminTable events={[makeEvent()]} />);
    await user.click(screen.getByRole('button', { name: /eliminar/i }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledOnce());
  });

  it('does not delete if user cancels confirm dialog', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<EventAdminTable events={[makeEvent()]} />);
    await user.click(screen.getByRole('button', { name: /eliminar/i }));
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
