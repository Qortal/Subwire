import { Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { AppWrapper } from '../AppWrapper';
import { Layout } from '../components/Layout';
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
} from '../pages';

interface CustomWindow extends Window {
  _qdnBase: string;
}
const customWindow = window as unknown as CustomWindow;
const baseUrl = customWindow?._qdnBase || '';

export function Routes() {
  const router = createBrowserRouter(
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
                path: 'edit/:name/:identifier',
                element: <EditArticlePage />,
              },
              {
                path: 'my-publications',
                element: <MyPublicationsPage />,
              },
              {
                path: 'settings',
                element: (
                  <Suspense
                    fallback={
                      <Box
                        sx={{ display: 'flex', justifyContent: 'center', p: 8 }}
                      >
                        <CircularProgress />
                      </Box>
                    }
                  >
                    <SettingsPage />
                  </Suspense>
                ),
              },
              {
                path: 'write',
                element: <PostTypeSelectionPage />,
              },
              {
                path: 'write/:type',
                element: <WritePage />,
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
