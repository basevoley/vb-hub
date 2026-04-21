import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StreamCards } from './StreamCards';
import type { MatchStream } from '@/services/matches/types';

function makeStream(overrides: Partial<MatchStream> = {}): MatchStream {
  return {
    id: 'stream-1',
    match_id: 'match-1',
    platform: 'youtube',
    url: 'https://www.youtube.com/watch?v=abc123',
    account_name: 'Test Channel',
    account_avatar: null,
    is_official: false,
    created_by_user_id: 'user-1',
    platform_broadcast_id: 'abc123',
    platform_stream_key: 'sk-key',
    created_at: '2026-04-20T10:00:00Z',
    ...overrides,
  };
}

describe('StreamCards', () => {
  it('renders nothing when streams is empty', () => {
    const { container } = render(<StreamCards streams={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when streams is undefined', () => {
    const { container } = render(<StreamCards streams={undefined as unknown as MatchStream[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders a section with stream links', () => {
    render(<StreamCards streams={[makeStream()]} />);
    expect(screen.getByText('Retransmisiones')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /test channel/i })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=abc123',
    );
  });

  it('shows Oficial badge when is_official is true', () => {
    render(<StreamCards streams={[makeStream({ is_official: true })]} />);
    expect(screen.getByText('Oficial')).toBeInTheDocument();
  });

  it('does not show Oficial badge when is_official is false', () => {
    render(<StreamCards streams={[makeStream({ is_official: false })]} />);
    expect(screen.queryByText('Oficial')).not.toBeInTheDocument();
  });

  it('renders multiple streams', () => {
    render(<StreamCards streams={[
      makeStream({ id: 's1', account_name: 'Channel A' }),
      makeStream({ id: 's2', account_name: 'Channel B', url: 'https://www.youtube.com/watch?v=def456' }),
    ]} />);
    expect(screen.getByText('Channel A')).toBeInTheDocument();
    expect(screen.getByText('Channel B')).toBeInTheDocument();
  });

  it('uses platform as fallback when account_name is null', () => {
    render(<StreamCards streams={[makeStream({ account_name: null })]} />);
    expect(screen.getByText('youtube')).toBeInTheDocument();
  });
});
