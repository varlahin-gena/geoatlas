import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import {
  createMemoryRouter,
  RouterProvider,
  useNavigate,
} from 'react-router-dom';
import { useDirtyNavigationGuard } from './useDirtyNavigationGuard';

function Guarded({ dirty }: { dirty: boolean }) {
  useDirtyNavigationGuard(dirty, 'leave?');
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/other')}>
      nav
    </button>
  );
}

function mount(dirty: boolean) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Guarded dirty={dirty} /> },
      { path: '/other', element: <div>other</div> },
    ],
    { initialEntries: ['/'] },
  );
  const view = render(<RouterProvider router={router} />);
  return { router, ...view };
}

describe('useDirtyNavigationGuard', () => {
  beforeEach(() => {
    cleanup();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('blocks navigate while dirty and confirm is declined', async () => {
    const { router, getByRole } = mount(true);
    getByRole('button', { name: 'nav' }).click();
    await waitFor(() => {
      expect(window.confirm).toHaveBeenCalledWith('leave?');
      expect(router.state.location.pathname).toBe('/');
    });
  });

  it('allows navigate when confirm is accepted', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { router, getByRole } = mount(true);
    getByRole('button', { name: 'nav' }).click();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/other');
    });
  });

  it('does not block when clean', async () => {
    const { router, getByRole } = mount(false);
    getByRole('button', { name: 'nav' }).click();
    await waitFor(() => {
      expect(window.confirm).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe('/other');
    });
  });
});
