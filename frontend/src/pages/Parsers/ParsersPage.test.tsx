import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/Toast';
import ParsersPage from './ParsersPage';

const { updateParser } = vi.hoisted(() => ({ updateParser: vi.fn() }));

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    isAdmin: true,
    reputationEnabled: true,
    uiAuthEnabled: true,
    user: { username: 'cursor', role: 'admin' },
  }),
}));

vi.mock('@/hooks/useDirtyNavigationGuard', () => ({
  useDirtyNavigationGuard: () => ({ blocked: false, proceed: () => {}, reset: () => {} }),
}));

vi.mock('@/components/Shell', () => ({
  AdminSidebar: () => <aside />,
  SystemHealthPill: () => null,
  UserMenu: () => null,
}));

vi.mock('@/api/parsers', () => ({
  listParsers: vi.fn(async () => ({
    parsers: [
      {
        id: 'usergate',
        name: 'UserGate CEF',
        vendor: 'usergate',
        enabled: true,
        priority: 100,
        seed: true,
        source: 'db',
        editable: true,
        kind: 'cef',
        spec: {
          kind: 'cef',
          match: { cef_vendor: 'Usergate' },
          fields: { src: 'src', dst: 'dst', bytes_sent: 'in', bytes_recv: 'out' },
        },
      },
      {
        id: 'cisco-asa',
        name: 'Cisco ASA',
        vendor: 'cisco',
        enabled: true,
        priority: 310,
        source: 'builtin',
        editable: false,
      },
    ],
  })),
  updateParser: (...args: unknown[]) => updateParser(...args),
  createParser: vi.fn(),
  deleteParser: vi.fn(),
  dryRunParser: vi.fn(),
}));

vi.mock('@/api/parseErrors', () => ({
  listParseErrors: vi.fn(async () => ({
    errors: Array.from({ length: 33 }, (_, i) => ({ id: String(i) })),
  })),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/parsers']}>
      <ToastProvider>
        <ParsersPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('ParsersPage', () => {
  it('asks before turning a parser off and keeps the editor labels', async () => {
    updateParser.mockReset();
    renderPage();

    expect(await screen.findByText('UserGate CEF')).toBeTruthy();
    expect(screen.getByText(/Какой парсер пробуется раньше/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '33 строки не разобраны' }).getAttribute('href')).toBe(
      '/parse-errors',
    );
    expect(screen.getByText('в приёме')).toBeTruthy();
    expect(screen.getByText('всегда включён')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Обновить' }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole('checkbox', { name: 'В приёме: UserGate CEF' }));
    expect(await screen.findByRole('dialog', { name: 'Отключить парсер?' })).toBeTruthy();
    expect(screen.getByText(/перестанет разбирать строки/)).toBeTruthy();
    expect(updateParser).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));

    fireEvent.click(screen.getByRole('button', { name: 'Ещё: UserGate CEF' }));
    expect(screen.getByRole('menuitem', { name: 'Удалить' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Дублировать' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Редактировать' }));
    expect(await screen.findByText('Ярлык')).toBeTruthy();
    expect(screen.getByText('Имя в заголовке CEF')).toBeTruthy();
    expect(screen.getByText(/У UserGate ключ in/)).toBeTruthy();
    expect(screen.getByText(/пары вида ключ=значение/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Как разбирает' }));
    expect(await screen.findByText(/разрешено \(allow\) или запрещено \(deny\)/)).toBeTruthy();
    expect(screen.queryByText(/редактора JSON/)).toBeNull();
  });
});
