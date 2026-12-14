import { useEffect, useMemo, useState } from 'react';
import { useGlobal } from 'qapp-core';
import type { Tqc1Body, Tqc1Tree } from '../utils/tqc1';
import { flattenNodes } from '../utils/tqc1Qdn';
import { checkCommentTips, tipHashFn, type CommentTip } from '../utils/tipQdn';
import { bodyKey } from './useCommentThread';

/** A payment not found yet is looked for again after this long. */
const RECHECK_MS = 60_000;

export interface CommentTips {
  /** Tips that count or are being checked, by comment identifier. */
  tips: Map<string, CommentTip>;
  /** Comments whose tip has been checked: missing from `tips`, it failed. */
  checked: Set<string>;
}

const NONE: CommentTips = { tips: new Map(), checked: new Set() };

/** The tips a thread's comments carry, checked on chain. */
export function useCommentTips({
  S,
  publisher,
  tree,
  bodies,
}: {
  S: string | null;
  publisher: string;
  tree: Tqc1Tree | null;
  bodies: Map<string, Tqc1Body>;
}): CommentTips {
  const { identifierOperations } = useGlobal();
  const hash = useMemo(
    () => (identifierOperations ? tipHashFn(identifierOperations) : null),
    [identifierOperations]
  );
  const [result, setResult] = useState<CommentTips>(NONE);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!S || !tree) return;
    const nodes = flattenNodes(tree.comments).filter(
      (node) => node.tip && !node.deleted
    );
    if (!nodes.length) {
      setResult((prev) => (prev.checked.size ? NONE : prev));
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    checkCommentTips({
      S,
      publisher,
      nodes,
      bodyOf: (node) => bodies.get(bodyKey(node)),
      hash,
    })
      .then((tips) => {
        if (!alive) return;
        // A comment whose body isn't here yet hasn't really been checked.
        const checked = new Set(
          nodes
            .filter((node) => bodies.has(bodyKey(node)))
            .map((node) => node.identifier)
        );
        setResult({ tips, checked });
        if ([...tips.values()].some((tip) => tip.state === 'checking')) {
          timer = setTimeout(() => setRound((n) => n + 1), RECHECK_MS);
        }
      })
      .catch((error) => console.error('Tips could not be checked:', error));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [S, publisher, tree, bodies, hash, round]);

  return result;
}
