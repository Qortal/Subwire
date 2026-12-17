import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { buildIndexPrefixes, IndexPrefixes } from '../utils/searchIndex';

// The same for the whole session, so later cards have them at once
let built: IndexPrefixes | null = null;

/**
 * The identifier prefixes that tell an essay from an episode and a public
 * post from one for subscribers (see `classify`). Null until built.
 */
export function useIndexPrefixes(): IndexPrefixes | null {
  const { identifierOperations } = useGlobal();
  const [prefixes, setPrefixes] = useState(built);

  useEffect(() => {
    if (prefixes || !identifierOperations) return;
    let active = true;
    buildIndexPrefixes(identifierOperations)
      .then((result) => {
        built = result;
        if (active) setPrefixes(result);
      })
      .catch((error) => {
        console.error('Failed to build search prefixes:', error);
      });
    return () => {
      active = false;
    };
  }, [prefixes, identifierOperations]);

  return prefixes;
}
