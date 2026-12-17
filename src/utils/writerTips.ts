/**
 * The tips a writer got. On their publications, counted as each
 * publication's page counts them: its records whose payments check out, plus
 * on a public one the tips that came with comments, one per payment. And
 * from their own page, whose records are on their name. Only what has tips
 * is loaded: one search of every tip record, and the comment search the
 * cards share, tell which. If any of it can't be loaded, there is no total
 * rather than a wrong one.
 */
import { qortUnits } from './tqc1';
import { requestThread } from './tqc1Counts';
import {
  loadArticleTips,
  loadCommentTips,
  mergeCommentTips,
  parseTipDescription,
  type HashFn,
  type TipRecord,
  type TipRow,
  writerTipSubject,
} from './tipQdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** What a writer was tipped. */
export interface WriterTips {
  /** QORT in all. */
  total: number;
  /** Tips: one per payment. */
  count: number;
  /** Different people who tipped. */
  supporters: number;
}

export interface WriterPublication {
  /** The writer's name as the publication has it. */
  name: string;
  identifier: string;
  /** For subscribers: as on its page, only its records count. */
  group: boolean;
  created: number;
}

/** Publications loaded at a time, so a busy writer doesn't flood the node. */
const AT_A_TIME = 3;

async function mapAFew<T, R>(
  items: readonly T[],
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(AT_A_TIME, items.length) }, worker)
  );
  return results;
}

/**
 * Of what a writer was tipped on (their publications, their page), what has
 * tip records to them, from one search.
 */
async function withTipRecords(
  writer: string,
  subjects: ReadonlySet<string>,
  hash: HashFn
): Promise<Set<string>> {
  const tipHash = await hash('tip');
  if (!tipHash) return new Set();
  const rows = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: 'DOCUMENT',
    identifier: tipHash,
    prefix: true,
    includeMetadata: true,
    mode: 'ALL',
    excludeBlocked: true,
    limit: 0,
  });
  const writerKey = writer.trim().toLowerCase();
  const found = new Set<string>();
  for (const row of Array.isArray(rows) ? (rows as TipRow[]) : []) {
    const description = row?.metadata?.description;
    const tip = description ? parseTipDescription(description) : null;
    if (
      tip &&
      tip.author.toLowerCase() === writerKey &&
      subjects.has(tip.article)
    ) {
      found.add(tip.article);
    }
  }
  return found;
}

/**
 * The public publications whose threads have a comment carrying a tip. Their
 * threads come from the search the cards' comment counts share.
 */
async function withTipComments(
  publications: readonly WriterPublication[]
): Promise<Set<string>> {
  const tipped = await Promise.all(
    publications.map((publication) =>
      requestThread(publication).then(({ rows }) =>
        rows.some((row) => row.metadata?.description?.includes('~tip:'))
      )
    )
  );
  return new Set(
    publications.filter((_, i) => tipped[i]).map((p) => p.identifier)
  );
}

/**
 * Every tip a writer got, one per payment: on these publications of theirs,
 * and from their page.
 */
export async function loadWriterTips(
  writer: string,
  publications: readonly WriterPublication[],
  hash: HashFn
): Promise<TipRecord[]> {
  const page = writerTipSubject(writer);
  const [records, comments] = await Promise.all([
    withTipRecords(
      writer,
      new Set([page, ...publications.map((p) => p.identifier)]),
      hash
    ),
    withTipComments(publications.filter((p) => !p.group)),
  ]);
  const tipped = publications.filter(
    (p) => records.has(p.identifier) || comments.has(p.identifier)
  );
  const tippedOn = async (p: WriterPublication) => {
    const checked = records.has(p.identifier)
      ? await loadArticleTips(p.identifier, p.name, hash)
      : [];
    if (!comments.has(p.identifier)) return checked;
    const fromComments = await loadCommentTips(p.identifier, p.name, hash);
    return fromComments.length
      ? mergeCommentTips(checked, fromComments, p.identifier, p.name)
      : checked;
  };
  const [fromPage, perPublication] = await Promise.all([
    records.has(page) ? loadArticleTips(page, writer, hash) : [],
    mapAFew(tipped, tippedOn),
  ]);

  // One payment counts once
  const bySignature = new Map<string, TipRecord>();
  for (const tip of [...fromPage, ...perPublication.flat()]) {
    if (!bySignature.has(tip.signature)) bySignature.set(tip.signature, tip);
  }
  return [...bySignature.values()];
}

/** A writer's tips in numbers. */
export function summarizeTips(
  tips: readonly Pick<TipRecord, 'name' | 'amount'>[]
): WriterTips {
  // Added in whole units, so 0.1 + 0.2 makes 0.3
  const units = tips.reduce((sum, tip) => sum + qortUnits(tip.amount), 0);
  return {
    total: units / qortUnits(1),
    count: tips.length,
    supporters: new Set(tips.map((tip) => tip.name.toLowerCase())).size,
  };
}
