import { lazyPage, prefetchWhenIdle } from '../routes/lazyPage';

// Only the home page is in the main bundle. The others load when first opened.
export { HomePage } from './HomePage';
export const DiscoverPage = lazyPage(() =>
  import('./DiscoverPage').then((m) => m.DiscoverPage)
);
export const ArticlePage = lazyPage(
  () => import('./ArticlePage').then((m) => m.ArticlePage),
  { fullPage: true }
);
export const WritePage = lazyPage(() =>
  import('./WritePage').then((m) => m.WritePage)
);
export const PostTypeSelectionPage = lazyPage(() =>
  import('./PostTypeSelectionPage').then((m) => m.PostTypeSelectionPage)
);
export const EditArticlePage = lazyPage(() =>
  import('./EditArticlePage').then((m) => m.EditArticlePage)
);
export const MyPublicationsPage = lazyPage(() =>
  import('./MyPublicationsPage').then((m) => m.MyPublicationsPage)
);
export const ProfilePage = lazyPage(
  () => import('./ProfilePage').then((m) => m.ProfilePage),
  { fullPage: true }
);
export const SearchPage = lazyPage(() =>
  import('./SearchPage').then((m) => m.SearchPage)
);
export const WritersPage = lazyPage(() =>
  import('./WritersPage').then((m) => m.WritersPage)
);
// Opened rarely, so it loads only when first visited
export const SettingsPage = lazyPage(() =>
  import('./SettingsPage').then((m) => m.SettingsPage)
);

// The pages people open most after the home page
prefetchWhenIdle([
  () => import('./DiscoverPage'),
  () => import('./ArticlePage'),
]);
