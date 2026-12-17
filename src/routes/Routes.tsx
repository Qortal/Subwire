import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppWrapper } from '../AppWrapper';
import { Layout } from '../components/Layout';
import { AccountGate } from '../components/AccountGate';
import {
  HomePage,
  DiscoverPage,
  ArticlePage,
  WritePage,
  PostTypeSelectionPage,
  EditArticlePage,
  MyPublicationsPage,
  ProfilePage,
  SearchPage,
  SettingsPage,
  WritersPage,
} from '../pages';

interface CustomWindow extends Window {
  _qdnBase: string;
}
const customWindow = window as unknown as CustomWindow;
const baseUrl = customWindow?._qdnBase || '';

// Created once: a new router on every render would remount the whole app
let router: ReturnType<typeof createBrowserRouter> | undefined;

export function Routes() {
  router ??= createBrowserRouter(
    [
      {
        path: '/',
        element: <AppWrapper />,
        children: [
          {
            element: <Layout />,
            children: [
              {
                index: true,
                element: <HomePage />,
              },
              {
                path: 'discover',
                element: <DiscoverPage />,
              },
              {
                path: 'search',
                element: <SearchPage />,
              },
              {
                path: 'writers',
                element: <WritersPage />,
              },
              {
                path: 'edit/:name/:identifier',
                element: (
                  <AccountGate>
                    <EditArticlePage />
                  </AccountGate>
                ),
              },
              {
                path: 'my-publications',
                element: (
                  <AccountGate>
                    <MyPublicationsPage />
                  </AccountGate>
                ),
              },
              {
                path: 'settings',
                element: <SettingsPage />,
              },
              {
                path: 'write',
                element: (
                  <AccountGate>
                    <PostTypeSelectionPage />
                  </AccountGate>
                ),
              },
              {
                path: 'write/:type',
                element: (
                  <AccountGate>
                    <WritePage />
                  </AccountGate>
                ),
              },
            ],
          },
          {
            // Profile page without Layout - feels like author's personal site
            path: 'author/:name',
            element: <ProfilePage />,
          },
          {
            // Article pages without Layout - immersive reading experience
            path: 'publication/:name/:identifier',
            element: <ArticlePage />,
          },
          {
            path: 'article/:name/:identifier',
            element: <ArticlePage />,
          },
        ],
      },
    ],
    {
      basename: baseUrl,
    }
  );

  return <RouterProvider router={router} />;
}
