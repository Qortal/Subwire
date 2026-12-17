import { GlobalProvider } from 'qapp-core';
import Layout from './styles/Layout';
import { publicSalt } from './qapp-config';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { useTestIdentifiers } from './constants/qdn';
import { noteNavigation } from './utils/navigationHistory';

export const AppWrapper = () => {
  const location = useLocation();
  const navigationType = useNavigationType();
  const shownPathRef = useRef<string | null>(null);

  // Any location but the one a fresh load starts on (key 'default')
  useEffect(() => {
    if (location.key !== 'default') noteNavigation();
  }, [location.key]);

  useEffect(() => {
    const isNewPage = shownPathRef.current !== location.pathname;
    shownPathRef.current = location.pathname;
    // Back/forward keeps the scroll place (lists restore their own position),
    // and so does a change on the same page, such as a list's tab or order
    if (!isNewPage || navigationType === 'POP') return;
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
  }, [location.pathname, navigationType]);
  return (
    <GlobalProvider
      config={{
        appName: useTestIdentifiers ? 'perennial-dev' : 'subwire',
        auth: {
          balanceSetting: {
            interval: 180000,
            onlyOnMount: false,
          },
          authenticateOnMount: true,
        },
        publicSalt: publicSalt,
      }}
    >
      <Layout />
    </GlobalProvider>
  );
};
