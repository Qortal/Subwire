import { GlobalProvider } from 'qapp-core';
import Layout from './styles/Layout';
import { publicSalt } from './qapp-config';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useEffect } from 'react';
import { useTestIdentifiers } from './constants/qdn';

export const AppWrapper = () => {
  const location = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    // Back/forward keeps the scroll place (lists restore their own position)
    if (navigationType === 'POP') return;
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
