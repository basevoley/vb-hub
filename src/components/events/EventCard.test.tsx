import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { EventCard } from './EventCard';
import { makeEvent } from '@/test/fixtures/events';

describe('EventCard', () => {
  it('renders event name and type', () => {
    render(<EventCard event={makeEvent()} />);
    expect(screen.getByText('Torneo Ciudad de Madrid')).toBeInTheDocument();
    expect(screen.getByText('Torneo')).toBeInTheDocument();
  });

  it('renders date range with end date', () => {
    render(<EventCard event={makeEvent({ start_date: '2026-05-10', end_date: '2026-05-11' })} />);
    // The date string should contain 2026 and a separator for the range
    expect(screen.getByText(/2026.*–.*2026/)).toBeInTheDocument();
  });

  it('renders single date when start equals end', () => {
    render(<EventCard event={makeEvent({ start_date: '2026-05-10', end_date: '2026-05-10' })} />);
    // Should show a single date string containing 2026, without a range separator
    const dateEl = screen.getByText(/2026/);
    expect(dateEl.textContent).not.toContain('–');
  });

  it('renders location when provided', () => {
    render(<EventCard event={makeEvent()} />);
    expect(screen.getByText('Pabellón Municipal de Alcalá')).toBeInTheDocument();
  });

  it('renders region', () => {
    render(<EventCard event={makeEvent()} />);
    expect(screen.getByText('Madrid')).toBeInTheDocument();
  });

  it('renders organizer name', () => {
    render(<EventCard event={makeEvent()} />);
    expect(screen.getByText('FMV')).toBeInTheDocument();
  });

  it('renders categories as chips', () => {
    render(<EventCard event={makeEvent({ categories: ['Cadete', 'Júnior'] })} />);
    expect(screen.getByText('Cadete')).toBeInTheDocument();
    expect(screen.getByText('Júnior')).toBeInTheDocument();
  });

  it('shows Destacado label for featured events', () => {
    render(<EventCard event={makeEvent({ featured: true })} />);
    expect(screen.getByText('Destacado')).toBeInTheDocument();
  });

  it('does not show Destacado label for non-featured events', () => {
    render(<EventCard event={makeEvent({ featured: false })} />);
    expect(screen.queryByText('Destacado')).not.toBeInTheDocument();
  });

  it('links to the event detail page', () => {
    render(<EventCard event={makeEvent({ id: 'evt-42' })} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/eventos/evt-42');
  });

  it('does not render image when image_url is null', () => {
    render(<EventCard event={makeEvent({ image_url: null })} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
