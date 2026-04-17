import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventFilters } from './EventFilters';

// ── Module mocks ──────────────────────────────────────────────────────────────

const mockPush = vi.fn();
const mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/eventos',
  useSearchParams: () => mockSearchParams,
}));

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('EventFilters', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSearchParams.forEach((_, k) => mockSearchParams.delete(k));
  });

  it('renders all filter controls', () => {
    render(<EventFilters />);
    expect(screen.getByRole('combobox', { name: /tipo/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /región/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/desde/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/hasta/i)).toBeInTheDocument();
  });

  it('does not show clear button when no filters are active', () => {
    render(<EventFilters />);
    expect(screen.queryByText(/limpiar/i)).not.toBeInTheDocument();
  });

  it('navigates with type filter when type is selected', async () => {
    const user = userEvent.setup();
    render(<EventFilters />);
    await user.selectOptions(screen.getByRole('combobox', { name: /tipo/i }), 'tournament');
    expect(mockPush).toHaveBeenCalledOnce();
    expect(mockPush).toHaveBeenCalledWith('/eventos?type=tournament');
  });

  it('navigates with region filter when region is selected', async () => {
    const user = userEvent.setup();
    render(<EventFilters />);
    await user.selectOptions(screen.getByRole('combobox', { name: /región/i }), 'Madrid');
    expect(mockPush).toHaveBeenCalledWith('/eventos?region=Madrid');
  });

  it('shows clear button when filters are active', () => {
    mockSearchParams.set('type', 'tournament');
    render(<EventFilters />);
    expect(screen.getByText(/limpiar/i)).toBeInTheDocument();
  });

  it('clears all filters when clear button is clicked', async () => {
    mockSearchParams.set('region', 'Madrid');
    const user = userEvent.setup();
    render(<EventFilters />);
    await user.click(screen.getByText(/limpiar/i));
    expect(mockPush).toHaveBeenCalledWith('/eventos');
  });
});
