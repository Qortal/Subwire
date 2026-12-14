import { lazy } from 'react';

export { HomePage } from './HomePage';
export { DiscoverPage } from './DiscoverPage';
export { ArticlePage } from './ArticlePage';
export { WritePage } from './WritePage';
export { PostTypeSelectionPage } from './PostTypeSelectionPage';
export { EditArticlePage } from './EditArticlePage';
export { MyPublicationsPage } from './MyPublicationsPage';
export { ProfilePage } from './ProfilePage';
export { SearchPage } from './SearchPage';

// Opened rarely, so it loads only when first visited
export const SettingsPage = lazy(() => import('./SettingsPage'));
