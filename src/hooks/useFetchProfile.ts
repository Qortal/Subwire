import { useState, useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import { fetchProfileFromQdn, Profile } from '../utils/profileQdn';

interface UseFetchProfileReturn {
  profile: Profile | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Hook to fetch a user's profile from QDN
 * @param qortalName - The Qortal name of the user whose profile to fetch
 * @returns Profile data, loading state, error state, and refetch function
 */
export function useFetchProfile(qortalName: string): UseFetchProfileReturn {
  const { identifierOperations } = useGlobal();
  // The result remembers which name it belongs to, so a page that switches
  // from one author to another never shows the previous author's profile.
  const [result, setResult] = useState<{
    name: string;
    profile: Profile | null;
    error: string | null;
  } | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [refetchTrigger, setRefetchTrigger] = useState(0);

  useEffect(() => {
    // Each run owns its request. A later run (new name, refetch, or React
    // running the effect twice in development) makes this one ignore its result.
    let cancelled = false;

    const fetchProfile = async () => {
      if (!qortalName) {
        setResult({
          name: '',
          profile: null,
          error: 'Qortal name is required',
        });
        setIsFetching(false);
        return;
      }

      setIsFetching(true);

      try {
        const { profile: fetchedProfile, error: fetchError } =
          await fetchProfileFromQdn(qortalName, identifierOperations);

        if (cancelled) return;

        setResult({
          name: qortalName,
          profile: fetchError ? null : fetchedProfile,
          error: fetchError,
        });
      } catch (err) {
        if (cancelled) return;
        console.error('Error fetching profile:', err);
        setResult({
          name: qortalName,
          profile: null,
          error: err instanceof Error ? err.message : 'Failed to fetch profile',
        });
      } finally {
        if (!cancelled) {
          setIsFetching(false);
        }
      }
    };

    fetchProfile();

    return () => {
      cancelled = true;
    };
  }, [qortalName, identifierOperations, refetchTrigger]);

  const refetch = () => {
    setRefetchTrigger((prev) => prev + 1);
  };

  const current = result && result.name === qortalName ? result : null;

  return {
    profile: current?.profile ?? null,
    isLoading: isFetching || !current,
    error: current?.error ?? null,
    refetch,
  };
}
