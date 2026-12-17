import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useGlobal } from 'qapp-core';
import { useSearchIndex } from './useSearchIndex';
import { useHiddenPublishers } from './useHiddenPublishers';
import {
  IndexedPublication,
  PublicationHit,
  isAbortError,
  searchPublications,
  serverSearchPublications,
} from '../utils/searchIndex';
import {
  WriterHit,
  fetchAvatarNames,
  rankWriters,
  searchNames,
} from '../utils/searchWriters';
import {
  fold,
  parseQuery,
  parseSubwireLink,
  tokenize,
} from '../utils/searchText';

export type SearchMode = 'typeahead' | 'full';
export type NamesStatus = 'idle' | 'loading' | 'ready' | 'error';

const TYPEAHEAD_PUBLICATIONS = 6;
const TYPEAHEAD_WRITERS = 4;
const FULL_WRITERS = 50;
const NAMES_PAGE = 10;
const NAMES_DEBOUNCE = 250;

interface NamesState {
  q: string;
  names: string[];
  exhausted: boolean;
}

/**
 * One search over writers and publications. Publications match locally from
 * the index on every keystroke; Qortal names are fetched (debounced and
 * abortable) once the query has two characters.
 */
export function useUnifiedSearch(q: string, { mode }: { mode: SearchMode }) {
  const { auth } = useGlobal();
  const parsed = useMemo(() => parseQuery(q), [q]);
  const direct = useMemo(() => parseSubwireLink(q), [q]);
  const text = useDeferredValue(direct ? '' : parsed.text);
  const writersOnly = parsed.writersOnly;
  const tokens = useMemo(() => tokenize(text), [text]);

  const {
    snapshot,
    status: indexStatus,
    loading: indexLoading,
    ensure,
    refresh,
  } = useSearchIndex();

  useEffect(() => {
    if (text) ensure();
  }, [text, ensure]);

  // Hidden publishers are left out of both lists
  const { hidden, isHidden } = useHiddenPublishers();
  const hasHidden = hidden.length > 0;

  // --- Publications (local) -------------------------------------------------
  const [serverRows, setServerRows] = useState<{
    q: string;
    rows: IndexedPublication[];
  }>({ q: '', rows: [] });

  const wantServer = mode === 'full' && !!snapshot?.partial && !writersOnly;
  useEffect(() => {
    if (!wantServer || !snapshot || text.length < 2) return;
    const ctrl = new AbortController();
    serverSearchPublications(snapshot.prefixes, text, ctrl.signal)
      .then((rows) => setServerRows({ q: text, rows }))
      .catch(() => {
        // The local results still show.
      });
    return () => ctrl.abort();
  }, [wantServer, snapshot, text]);

  const matchedPublications = useMemo((): PublicationHit[] => {
    if (writersOnly || !snapshot || !text) return [];
    let source: { rows: IndexedPublication[] } = snapshot;
    if (wantServer && serverRows.q === text && serverRows.rows.length) {
      const seen = new Set(snapshot.rows.map((r) => r.identifier));
      source = {
        rows: [
          ...snapshot.rows,
          ...serverRows.rows.filter((r) => !seen.has(r.identifier)),
        ],
      };
    }
    return searchPublications(source, text);
  }, [writersOnly, snapshot, text, wantServer, serverRows]);
  const allPublications = useMemo(
    () =>
      hasHidden
        ? matchedPublications.filter((hit) => !isHidden(hit.row.name))
        : matchedPublications,
    [matchedPublications, hasHidden, isHidden]
  );

  const publications = useMemo(
    () =>
      mode === 'typeahead'
        ? allPublications.slice(0, TYPEAHEAD_PUBLICATIONS)
        : allPublications,
    [mode, allPublications]
  );

  // --- Writers (index now, network names after a pause) ---------------------
  const [names, setNames] = useState<NamesState>({
    q: '',
    names: [],
    exhausted: false,
  });
  const [namesStatus, setNamesStatus] = useState<NamesStatus>('idle');
  const [retryToken, setRetryToken] = useState(0);
  const seqRef = useRef(0);

  useEffect(() => {
    const seq = ++seqRef.current;
    if (text.length < 2) {
      setNamesStatus('idle');
      return;
    }
    const ctrl = new AbortController();
    setNamesStatus('loading');
    const timer = setTimeout(
      async () => {
        try {
          const res = await searchNames(text, ctrl.signal, {
            limit: NAMES_PAGE,
          });
          if (seq !== seqRef.current) return;
          setNames({ q: text, names: res.names, exhausted: res.exhausted });
          setNamesStatus('ready');
        } catch (e) {
          if (isAbortError(e) || seq !== seqRef.current) return;
          setNamesStatus('error');
        }
      },
      mode === 'typeahead' ? NAMES_DEBOUNCE : 0
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [text, mode, retryToken]);

  // Extra pages of names for the results page ("Load more").
  const [more, setMore] = useState<{
    q: string;
    offset: number;
    names: string[];
    exhausted: boolean;
    loading: boolean;
  }>({ q: '', offset: 0, names: [], exhausted: false, loading: false });
  const moreCtrlRef = useRef<AbortController | null>(null);

  useEffect(() => {
    moreCtrlRef.current?.abort();
  }, [text]);
  useEffect(() => () => moreCtrlRef.current?.abort(), []);

  const loadMoreWriters = useCallback(async () => {
    if (!text || text.length < 2) return;
    const current = more.q === text ? more : null;
    const offset = (current?.offset ?? 0) + NAMES_PAGE * 2;
    moreCtrlRef.current?.abort();
    const ctrl = new AbortController();
    moreCtrlRef.current = ctrl;
    setMore((m) => ({
      ...(m.q === text
        ? m
        : { q: text, offset: 0, names: [], exhausted: false }),
      loading: true,
    }));
    try {
      const res = await searchNames(text, ctrl.signal, {
        limit: NAMES_PAGE,
        offset,
      });
      setMore((m) => ({
        q: text,
        offset,
        names: [...(m.q === text ? m.names : []), ...res.names],
        exhausted: res.exhausted,
        loading: false,
      }));
    } catch (e) {
      if (isAbortError(e)) return;
      setMore((m) => ({ ...m, loading: false }));
    }
  }, [text, more]);

  const networkNames = useMemo(() => {
    const ft = fold(text);
    // While a new name search is pending, keep the previous names that still
    // match, so the list doesn't flicker.
    const base =
      names.q === text
        ? names.names
        : names.names.filter((n) => fold(n).includes(ft));
    return more.q === text ? [...base, ...more.names] : base;
  }, [names, more, text]);

  const matchedWriters = useMemo(
    () => (text ? rankWriters(snapshot, text, networkNames, auth?.name) : []),
    [snapshot, text, networkNames, auth?.name]
  );
  const rankedWriters = useMemo(
    () =>
      hasHidden
        ? matchedWriters.filter((hit) => !isHidden(hit.name))
        : matchedWriters,
    [matchedWriters, hasHidden, isHidden]
  );

  const writerLimit =
    mode === 'typeahead'
      ? TYPEAHEAD_WRITERS
      : FULL_WRITERS + (more.q === text ? more.names.length : 0);
  const writers: WriterHit[] = useMemo(
    () => rankedWriters.slice(0, writerLimit),
    [rankedWriters, writerLimit]
  );
  const writersCapped = rankedWriters.length > writerLimit;
  const hasMoreWriters =
    mode === 'full' &&
    text.length >= 2 &&
    names.q === text &&
    !(more.q === text ? more.exhausted : names.exhausted);

  // --- Avatars ---------------------------------------------------------------
  const [avatarNames, setAvatarNames] = useState<Set<string>>(new Set());
  const writerNamesKey = writers.map((w) => w.name).join('\n');
  useEffect(() => {
    if (!writerNamesKey) return;
    const ctrl = new AbortController();
    fetchAvatarNames(writerNamesKey.split('\n'), ctrl.signal)
      .then((set) => setAvatarNames(set))
      .catch(() => {
        // Letters instead of avatars.
      });
    return () => ctrl.abort();
  }, [writerNamesKey]);

  const retry = useCallback(() => {
    refresh();
    setRetryToken((n) => n + 1);
  }, [refresh]);

  const indexState: 'loading' | 'ready' | 'error' = snapshot
    ? 'ready'
    : indexStatus === 'error' && !indexLoading
      ? 'error'
      : 'loading';

  const pending = text !== (direct ? '' : parsed.text);

  return {
    query: text,
    tokens,
    writersOnly,
    writers,
    writersTotal: rankedWriters.length,
    writersCapped,
    hasMoreWriters,
    loadingMoreWriters: more.q === text && more.loading,
    loadMoreWriters,
    avatarNames,
    publications,
    publicationsTotal: allPublications.length,
    /** Matches left out because their publisher is hidden */
    hiddenMatches:
      matchedPublications.length -
      allPublications.length +
      matchedWriters.length -
      rankedWriters.length,
    direct,
    status: { index: indexState, names: namesStatus },
    settled:
      !pending &&
      (indexState !== 'loading' || writersOnly) &&
      namesStatus !== 'loading',
    partial: !!snapshot?.partial,
    snapshot,
    retry,
  };
}
