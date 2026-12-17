import {
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { mentionText } from '../utils/commentText';

declare const qortalRequest: (params: {
  action: string;
  query?: string;
  prefix?: boolean;
  limit?: number;
}) => Promise<unknown>;

const MAX_SUGGESTIONS = 6;

/** The `@word` being typed just before the caret, if any. */
function mentionAt(text: string, caret: number) {
  const before = text.slice(0, caret);
  const match = /(^|\s)@(\{[^}\n]*|[^\s@{}]*)$/.exec(before);
  if (!match) return null;
  const start = match.index + match[1].length;
  return { start, query: match[2].replace(/^\{/, '') };
}

interface MentionOptions {
  text: string;
  /** Sets the text after a name is picked. */
  setText: (text: string) => void;
  maxLength: number;
  /** Names to offer first, such as the thread's commenters and the author. */
  knownNames: string[];
  inputRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * Names to suggest after `@`: the known names, then Core's from two typed
 * characters on. A picked name goes in as `@{Name}` when it has a space, so
 * the whole name is mentioned.
 */
export function useMentionSuggestions({
  text,
  setText,
  maxLength,
  knownNames,
  inputRef,
}: MentionOptions) {
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [searched, setSearched] = useState<string[]>([]);
  const [active, setActive] = useState(0);

  const query = mention?.query ?? '';
  useEffect(() => {
    if (query.length < 2) {
      setSearched([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      qortalRequest({
        action: 'SEARCH_NAMES',
        query,
        prefix: true,
        limit: 5,
      })
        .then((result) => {
          if (!alive || !Array.isArray(result)) return;
          setSearched(
            result
              .map((r) => (r as { name?: unknown })?.name)
              .filter((n): n is string => typeof n === 'string')
          );
        })
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    const out: string[] = [];
    const seen = new Set<string>();
    for (const name of [...knownNames, ...searched]) {
      const key = name.toLowerCase();
      if (seen.has(key) || !key.startsWith(q)) continue;
      seen.add(key);
      out.push(name);
      if (out.length >= MAX_SUGGESTIONS) break;
    }
    return out;
  }, [mention, knownNames, searched]);

  /** Looks for an `@word` at the caret after a change or a caret move. */
  const update = (value: string, caret: number | null) => {
    const found = caret === null ? null : mentionAt(value, caret);
    // A select event for the same word keeps the highlighted name.
    if (
      found &&
      mention &&
      found.start === mention.start &&
      found.query === mention.query
    ) {
      return;
    }
    setMention(found);
    setActive(0);
  };

  const close = () => setMention(null);

  const pick = (name: string) => {
    const input = inputRef.current;
    if (!mention || !input) return;
    const caret = input.selectionStart ?? text.length;
    const inserted = `${mentionText(name)} `;
    const next = text.slice(0, mention.start) + inserted + text.slice(caret);
    setText(next.slice(0, maxLength));
    setMention(null);
    const at = mention.start + inserted.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(at, at);
    });
  };

  /** The list's keys (arrows, Enter, Tab, Escape). True when one was used. */
  const handleKeyDown = (e: KeyboardEvent) => {
    if (!suggestions.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(suggestions[active] ?? suggestions[0]);
      return true;
    }
    if (e.key === 'Escape') {
      // Closes the list only, not a dialog around the box.
      e.preventDefault();
      e.stopPropagation();
      setMention(null);
      return true;
    }
    return false;
  };

  return { suggestions, active, update, close, pick, handleKeyDown };
}
