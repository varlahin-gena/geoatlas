import { Suspense } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from 'react-router-dom';
import { AuthProvider } from '@/auth/AuthContext';
import { RequireAuth } from '@/auth/RequireAuth';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ToastProvider } from '@/components/Toast';
import { CommandPaletteHost } from '@/components/CommandPalette';
import { PageLoading } from '@/components/Skeleton';
import { lazyRetry } from '@/lib/lazyRetry';
import LoginPage from '@/pages/Login/LoginPage';
import ChangePasswordPage from '@/pages/ChangePassword/ChangePasswordPage';

const ProfilePage = lazyRetry(() => import('@/pages/Profile/ProfilePage'), { label: 'профиль' });
const MapPage = lazyRetry(() => import('@/pages/Map/MapPage'), { label: 'карта' });

const SystemPage = lazyRetry(() => import('@/pages/System/SystemPage'), { label: 'система' });
const SystemBackupPage = lazyRetry(() => import('@/pages/System/SystemBackupPage'), {
  label: 'резервные копии',
});
const SystemSecurityPage = lazyRetry(() => import('@/pages/System/SystemSecurityPage'), {
  label: 'безопасность',
});
const UsersPage = lazyRetry(() => import('@/pages/Users/UsersPage'), { label: 'пользователи' });
const ApiTokensPage = lazyRetry(() => import('@/pages/ApiTokens/ApiTokensPage'), {
  label: 'API-токены',
});
const TlsPage = lazyRetry(() => import('@/pages/Tls/TlsPage'), { label: 'HTTPS-сертификаты' });
const ParseErrorsPage = lazyRetry(() => import('@/pages/ParseErrors/ParseErrorsPage'), {
  label: 'ошибки парсинга',
});
const ParserTestPage = lazyRetry(() => import('@/pages/ParserTest/ParserTestPage'), {
  label: 'тест парсеров',
});
const ParsersPage = lazyRetry(() => import('@/pages/Parsers/ParsersPage'), {
  label: 'парсеры',
});
const GeoMissingPage = lazyRetry(() => import('@/pages/GeoMissing/GeoMissingPage'), {
  label: 'IP без координат',
});
const GeoRangesPage = lazyRetry(() => import('@/pages/GeoRanges/GeoRangesPage'), {
  label: 'база GeoIP',
});
const ReputationPage = lazyRetry(() => import('@/pages/Reputation/ReputationPage'), {
  label: 'репутация',
});
const ConnectorsPage = lazyRetry(() => import('@/pages/Connectors/ConnectorsPage'), {
  label: 'коннекторы',
});
const AnomaliesPage = lazyRetry(() => import('@/pages/Anomalies/AnomaliesPage'), {
  label: 'аномалии',
});
const AnomalyEnginePage = lazyRetry(() => import('@/pages/Anomalies/AnomalyEnginePage'), {
  label: 'движок аномалий',
});
const HuntsPage = lazyRetry(() => import('@/pages/Hunts/HuntsPage'), { label: 'охоты' });
const InvestigatePage = lazyRetry(() => import('@/pages/Investigate/InvestigatePage'), {
  label: 'разбор',
});
const NotFoundPage = lazyRetry(() => import('@/pages/NotFound/NotFoundPage'), { label: '404' });

function Lazy({ children, label }: { children: React.ReactNode; label?: string }) {
  const loadingLabel = label ? `Загрузка: ${label}` : 'Загрузка…';
  // Map chunk is large; 5s stuck alarm fires before decode finishes on cold VPS.
  const stuckAfterMs = label === 'карта' ? 20_000 : undefined;
  return (
    <ErrorBoundary label={label}>
      <Suspense fallback={<PageLoading label={loadingLabel} stuckAfterMs={stuckAfterMs} />}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

function auth(element: React.ReactNode, opts?: { admin?: boolean; allowMustReset?: boolean }) {
  return (
    <RequireAuth admin={opts?.admin} allowMustReset={opts?.allowMustReset}>
      {element}
    </RequireAuth>
  );
}

function lazyPage(label: string, page: React.ReactNode, opts?: { admin?: boolean }) {
  return auth(<Lazy label={label}>{page}</Lazy>, opts);
}

function AppShell() {
  return (
    <ErrorBoundary label="приложение">
      <AuthProvider>
        <ToastProvider>
          <CommandPaletteHost />
          <Outlet />
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        path: '/change-password',
        element: auth(<ChangePasswordPage />, { allowMustReset: true }),
      },
      { path: '/profile', element: lazyPage('профиль', <ProfilePage />) },
      { path: '/', element: lazyPage('карта', <MapPage />) },
      { path: '/system', element: lazyPage('система', <SystemPage />, { admin: true }) },
      {
        path: '/system/backup',
        element: lazyPage('резервные копии', <SystemBackupPage />, { admin: true }),
      },
      {
        path: '/system/security',
        element: lazyPage('безопасность', <SystemSecurityPage />, { admin: true }),
      },
      { path: '/users', element: lazyPage('пользователи', <UsersPage />, { admin: true }) },
      {
        path: '/api-tokens',
        element: lazyPage('API-токены', <ApiTokensPage />, { admin: true }),
      },
      {
        path: '/tls',
        element: lazyPage('HTTPS-сертификаты', <TlsPage />, { admin: true }),
      },
      {
        path: '/parse-errors',
        element: lazyPage('ошибки парсинга', <ParseErrorsPage />, { admin: true }),
      },
      {
        path: '/parsers',
        element: lazyPage('парсеры', <ParsersPage />, { admin: true }),
      },
      {
        path: '/parser-test',
        element: lazyPage('тест парсеров', <ParserTestPage />, { admin: true }),
      },
      {
        path: '/geo-missing',
        element: lazyPage('IP без координат', <GeoMissingPage />, { admin: true }),
      },
      {
        path: '/geo-ranges',
        element: lazyPage('база GeoIP', <GeoRangesPage />, { admin: true }),
      },
      { path: '/anomalies', element: lazyPage('аномалии', <AnomaliesPage />) },
      {
        path: '/anomalies/engine',
        element: lazyPage('движок аномалий', <AnomalyEnginePage />, { admin: true }),
      },
      { path: '/hunts', element: lazyPage('охоты', <HuntsPage />) },
      { path: '/investigate', element: lazyPage('разбор', <InvestigatePage />) },
      {
        path: '/reputation',
        element: lazyPage('репутация', <ReputationPage />, { admin: true }),
      },
      {
        path: '/connectors',
        element: lazyPage('коннекторы', <ConnectorsPage />, { admin: true }),
      },
      { path: '/login.html', element: <Navigate to="/login" replace /> },
      { path: '/index.html', element: <Navigate to="/" replace /> },
      { path: '/system.html', element: <Navigate to="/system" replace /> },
      { path: '/users.html', element: <Navigate to="/users" replace /> },
      { path: '/api-tokens.html', element: <Navigate to="/api-tokens" replace /> },
      { path: '/tls.html', element: <Navigate to="/tls" replace /> },
      { path: '/parse-errors.html', element: <Navigate to="/parse-errors" replace /> },
      { path: '/parser-test.html', element: <Navigate to="/parser-test" replace /> },
      { path: '/geo-missing.html', element: <Navigate to="/geo-missing" replace /> },
      { path: '/geo-ranges.html', element: <Navigate to="/geo-ranges" replace /> },
      { path: '/reputation.html', element: <Navigate to="/reputation" replace /> },
      { path: '/anomalies.html', element: <Navigate to="/anomalies" replace /> },
      { path: '/investigate.html', element: <Navigate to="/investigate" replace /> },
      {
        path: '/change-password.html',
        element: <Navigate to="/change-password" replace />,
      },
      {
        path: '*',
        element: (
          <Lazy label="404">
            <NotFoundPage />
          </Lazy>
        ),
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
