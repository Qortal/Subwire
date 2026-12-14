/**
 * Tips: QORT a reader sends an article's author, tied to the article by a
 * small public record, so everyone can see who supported it and how much.
 *
 * A PAYMENT carries no reference to an article, so after the payment the
 * tipper publishes a DOCUMENT under their own name:
 *   identifier  h('tip') + h(<article identifier>) + 8 random characters
 *   title       tip
 *   description ~sig<payment signature>~,~p<article identifier>~,~to<author>~,~a<amount>~
 *   body        base64 JSON {signature, article, author, amount, timestamp}
 * where h() is the same salted 14-character hash the like identifiers use.
 * One prefix search with metadata finds every tip on an article.
 *
 * A record counts only once its payment checks out on chain: a PAYMENT of
 * the stated amount from the address that owns the publishing name to the
 * address that owns the author's name.
 *
 * A tip can also come with a comment in the article's shared thread (tqc1):
 * the comment carries `~tip:{amount}:{first 16 characters of the signature}~`
 * in its description and `"tip": {signature, amount}` in its body. Record and
 * comment are published together and share the payment's signature. A
 * payment counts once, for the subject of its earliest claim (record or
 * comment) that checks out.
 */
import { EnumCollisionStrength } from 'qapp-core';
import {
  articleSubject,
  buildTree,
  commentIdentifier,
  DELETED_MAX_SIZE,
  lowerName,
  parseCommentIdentifier,
  parseDescription,
  qortUnits,
  readBodyTip,
  subjectFromRows,
  threadKey,
  tipAmountText,
  tipsAgree,
  TQC1_PREFIX,
  TQC1_SERVICE,
  tqc1Subjects,
  type Tqc1Body,
  type Tqc1Node,
  type Tqc1Row,
} from './tqc1';
import {
  addPending,
  dropPending,
  fetchMissingBodies,
  fetchThreadRows,
  flattenNodes,
  listsSubjectRecord,
  markPending,
  peekThreadRows,
  prepareComment,
  prepareSubjectRecord,
  readCommentBodyIfThere,
  sendResourcesReportingFailures,
  sentRows,
  type PreparedComment,
  type PreparedPublish,
  type Resource,
} from './tqc1Qdn';
import { hashtagsOf, mentionsOf } from './commentText';

export { tipAmountText };

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export type HashFn = (value: string) => Promise<string | null | undefined>;

/** The hash function the like identifiers use, from qapp-core. */
export const tipHashFn = (identifierOperations: {
  hashString: (
    value: string,
    strength: EnumCollisionStrength
  ) => Promise<string>;
}): HashFn => {
  return (value: string) =>
    identifierOperations.hashString(value, EnumCollisionStrength.HIGH);
};

const RANDOM_CHARS = 8;
const MAX_ROWS = 100;
const MAX_PAGES = 5;
/** Only a tipper's newest records on one article are read. */
const MAX_PER_TIPPER = 5;
const MAX_DECIMALS = 8;
/** The network's fee for a payment or a publish, in QORT. */
export const UNIT_FEE = 0.01;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{40,100}$/;
const AMOUNT = /^\d+(\.\d{1,8})?$/;
/** A deleted resource is republished as "RA==", which Core reports as 32. */
const DELETED_SIZE = 32;
const OWNER_TTL_MS = 10 * 60 * 1000;
const ARTICLE_TTL_MS = 3 * 60 * 1000;
/** A payment not found yet may still be on its way into a block. */
const MISSING_PAYMENT_RETRY_MS = 60 * 1000;
/** A record may come a while after its payment (a retry), never long before. */
const PAYMENT_BEFORE_RECORD_MS = 24 * 60 * 60 * 1000;
const PAYMENT_AFTER_RECORD_MS = 10 * 60 * 1000;
/**
 * A comment's payment comes before it, so one still missing this long after
 * the comment never came: the tip is then left out, not shown as checking.
 */
const MISSING_PAYMENT_GIVE_UP_MS = 30 * 60 * 1000;

/** One tip as its record describes it. */
export interface TipRecord {
  /** Who sent it. */
  name: string;
  /** The record's identifier ('' for your own before it is published). */
  identifier: string;
  article: string;
  /** The article's author, who was paid. */
  author: string;
  /** The payment's signature ('' for your own while it is looked up). */
  signature: string;
  amount: number;
  created: number;
  /** The id (C) of the comment that came with it, in the article's thread. */
  comment?: string;
}

/** The comment a tip comes with, kept until it is published. */
export interface TipComment {
  /** Its id in the article's thread, chosen before paying. */
  C: string;
  text: string;
  published: boolean;
  /** The thread's subject record went out with it: not sent again. */
  subjectSent?: boolean;
  /**
   * The comment went out but the thread's subject record with it didn't:
   * still to send, until a search shows the thread has one (anyone's).
   */
  subjectPending?: boolean;
}

/** Your own tip from this session, shown before others can see it. */
export interface OwnTip extends TipRecord {
  /** A local key, stable while the signature and identifier change. */
  key: string;
  /**
   * recording: the record is being published.
   * recorded: the record is out; it shows to others once Core indexes it.
   * unrecorded: the payment went through but the record did not.
   */
  status: 'recording' | 'recorded' | 'unrecorded';
  /** The tipper's address, which paid. */
  sender: string;
  /** The author's address, which was paid. */
  recipient: string;
  /** When the send started, to find the payment again. */
  since: number;
  /** The record is out (the comment may still wait). */
  recordPublished?: boolean;
  /** Words sent with the tip, published as a comment on the article. */
  tipComment?: TipComment;
}

/** Everything one person tipped an article, under one avatar. */
export interface Tipper {
  name: string;
  /** QORT in all. */
  total: number;
  count: number;
  /** When their newest tip was sent. */
  latest: number;
  /** At least one of their tips is your own and not seen by others yet. */
  pending: boolean;
  /** The id (C) of the comment of their newest tip that has one. */
  comment?: string;
}

export type TipRow = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
  size?: number;
  metadata?: { title?: string; description?: string } | null;
};

// --- Amounts ------------------------------------------------------------------

const toUnits = qortUnits;

/** For display: grouped, with up to 8 decimals. */
export const formatQort = (amount: number): string =>
  amount.toLocaleString('en-US', { maximumFractionDigits: MAX_DECIMALS });

// --- Identifiers and records --------------------------------------------------

/** Where every tip record on one article starts. */
export async function articleTipPrefix(
  hash: HashFn,
  article: string
): Promise<string | null> {
  const [tipHash, articleHash] = await Promise.all([
    hash('tip'),
    hash(article),
  ]);
  return tipHash && articleHash ? tipHash + articleHash : null;
}

/**
 * What a tip sent from a writer's page is on, in place of an article: their
 * name, written as a comment on a name has it. Its records have a prefix of
 * their own, so one search finds a writer's.
 */
export const writerTipSubject = (name: string) => tqc1Subjects.name(name);

export function tipDescription(input: {
  signature: string;
  article: string;
  author: string;
  amount: number;
}): string {
  return [
    `~sig${input.signature}~`,
    `~p${input.article}~`,
    `~to${input.author}~`,
    `~a${tipAmountText(input.amount)}~`,
  ].join(',');
}

/**
 * The whole description in one anchored pattern. Values may contain `~`:
 * hashed parts of identifiers map `/` to `~` (every group essay's identifier
 * has one, e.g. 7l1NGsWiY0SgPb-ZEFaGQ-EfaNLn-ZEFaGQ.1fVJp~z-…-v1), and so may
 * names. The article never contains a comma, so it ends at the first `~,~to`.
 */
const DESCRIPTION =
  /^~sig([1-9A-HJ-NP-Za-km-z]+)~,~p(.+?)~,~to(.+)~,~a(\d+(?:\.\d{1,8})?)~$/;

/** The fields a tip record's description holds, or null when it isn't one. */
export function parseTipDescription(description: string): {
  signature: string;
  article: string;
  author: string;
  amountText: string;
} | null {
  const match = description.trim().match(DESCRIPTION);
  if (!match) return null;
  const [, signature, article, author, amountText] = match;
  return { signature, article, author: author.trim(), amountText };
}

/** A search row as a tip record, or null when it isn't a whole one. */
export function parseTipRow(row: TipRow, prefix: string): TipRecord | null {
  const name = row?.name?.trim();
  const identifier = row?.identifier?.trim();
  const description = row?.metadata?.description || '';
  if (!name || !identifier || !description) return null;
  if (row.size === DELETED_SIZE) return null;
  if (
    !identifier.startsWith(prefix) ||
    identifier.length !== prefix.length + RANDOM_CHARS
  ) {
    return null;
  }
  const fields = parseTipDescription(description);
  if (!fields) return null;
  const { signature, article, author, amountText } = fields;
  if (!SIGNATURE.test(signature) || !article || !author) return null;
  if (!AMOUNT.test(amountText)) return null;
  const amount = Number(amountText);
  if (!(amount > 0)) return null;
  // A tip to yourself would be paying yourself.
  if (author.toLowerCase() === name.toLowerCase()) return null;
  return {
    name,
    identifier,
    article,
    author,
    signature,
    amount,
    created: row.created || row.updated || 0,
  };
}

function jsonToBase64(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function randomId(length: number): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => chars[byte % chars.length]).join('');
}

// --- Chain lookups ------------------------------------------------------------

type PaymentTx = {
  type?: string;
  signature?: string;
  recipient?: string;
  creatorAddress?: string;
  amount?: string | number;
  timestamp?: number;
  /** Missing while the transaction waits to go into a block. */
  blockHeight?: number;
};

/**
 * Core also answers with transactions that aren't in a block yet, and one
 * of those can still turn invalid (e.g. two payments spending one balance).
 */
const isConfirmed = (tx: PaymentTx) =>
  typeof tx.blockHeight === 'number' && tx.blockHeight > 0;

const owners = new Map<
  string,
  { at: number; address: Promise<string | null> }
>();
const payments = new Map<string, Promise<PaymentTx | null>>();

async function fetchOwner(name: string): Promise<string | null> {
  const response = await fetch(`/names/${encodeURIComponent(name)}`);
  if (!response.ok) return null;
  const data = (await response.json()) as { owner?: unknown };
  return typeof data.owner === 'string' ? data.owner : null;
}

/** The address that owns a name, or null when it has none. Cached. */
export function nameOwner(name: string): Promise<string | null> {
  const key = name.trim().toLowerCase();
  const hit = owners.get(key);
  if (hit && Date.now() - hit.at < OWNER_TTL_MS) return hit.address;
  const address = fetchOwner(name).catch(() => null);
  owners.set(key, { at: Date.now(), address });
  void address.then((value) => {
    if (!value && owners.get(key)?.address === address) owners.delete(key);
  });
  return address;
}

function fetchPayment(signature: string): Promise<PaymentTx | null> {
  const hit = payments.get(signature);
  if (hit) return hit;
  const payment = (async () => {
    const response = await fetch(
      `/transactions/signature/${encodeURIComponent(signature)}`
    );
    if (!response.ok) return null;
    return (await response.json()) as PaymentTx;
  })().catch(() => null);
  payments.set(signature, payment);
  // A transaction is final once it is in a block. One not found yet, or not
  // in a block yet, is asked again later.
  void payment.then((tx) => {
    if (tx && isConfirmed(tx)) return;
    setTimeout(() => {
      if (payments.get(signature) === payment) payments.delete(signature);
    }, MISSING_PAYMENT_RETRY_MS);
  });
  return payment;
}

/** Whether a payment backs a tip record. */
export function paymentMatches(
  tx: PaymentTx | null,
  record: Pick<TipRecord, 'amount' | 'created'>,
  sender: string | null,
  recipient: string | null
): boolean {
  if (!tx || tx.type !== 'PAYMENT' || !sender || !recipient) return false;
  if (tx.creatorAddress !== sender || tx.recipient !== recipient) return false;
  if (sender === recipient) return false;
  if (tx.amount == null || toUnits(tx.amount) !== toUnits(record.amount)) {
    return false;
  }
  if (typeof tx.timestamp === 'number' && record.created > 0) {
    const lead = record.created - tx.timestamp;
    if (lead > PAYMENT_BEFORE_RECORD_MS || lead < -PAYMENT_AFTER_RECORD_MS) {
      return false;
    }
  }
  return true;
}

/** A few at a time, so a busy article doesn't flood the node. */
async function mapPool<T, R>(
  items: T[],
  limit: number,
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
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );
  return results;
}

// --- One payment, one tip -----------------------------------------------------

/** Rows that may claim one payment, read back to find the one it counts for. */
const MAX_SIGNATURE_ROWS = 20;
const winners = new Map<string, Promise<string | null>>();
/** null: the thread has no subject record. undefined: the search failed. */
const publishers = new Map<string, Promise<string | null | undefined>>();

/**
 * Who a subject's tips go to: a QDN subject's name, or a `name:` subject's
 * name. Transactions, blocks, addresses, groups and app subjects carry no tips.
 */
export function subjectPublisher(subject: string): string | null {
  const line = subject.split('\n')[0];
  if (line.startsWith('name:')) return line.slice(5).trim() || null;
  const match = /^[A-Z0-9_]+:(.+)$/.exec(line);
  return match ? match[1].trim() || null : null;
}

/** An article's thread key, which tip records and comments are compared by. */
export const articleThreadKey = (article: string, author: string) =>
  threadKey(articleSubject(author, article));

/** Tell the claim check who a thread's publisher is, so it needn't search. */
function knowPublisher(S: string, publisher: string) {
  if (!publishers.has(S)) publishers.set(S, Promise.resolve(publisher));
}

/** The publisher of the thread S, from its subject record. Cached. */
function threadPublisher(S: string): Promise<string | null | undefined> {
  const hit = publishers.get(S);
  if (hit) return hit;
  const found = (async () => {
    const rows = (await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: TQC1_SERVICE,
      identifier: `${TQC1_PREFIX}${S}-subject`,
      mode: 'ALL',
      includeMetadata: true,
      excludeBlocked: true,
      limit: 5,
    })) as Tqc1Row[] | null;
    if (!Array.isArray(rows)) throw new Error('Subject search failed');
    const subject = await subjectFromRows(rows, S);
    return subject ? subjectPublisher(subject) : null;
  })().catch(() => undefined);
  publishers.set(S, found);
  void found.then((name) => {
    if (!name && publishers.get(S) === found) publishers.delete(S);
  });
  return found;
}

/** One place a payment is said to be a tip: a record or a comment. */
interface Claim {
  /** The thread key of the subject it tips. */
  S: string;
  publisher: string;
  name: string;
  amount: number;
  created: number;
}

/**
 * Claims found for a payment. incomplete: some row couldn't be read just now
 * (a lookup failed), so a later claim may have won only for that reason.
 */
interface Claims {
  claims: Claim[];
  incomplete: boolean;
}

/**
 * Whether a claim's payment checks out: right sender, recipient, amount and
 * time. null: a name's owner couldn't be looked up, so it isn't known.
 */
async function claimHolds(
  claim: Claim,
  tx: PaymentTx
): Promise<boolean | null> {
  if (lowerName(claim.name) === lowerName(claim.publisher)) return false;
  const [sender, recipient] = await Promise.all([
    nameOwner(claim.name),
    nameOwner(claim.publisher),
  ]);
  if (!sender || !recipient) return null;
  return paymentMatches(tx, claim, sender, recipient);
}

/** The tip records that name a payment, as claims. */
async function recordClaims(signature: string, hash: HashFn): Promise<Claims> {
  const tipHash = await hash('tip');
  if (!tipHash) return { claims: [], incomplete: true };
  // With prefix set, Core matches the description from its start too.
  const rows = (await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: 'DOCUMENT',
    identifier: tipHash,
    prefix: true,
    description: `~sig${signature}~`,
    includeMetadata: true,
    mode: 'ALL',
    excludeBlocked: true,
    limit: MAX_SIGNATURE_ROWS,
  })) as TipRow[] | null;
  if (!Array.isArray(rows)) throw new Error('Tip search failed');
  const claims: Claim[] = [];
  let incomplete = false;
  for (const row of rows) {
    const fields = parseTipDescription(row?.metadata?.description || '');
    if (!fields || fields.signature !== signature) continue;
    const articleHash = await hash(fields.article);
    if (!articleHash) {
      incomplete = true;
      continue;
    }
    const record = parseTipRow(row, tipHash + articleHash);
    if (!record) continue;
    claims.push({
      S: await articleThreadKey(record.article, record.author),
      publisher: record.author,
      name: record.name,
      amount: record.amount,
      created: record.created,
    });
  }
  return { claims, incomplete };
}

/** The comments, in any thread, whose tip names a payment, as claims. */
async function commentClaims(signature: string): Promise<Claims> {
  const sigStart = signature.slice(0, 16);
  const rows = (await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: TQC1_SERVICE,
    identifier: TQC1_PREFIX,
    description: `:${sigStart}~`,
    mode: 'ALL',
    includeMetadata: true,
    excludeBlocked: true,
    limit: MAX_SIGNATURE_ROWS,
  })) as Tqc1Row[] | null;
  if (!Array.isArray(rows)) throw new Error('Comment search failed');
  const claims: Claim[] = [];
  let incomplete = false;
  for (const row of rows) {
    const id = parseCommentIdentifier(row?.identifier);
    const meta = parseDescription(row?.metadata?.description);
    if (!id || !meta?.tip || meta.deleted) continue;
    if ((row.size ?? Infinity) <= DELETED_MAX_SIZE) continue;
    // Search ignores case: the signature's start must match exactly.
    if (meta.tip.sigStart !== sigStart) continue;
    const body = await readCommentBodyIfThere(row);
    if (body === undefined) {
      // Not fetched (yet): it may be the earliest claim.
      incomplete = true;
      continue;
    }
    const bodyTip = readBodyTip(body);
    if (!bodyTip || bodyTip.signature !== signature) continue;
    if (!tipsAgree(meta.tip, bodyTip)) continue;
    const publisher = await threadPublisher(id.S);
    if (!publisher) {
      // No subject record: skipped. The search failed: it may be the
      // earliest claim.
      if (publisher === undefined) incomplete = true;
      continue;
    }
    claims.push({
      S: id.S,
      publisher,
      name: row.name,
      amount: bodyTip.amount,
      created: row.created || 0,
    });
  }
  return { claims, incomplete };
}

/**
 * The subject (thread key) one payment counts for: that of its earliest
 * claim anywhere, record or comment, whose payment checks out. Without this,
 * a reader could pay once and claim the same payment under each of the
 * author's articles. One search of each kind per signature per session.
 * An answer is kept only when every claim could be read: null (a search
 * failed or found nothing), or a winner found while an earlier claim
 * couldn't be checked, is asked again next time. With null each claim's own
 * check stands.
 */
function signatureSubject(
  signature: string,
  tx: PaymentTx,
  hash: HashFn | null
): Promise<string | null> {
  const hit = winners.get(signature);
  if (hit) return hit;
  const found = (async () => {
    const [records, comments] = await Promise.all([
      hash
        ? recordClaims(signature, hash)
        : // Without the hash the tip records can't be read.
          Promise.resolve({ claims: [], incomplete: true }),
      commentClaims(signature),
    ]);
    let complete = !records.incomplete && !comments.incomplete;
    const claims = [...records.claims, ...comments.claims].sort(
      (a, b) => a.created - b.created
    );
    for (const claim of claims) {
      const holds = await claimHolds(claim, tx);
      if (holds) return { S: claim.S, complete };
      if (holds === null) complete = false;
    }
    return { S: null, complete };
  })().catch(() => ({ S: null, complete: false }));
  const winner = found.then(({ S }) => S);
  winners.set(signature, winner);
  void found.then(({ S, complete }) => {
    if ((!S || !complete) && winners.get(signature) === winner) {
      winners.delete(signature);
    }
  });
  return winner;
}

/**
 * The records whose payments check out. A payment counts once, for its
 * earliest valid claim, so a record copying someone else's signature can
 * neither count twice nor push the real one out, and a payment can't be
 * shown as a tip on more than one article.
 */
export async function verifyTips(
  records: TipRecord[],
  hash: HashFn
): Promise<TipRecord[]> {
  const sorted = [...records].sort((a, b) => a.created - b.created);
  // Lookups are cached per signature and name, so copies cost nothing extra.
  const checks = await mapPool(sorted, 4, async (record) => {
    const [tx, sender, recipient] = await Promise.all([
      fetchPayment(record.signature),
      nameOwner(record.name),
      nameOwner(record.author),
    ]);
    return paymentMatches(tx, record, sender, recipient) && isConfirmed(tx!)
      ? tx
      : null;
  });
  const bySignature = new Map<string, { record: TipRecord; tx: PaymentTx }>();
  sorted.forEach((record, index) => {
    const tx = checks[index];
    if (tx && !bySignature.has(record.signature)) {
      bySignature.set(record.signature, { record, tx });
    }
  });
  const candidates = [...bySignature.values()];
  const counted = await mapPool(candidates, 4, async ({ record, tx }) => {
    const [S, own] = await Promise.all([
      signatureSubject(record.signature, tx, hash),
      articleThreadKey(record.article, record.author),
    ]);
    // Not found (not indexed yet, or the search failed): the record's own
    // check stands.
    return !S || S === own;
  });
  return candidates
    .filter((_, index) => counted[index])
    .map(({ record }) => record);
}

// --- Tips that come with a comment ------------------------------------------------

/** A comment's tip as a reader sees it. */
export interface CommentTip {
  name: string;
  identifier: string;
  C: string;
  signature: string;
  amount: number;
  created: number;
  /**
   * ok: the payment checks out and is in a block. checking: not known yet,
   * or not in a block yet (not counted).
   */
  state: 'ok' | 'checking';
}

/**
 * The tips a thread's comments carry, by comment identifier. Comments
 * missing from the answer carry none that counts (they show as plain ones).
 * bodyOf gives a comment's body: null when it was read and isn't a tqc1
 * body, undefined while it isn't here.
 */
export async function checkCommentTips({
  S,
  publisher,
  nodes,
  bodyOf,
  hash,
}: {
  S: string;
  publisher: string;
  nodes: Tqc1Node[];
  bodyOf: (node: Tqc1Node) => Tqc1Body | null | undefined;
  hash: HashFn | null;
}): Promise<Map<string, CommentTip>> {
  knowPublisher(S, publisher);
  const claimed = nodes
    .filter(
      (node) =>
        node.tip &&
        !node.deleted &&
        lowerName(node.name) !== lowerName(publisher)
    )
    .sort((a, b) => a.created - b.created);
  const now = Date.now();
  type Checked = { tip: CommentTip; tx: PaymentTx | null };
  const checked = await mapPool(
    claimed,
    4,
    async (node): Promise<Checked | null> => {
      const token = node.tip!;
      const body = bodyOf(node);
      const base = {
        name: node.name,
        identifier: node.identifier,
        C: node.C,
        created: node.created,
      };
      if (body === undefined) {
        // Not here yet. Like a missing payment, only for a while: a body
        // that never comes can't keep a badge up for good.
        return now - node.created < MISSING_PAYMENT_GIVE_UP_MS
          ? {
              tip: {
                ...base,
                signature: '',
                amount: Number(token.amountText),
                state: 'checking',
              },
              tx: null,
            }
          : null;
      }
      const bodyTip = readBodyTip(body);
      if (!bodyTip || !tipsAgree(token, bodyTip)) return null;
      const tip = { ...base, ...bodyTip };
      const [tx, sender, recipient] = await Promise.all([
        fetchPayment(bodyTip.signature),
        nameOwner(node.name),
        nameOwner(publisher),
      ]);
      if (!tx) {
        // Not in a block yet, or never made.
        return now - node.created < MISSING_PAYMENT_GIVE_UP_MS
          ? { tip: { ...tip, state: 'checking' }, tx: null }
          : null;
      }
      if (!paymentMatches(tx, tip, sender, recipient)) return null;
      // Sent but not in a block yet: it may still fail, so not counted.
      return isConfirmed(tx)
        ? { tip: { ...tip, state: 'ok' }, tx }
        : { tip: { ...tip, state: 'checking' }, tx: null };
    }
  );
  // Within the thread a payment counts once, for its earliest comment.
  const seen = new Set<string>();
  const kept: Checked[] = [];
  for (const item of checked) {
    if (!item) continue;
    const { signature } = item.tip;
    if (signature && seen.has(signature)) continue;
    if (signature) seen.add(signature);
    kept.push(item);
  }
  // Across threads and tip records, the earliest valid claim decides.
  const counted = await mapPool(kept, 4, async ({ tip, tx }) => {
    if (tip.state !== 'ok' || !tx) return true;
    const winner = await signatureSubject(tip.signature, tx, hash);
    return !winner || winner === S;
  });
  return new Map(
    kept
      .filter((_, index) => counted[index])
      .map(({ tip }) => [tip.identifier, tip])
  );
}

/**
 * The tips that came with comments on an article, for its supporters: one
 * thread search (shared with the comments) and the bodies of tipped ones.
 */
export async function loadCommentTips(
  article: string,
  author: string,
  hash: HashFn | null
): Promise<CommentTip[]> {
  const S = await articleThreadKey(article, author);
  // Your own comment counts here once Hub has published it: one still
  // sending, or brought back by a reload before Hub answered, may never be.
  const rows = sentRows(S, await fetchThreadRows(S));
  const tree = buildTree(rows, S, { owner: author });
  const nodes = flattenNodes(tree.comments).filter(
    (node) => node.tip && !node.deleted
  );
  if (!nodes.length) return [];
  const bodies = await fetchMissingBodies(nodes);
  const tips = await checkCommentTips({
    S,
    publisher: author,
    nodes,
    bodyOf: (node) => bodies.get(`${node.name}|${node.identifier}`),
    hash,
  });
  return [...tips.values()];
}

/**
 * An article's tips: its records and its tipped comments, one entry per
 * payment. A record and a comment with the same signature are one tip,
 * under the earlier one's name, with the comment's id.
 */
export function mergeCommentTips(
  records: TipRecord[],
  comments: CommentTip[],
  article: string,
  author: string
): TipRecord[] {
  const bySignature = new Map(
    records.map((record) => [record.signature, { ...record }])
  );
  for (const tip of comments) {
    if (tip.state !== 'ok') continue;
    const record = bySignature.get(tip.signature);
    if (record) {
      record.comment = tip.C;
      if (tip.created < record.created) record.name = tip.name;
      continue;
    }
    bySignature.set(tip.signature, {
      name: tip.name,
      identifier: tip.identifier,
      article,
      author,
      signature: tip.signature,
      amount: tip.amount,
      created: tip.created,
      comment: tip.C,
    });
  }
  return [...bySignature.values()];
}

/** How far a payment may seem to come before the send started. */
const CLOCK_ALLOWANCE_MS = 2 * 60 * 1000;

/**
 * The signature of a payment just sent, when Hub didn't hand it back: the
 * oldest PAYMENT from the sender to the recipient with this amount, made
 * since `since` and not already tied to another tip. Only when
 * `allowEarlier` is set, and nothing newer matches, one made up to two
 * minutes before (a clock running a little ahead of the node's).
 */
export async function findPaymentSignature(input: {
  sender: string;
  recipient: string;
  amount: number;
  since: number;
  exclude?: Set<string>;
  allowEarlier?: boolean;
}): Promise<string | null> {
  const query = new URLSearchParams({
    txType: 'PAYMENT',
    address: input.sender,
    confirmationStatus: 'BOTH',
    reverse: 'true',
    limit: '10',
  });
  try {
    const response = await fetch(`/transactions/search?${query}`);
    if (!response.ok) return null;
    const list = (await response.json()) as PaymentTx[];
    if (!Array.isArray(list)) return null;
    const matches = list
      .filter(
        (tx): tx is PaymentTx & { signature: string } =>
          tx.type === 'PAYMENT' &&
          tx.creatorAddress === input.sender &&
          tx.recipient === input.recipient &&
          tx.amount != null &&
          toUnits(tx.amount) === toUnits(input.amount) &&
          typeof tx.signature === 'string' &&
          SIGNATURE.test(tx.signature) &&
          !input.exclude?.has(tx.signature)
      )
      .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
    const sent = matches.find((tx) => (tx.timestamp ?? 0) >= input.since);
    if (sent) return sent.signature;
    if (!input.allowEarlier) return null;
    // The one closest before the send started.
    const earlier = [...matches]
      .reverse()
      .find((tx) => (tx.timestamp ?? 0) >= input.since - CLOCK_ALLOWANCE_MS);
    return earlier?.signature ?? null;
  } catch {
    return null;
  }
}

/** The signature in what SEND_COIN resolved with, if it has one. */
export function signatureFromSendResult(result: unknown): string | null {
  if (result && typeof result === 'object' && 'signature' in result) {
    const { signature } = result as { signature?: unknown };
    if (typeof signature === 'string' && SIGNATURE.test(signature)) {
      return signature;
    }
  }
  return null;
}

/**
 * Hub hands Core's answer back as it is, so a payment Core refused can
 * resolve with {error, message} rather than reject.
 */
export function sendResultError(result: unknown): unknown {
  if (
    result &&
    typeof result === 'object' &&
    'error' in result &&
    (result as { error?: unknown }).error != null &&
    !signatureFromSendResult(result)
  ) {
    return result;
  }
  return null;
}

// --- Loading an article's tips ------------------------------------------------

const articleLoads = new Map<
  string,
  { at: number; records: Promise<TipRecord[]> }
>();
const settled = new Map<string, TipRecord[]>();

const articleKey = (article: string, author: string) =>
  `${author.toLowerCase()}\n${article}`;

/** What was last found for an article, to show at once while it loads again. */
export function peekArticleTips(
  article: string,
  author: string
): TipRecord[] | undefined {
  return settled.get(articleKey(article, author));
}

/** The tips on one article whose payments check out. Cached for a while. */
export function loadArticleTips(
  article: string,
  author: string,
  hash: HashFn
): Promise<TipRecord[]> {
  const key = articleKey(article, author);
  const hit = articleLoads.get(key);
  if (hit && Date.now() - hit.at < ARTICLE_TTL_MS) return hit.records;
  const records = (async () => {
    const prefix = await articleTipPrefix(hash, article);
    if (!prefix) return [];
    const authorKey = author.toLowerCase();
    const perTipper = new Map<string, number>();
    const parsed: TipRecord[] = [];
    // Newest first, a few per tipper, so one name publishing many records
    // can't push everyone else out of view. Further pages only while a full
    // page leaves room.
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const rows = (await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'DOCUMENT',
        identifier: prefix,
        prefix: true,
        includeMetadata: true,
        mode: 'ALL',
        reverse: true,
        excludeBlocked: true,
        limit: MAX_ROWS,
        offset: page * MAX_ROWS,
      })) as TipRow[] | null;
      const list = Array.isArray(rows) ? rows : [];
      for (const row of list) {
        const record = parseTipRow(row, prefix);
        if (
          !record ||
          record.article !== article ||
          record.author.toLowerCase() !== authorKey
        ) {
          continue;
        }
        const tipperKey = record.name.toLowerCase();
        const count = perTipper.get(tipperKey) ?? 0;
        if (count >= MAX_PER_TIPPER) continue;
        perTipper.set(tipperKey, count + 1);
        parsed.push(record);
        if (parsed.length >= MAX_ROWS) break;
      }
      if (list.length < MAX_ROWS || parsed.length >= MAX_ROWS) break;
    }
    const verified = await verifyTips(parsed, hash);
    settled.set(key, verified);
    return verified;
  })();
  articleLoads.set(key, { at: Date.now(), records });
  records.catch(() => {
    if (articleLoads.get(key)?.records === records) articleLoads.delete(key);
  });
  return records;
}

/** Search again next time, e.g. after publishing a record. */
export function forgetArticleTips(article: string, author: string) {
  articleLoads.delete(articleKey(article, author));
}

// --- Grouping -----------------------------------------------------------------

/** Checked tips plus your own, without counting one payment twice. */
export function mergeTips(
  remote: TipRecord[],
  own: OwnTip[] | undefined
): { records: TipRecord[]; pending: Set<TipRecord> } {
  const pending = new Set<TipRecord>();
  if (!own?.length) return { records: remote, pending };
  const seen = new Set(remote.map((record) => record.signature));
  const extra = own.filter((tip) => !tip.signature || !seen.has(tip.signature));
  extra.forEach((tip) => pending.add(tip));
  return { records: [...remote, ...extra], pending };
}

/** One entry per person, the most recent tipper first. */
export function groupTippers(
  records: TipRecord[],
  pending: Set<TipRecord>
): Tipper[] {
  const byName = new Map<string, Tipper>();
  // Oldest first, so a tipper's comment ends up that of their newest tip.
  const ordered = [...records].sort((a, b) => a.created - b.created);
  for (const record of ordered) {
    const key = record.name.toLowerCase();
    const tipper = byName.get(key);
    if (tipper) {
      tipper.total += record.amount;
      tipper.count += 1;
      tipper.pending ||= pending.has(record);
      if (record.created > tipper.latest) tipper.latest = record.created;
      if (record.comment) tipper.comment = record.comment;
    } else {
      byName.set(key, {
        name: record.name,
        total: record.amount,
        count: 1,
        latest: record.created,
        pending: pending.has(record),
        ...(record.comment ? { comment: record.comment } : {}),
      });
    }
  }
  for (const tipper of byName.values()) {
    // Add in whole units so 0.1 + 0.2 shows as 0.3.
    tipper.total = toUnits(tipper.total) / 10 ** MAX_DECIMALS;
  }
  return [...byName.values()].sort((a, b) => b.latest - a.latest);
}

// --- Your own tips ------------------------------------------------------------

const ownTips = new Map<string, OwnTip[]>();
const listeners = new Set<() => void>();
const EMPTY: OwnTip[] = [];

/**
 * Tips paid for whose record isn't out yet, kept across reloads so the
 * reader can still tie the payment to the article: {address: StoredTip[]}.
 */
const STORAGE_KEY = 'subwire_unrecorded_tips_by_address';

type StoredTip = Omit<OwnTip, 'identifier' | 'status'> & {
  identifier?: string;
};

const COMMENT_ID = /^[a-z0-9]{12}$/;

const isTipComment = (value: unknown): value is TipComment => {
  if (!value || typeof value !== 'object') return false;
  const comment = value as Record<string, unknown>;
  return (
    typeof comment.C === 'string' &&
    COMMENT_ID.test(comment.C) &&
    typeof comment.text === 'string' &&
    comment.text.trim() !== '' &&
    typeof comment.published === 'boolean' &&
    (comment.subjectSent === undefined ||
      typeof comment.subjectSent === 'boolean') &&
    (comment.subjectPending === undefined ||
      typeof comment.subjectPending === 'boolean')
  );
};

const isStoredTip = (value: unknown): value is StoredTip => {
  if (!value || typeof value !== 'object') return false;
  const tip = value as Record<string, unknown>;
  // Fields added with tip comments: optional, but whole when present.
  if (tip.tipComment !== undefined && !isTipComment(tip.tipComment)) {
    return false;
  }
  if (
    tip.recordPublished !== undefined &&
    typeof tip.recordPublished !== 'boolean'
  ) {
    return false;
  }
  if (tip.identifier !== undefined && typeof tip.identifier !== 'string') {
    return false;
  }
  return (
    ['key', 'name', 'article', 'author', 'sender', 'recipient'].every(
      (field) => typeof tip[field] === 'string' && tip[field] !== ''
    ) &&
    typeof tip.signature === 'string' &&
    (tip.signature === '' || SIGNATURE.test(tip.signature)) &&
    typeof tip.amount === 'number' &&
    tip.amount > 0 &&
    typeof tip.since === 'number' &&
    typeof tip.created === 'number'
  );
};

/**
 * Core's `created` for a publish comes after the request (proof of work,
 * Hub's pause between resources): stop retrying this long before the end.
 */
const RETRY_MARGIN_MS = 30 * 60 * 1000;

/** Too old for a record or comment sent now to count (see paymentMatches). */
const isExpired = (tip: StoredTip, now: number) =>
  now - tip.since > PAYMENT_BEFORE_RECORD_MS - RETRY_MARGIN_MS;

let restored = false;

/** Bring back the tips a reload left without a record, once. */
function restoreOwnTips() {
  if (restored) return;
  restored = true;
  const now = Date.now();
  for (const list of Object.values(readStoredTips())) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (!isStoredTip(tip) || isExpired(tip, now)) continue;
      const own: OwnTip = {
        ...tip,
        identifier: tip.identifier ?? '',
        status: 'unrecorded',
        ...(tip.tipComment ? { comment: tip.tipComment.C } : {}),
      };
      ownTips.set(tip.article, [...(ownTips.get(tip.article) ?? []), own]);
    }
  }
}

/** The stored tips, as they are now (another tab may have changed them). */
function readStoredTips(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || '{}'
    );
    return stored && typeof stored === 'object'
      ? (stored as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function saveOwnTips() {
  const now = Date.now();
  const byAddress: Record<string, StoredTip[]> = {};
  const known = new Set<string>();
  for (const list of ownTips.values()) {
    for (const tip of list) known.add(tip.key);
  }
  // Another tab or window keeps its tips here too: keep the ones this tab
  // doesn't know, and write over only its own.
  for (const [address, list] of Object.entries(readStoredTips())) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (!isStoredTip(tip) || known.has(tip.key) || isExpired(tip, now)) {
        continue;
      }
      (byAddress[address] ??= []).push(tip);
    }
  }
  for (const list of ownTips.values()) {
    for (const tip of list) {
      if (tip.status === 'recorded' || isExpired(tip, now)) continue;
      (byAddress[tip.sender] ??= []).push({
        key: tip.key,
        name: tip.name,
        article: tip.article,
        author: tip.author,
        signature: tip.signature,
        amount: tip.amount,
        created: tip.created,
        sender: tip.sender,
        recipient: tip.recipient,
        since: tip.since,
        ...(tip.identifier ? { identifier: tip.identifier } : {}),
        ...(tip.recordPublished ? { recordPublished: true } : {}),
        ...(tip.tipComment ? { tipComment: tip.tipComment } : {}),
      });
    }
  }
  try {
    if (Object.keys(byAddress).length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(byAddress));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage full or blocked: the tip still shows for this session.
  }
}

/** All that a paid tip still lacks is its thread's subject record. */
export const onlySubjectWaits = (
  tip: Pick<OwnTip, 'recordPublished' | 'tipComment'>
) =>
  !!tip.recordPublished &&
  !!tip.tipComment?.published &&
  !!tip.tipComment.subjectPending;

/** Record, comment and the thread's subject record are all out. */
const allOut = (tip: Pick<OwnTip, 'recordPublished' | 'tipComment'>) =>
  !!tip.recordPublished &&
  (!tip.tipComment ||
    (tip.tipComment.published && !tip.tipComment.subjectPending));

export function subscribeOwnTips(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOwnTips(article: string): OwnTip[] {
  restoreOwnTips();
  return ownTips.get(article) ?? EMPTY;
}

function setOwnTips(article: string, next: OwnTip[]) {
  ownTips.set(article, next);
  saveOwnTips();
  listeners.forEach((listener) => listener());
}

function setOwnTip(tip: OwnTip) {
  restoreOwnTips();
  const list = ownTips.get(tip.article) ?? [];
  const index = list.findIndex((item) => item.key === tip.key);
  setOwnTips(
    tip.article,
    index === -1
      ? [...list, tip]
      : list.map((item, i) => (i === index ? tip : item))
  );
}

/**
 * Own tips whose record or comment turns out to be out after all (published
 * just before a reload, or though Hub answered with an error) no longer
 * offer a retry for it. A comment found out this way may have gone without
 * its thread's subject record: unless the thread's last search lists one,
 * that is still to send.
 */
export async function settleOwnTips(
  article: string,
  remote: TipRecord[],
  comments: CommentTip[] = []
): Promise<void> {
  const unsettled = (list: OwnTip[] | undefined) =>
    !!list?.some((tip) => tip.status === 'unrecorded' && tip.signature);
  if (!unsettled(ownTips.get(article))) return;
  const recorded = new Set(remote.map((record) => record.signature));
  const commented = new Set(
    comments.filter((tip) => tip.state === 'ok').map((tip) => tip.signature)
  );
  const foundOut = (tip: OwnTip) =>
    tip.status === 'unrecorded' &&
    !!tip.signature &&
    !!tip.tipComment &&
    !tip.tipComment.published &&
    commented.has(tip.signature);
  // Read from the thread's last search: no request of its own.
  const lacking = new Set<string>();
  for (const tip of ownTips.get(article) ?? []) {
    if (!foundOut(tip) || tip.tipComment?.subjectSent) continue;
    const S = await articleThreadKey(tip.article, tip.author);
    const rows = peekThreadRows(S);
    if (rows && !(await listsSubjectRecord(S, rows))) lacking.add(tip.key);
  }
  const list = ownTips.get(article);
  if (!list || !unsettled(list)) return;
  let changed = false;
  const next = list.map((tip) => {
    if (tip.status !== 'unrecorded' || !tip.signature) return tip;
    const recordPublished =
      !!tip.recordPublished || recorded.has(tip.signature);
    const tipComment =
      tip.tipComment && foundOut(tip)
        ? {
            ...tip.tipComment,
            published: true,
            ...(lacking.has(tip.key) ? { subjectPending: true } : {}),
          }
        : tip.tipComment;
    if (
      recordPublished === !!tip.recordPublished &&
      tipComment === tip.tipComment
    ) {
      return tip;
    }
    changed = true;
    return {
      ...tip,
      recordPublished,
      tipComment,
      status: allOut({ recordPublished, tipComment })
        ? ('recorded' as const)
        : tip.status,
    };
  });
  if (changed) setOwnTips(article, next);
}

/**
 * Own tips waiting only to send their thread's subject record no longer
 * offer it once the thread's last search lists one, whoever published it.
 */
export async function settleTipSubjects(article: string, author: string) {
  const waiting = (list: OwnTip[] | undefined) =>
    list?.some(
      (tip) => tip.status === 'unrecorded' && tip.tipComment?.subjectPending
    );
  if (!waiting(ownTips.get(article))) return;
  const S = await articleThreadKey(article, author);
  const rows = peekThreadRows(S);
  if (!rows || !(await listsSubjectRecord(S, rows))) return;
  const list = ownTips.get(article);
  if (!list || !waiting(list)) return;
  setOwnTips(
    article,
    list.map((tip) => {
      if (
        tip.status !== 'unrecorded' ||
        !tip.tipComment?.subjectPending ||
        tip.author.toLowerCase() !== author.toLowerCase()
      ) {
        return tip;
      }
      const tipComment = { ...tip.tipComment };
      delete tipComment.subjectPending;
      const next = { ...tip, tipComment };
      return allOut(next) ? { ...next, status: 'recorded' as const } : next;
    })
  );
}

/** Signatures your other tips already stand for, so none is used twice. */
function usedSignatures(exceptKey: string): Set<string> {
  const used = new Set<string>();
  for (const list of ownTips.values()) {
    for (const tip of list) {
      if (tip.key !== exceptKey && tip.signature) used.add(tip.signature);
    }
  }
  return used;
}

/** The record's resource: the identifier stays the same on every retry. */
function tipRecordResource(tip: OwnTip, timestamp: number): Resource {
  return {
    service: 'DOCUMENT',
    name: tip.name,
    identifier: tip.identifier,
    title: 'tip',
    description: tipDescription(tip),
    data64: jsonToBase64({
      signature: tip.signature,
      article: tip.article,
      author: tip.author,
      amount: tip.amount,
      timestamp,
    }),
  };
}

/** The comment a tip comes with, ready to send: the same every time. */
async function tipCommentPublish(
  tip: OwnTip,
  comment: TipComment,
  hasSubjectRecord: boolean
): Promise<PreparedComment> {
  return prepareComment({
    subject: articleSubject(tip.author, tip.article),
    myName: tip.name,
    text: comment.text,
    parent: null,
    publisher: tip.author,
    mentions: mentionsOf(comment.text),
    tags: hashtagsOf(comment.text),
    hasSubjectRecord,
    C: comment.C,
    tip: { signature: tip.signature, amount: tip.amount },
  });
}

/** Whether the article's thread has its subject record yet. */
async function threadHasSubjectRecord(tip: OwnTip): Promise<boolean> {
  try {
    const S = await articleThreadKey(tip.article, tip.author);
    return await listsSubjectRecord(
      S,
      await fetchThreadRows(S, { fresh: true })
    );
  } catch {
    // Unknown: send it. A second copy under one's own name does no harm.
    return false;
  }
}

/** The comment's identifier in the article's thread. */
export async function tipCommentIdentifier(
  tip: Pick<OwnTip, 'article' | 'author'>,
  C: string
): Promise<string> {
  return commentIdentifier(
    await articleThreadKey(tip.article, tip.author),
    '0',
    C
  );
}

/**
 * On a retry: what Hub published after all, though it answered with an error
 * or not at all. Sending it again would show the comment as edited.
 */
async function markWhatIsOut(tip: OwnTip): Promise<OwnTip> {
  let next = tip;
  const sigStart = tip.signature.slice(0, 16);
  if (!tip.recordPublished && tip.identifier) {
    try {
      const rows = (await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'DOCUMENT',
        identifier: tip.identifier,
        name: tip.name,
        exactMatchNames: true,
        includeMetadata: true,
        mode: 'ALL',
        limit: 5,
      })) as TipRow[] | null;
      const out = (Array.isArray(rows) ? rows : []).some(
        (row) =>
          row?.identifier === tip.identifier &&
          lowerName(row.name || '') === lowerName(tip.name) &&
          parseTipDescription(row.metadata?.description || '')?.signature ===
            tip.signature
      );
      if (out) next = { ...next, recordPublished: true };
    } catch {
      // Unknown: send it.
    }
  }
  const pending = tip.tipComment?.published ? null : tip.tipComment;
  if (pending) {
    try {
      const S = await articleThreadKey(tip.article, tip.author);
      const identifier = commentIdentifier(S, '0', pending.C);
      const rows = await fetchThreadRows(S, { fresh: true });
      // Its own pending copy proves nothing: a reload may have left it there
      // before Hub answered.
      const out = sentRows(S, rows).some((row) => {
        if (row.identifier !== identifier) return false;
        if (lowerName(row.name) !== lowerName(tip.name)) return false;
        const meta = parseDescription(row.metadata?.description);
        return !!meta && !meta.deleted && meta.tip?.sigStart === sigStart;
      });
      if (out) {
        const tipComment: TipComment = { ...pending, published: true };
        // Out though Hub didn't say so: the thread's subject record may not
        // have gone with it. Unless the thread lists one, it is sent now.
        if (!pending.subjectSent && !(await listsSubjectRecord(S, rows))) {
          tipComment.subjectPending = true;
        }
        next = { ...next, tipComment };
      }
    } catch {
      // Unknown: send it.
    }
  } else if (tip.tipComment?.subjectPending) {
    // Anyone's subject record will do: someone may have published it since.
    try {
      const S = await articleThreadKey(tip.article, tip.author);
      const rows = await fetchThreadRows(S, { fresh: true });
      if (await listsSubjectRecord(S, rows)) {
        const tipComment = { ...tip.tipComment };
        delete tipComment.subjectPending;
        next = { ...next, tipComment };
      }
    } catch {
      // Unknown: send it.
    }
  }
  return next;
}

/**
 * Publish what a paid tip still lacks: its record, and the comment that came
 * with it (with the thread's subject record when the thread has none), in
 * one request. Never pays: on a retry it only looks the payment up again and
 * sends what failed, with the same identifiers and the same words. A subject
 * record that failed while its comment went out is sent on its own on the
 * next retry, unless the thread has one by then.
 * Resolves with the tip's new state; the store is updated as it goes.
 */
async function recordTip(
  tip: OwnTip,
  hash: HashFn,
  known: { hasSubjectRecord?: boolean; retry?: boolean } = {}
): Promise<OwnTip> {
  let current: OwnTip = { ...tip, status: 'recording' };
  setOwnTip(current);
  let comment: PreparedComment | null = null;
  let subjectOnly: PreparedPublish | null = null;
  try {
    if (!current.signature) {
      // Core may need a moment before a new payment shows in a search.
      const attempts = 3;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
        const signature = await findPaymentSignature({
          sender: current.sender,
          recipient: current.recipient,
          amount: current.amount,
          since: current.since,
          exclude: usedSignatures(current.key),
          allowEarlier: attempt === attempts - 1,
        });
        if (signature) {
          current = { ...current, signature };
          break;
        }
      }
      if (!current.signature) throw new Error('payment-not-found');
      setOwnTip(current);
    }
    if (!current.identifier) {
      const prefix = await articleTipPrefix(hash, current.article);
      if (!prefix) throw new Error('Could not name the tip record.');
      current = { ...current, identifier: prefix + randomId(RANDOM_CHARS) };
      setOwnTip(current);
    } else if (known.retry) {
      current = await markWhatIsOut(current);
    }
    const timestamp = Date.now();
    const resources: Resource[] = [];
    if (!current.recordPublished) {
      resources.push(tipRecordResource(current, timestamp));
    }
    const pendingComment = current.tipComment?.published
      ? null
      : current.tipComment;
    if (pendingComment) {
      const hasSubjectRecord =
        !!pendingComment.subjectSent ||
        (known.hasSubjectRecord ?? (await threadHasSubjectRecord(current)));
      comment = await tipCommentPublish(
        current,
        pendingComment,
        hasSubjectRecord
      );
      resources.push(...comment.resources);
      for (const row of comment.rows) addPending(comment.S, row, 'sending');
    } else if (current.tipComment?.subjectPending) {
      // The comment is out; only the thread's subject record is left.
      subjectOnly = await prepareSubjectRecord({
        subject: articleSubject(current.author, current.article),
        myName: current.name,
      });
      resources.push(...subjectOnly.resources);
      for (const row of subjectOnly.rows) {
        addPending(subjectOnly.S, row, 'sending');
      }
    }
    const { failed } = resources.length
      ? await sendResourcesReportingFailures(resources)
      : { failed: [] };
    const failedIds = new Set(failed.map((resource) => resource.identifier));
    const recordOut =
      !!current.recordPublished || !failedIds.has(current.identifier);
    const commentOut = !comment || !failedIds.has(comment.identifier);
    const sent = comment ?? subjectOnly;
    if (sent) {
      for (const row of sent.rows) {
        if (!commentOut || failedIds.has(row.identifier)) {
          dropPending(sent.S, row.identifier);
        } else {
          markPending(sent.S, row.identifier, 'syncing');
        }
      }
    }
    const subjectRecord = (comment ?? subjectOnly)?.rows.find(
      (row) => row.identifier !== comment?.identifier
    );
    const subjectOut =
      !!subjectRecord && !failedIds.has(subjectRecord.identifier);
    let tipComment = current.tipComment;
    if (tipComment && pendingComment) {
      tipComment = { ...tipComment, published: commentOut };
      if (subjectRecord && subjectOut) tipComment.subjectSent = true;
      // Failed while the comment went out: kept for the next retry. Failed
      // with the comment: the retry checks the thread again anyway.
      if (subjectRecord && !subjectOut && commentOut) {
        tipComment.subjectPending = true;
      }
    } else if (tipComment && subjectOnly && subjectOut) {
      tipComment = { ...tipComment, subjectSent: true };
      delete tipComment.subjectPending;
    }
    current = {
      ...current,
      recordPublished: recordOut,
      tipComment,
      created: recordOut && !tip.recordPublished ? timestamp : current.created,
      status: allOut({ recordPublished: recordOut, tipComment })
        ? 'recorded'
        : 'unrecorded',
    };
    setOwnTip(current);
    forgetArticleTips(current.article, current.author);
    if (!commentOut) throw new Error('comment-unpublished');
    if (!recordOut) throw new Error('record-unpublished');
    // The tip and its words are out: only a retry asked for says so.
    if (known.retry && tipComment?.subjectPending) {
      throw new Error('subject-unpublished');
    }
  } catch (error) {
    const sent = comment ?? subjectOnly;
    if (sent && current.status === 'recording') {
      // Nothing went out: the comment waits for a retry, not in the thread.
      for (const row of sent.rows) dropPending(sent.S, row.identifier);
    }
    if (current.status === 'recording') {
      current = { ...current, status: 'unrecorded' };
      setOwnTip(current);
      if (
        current.tipComment &&
        !current.tipComment.published &&
        current.signature
      ) {
        console.error('Tip comment not published:', error);
        throw new Error('comment-unpublished');
      }
      if (onlySubjectWaits(current)) {
        console.error('Subject record not published:', error);
        throw new Error('subject-unpublished');
      }
    }
    throw error;
  }
  return current;
}

/**
 * After a successful payment: show it at once, then publish its record and
 * the comment that came with it. hasSubjectRecord: what the thread looked
 * like just before paying.
 */
export function startTipRecord(
  input: {
    name: string;
    article: string;
    author: string;
    amount: number;
    signature: string | null;
    sender: string;
    recipient: string;
    since: number;
    /** Words to publish with the tip, and their comment id (chosen before paying). */
    comment?: { C: string; text: string } | null;
    hasSubjectRecord?: boolean;
  },
  hash: HashFn
): Promise<OwnTip> {
  const text = input.comment?.text.trim();
  const tip: OwnTip = {
    key: `${input.since}-${randomId(6)}`,
    name: input.name,
    identifier: '',
    article: input.article,
    author: input.author,
    signature: input.signature ?? '',
    amount: input.amount,
    created: Date.now(),
    status: 'recording',
    sender: input.sender,
    recipient: input.recipient,
    since: input.since,
    ...(input.comment && text
      ? {
          comment: input.comment.C,
          tipComment: { C: input.comment.C, text, published: false },
        }
      : {}),
  };
  return recordTip(tip, hash, { hasSubjectRecord: input.hasSubjectRecord });
}

/** Try again what a paid tip still lacks (record, comment). No second payment. */
export function retryTipRecord(tip: OwnTip, hash: HashFn): Promise<OwnTip> {
  const latest = getOwnTips(tip.article).find((item) => item.key === tip.key);
  if (!latest) return Promise.reject(new Error('Unknown tip'));
  // Already on its way or out: don't publish it twice.
  if (latest.status !== 'unrecorded') return Promise.resolve(latest);
  // A subject record isn't tied to the payment's window.
  if (!onlySubjectWaits(latest) && isExpired(latest, Date.now())) {
    setOwnTips(
      latest.article,
      getOwnTips(latest.article).filter((item) => item.key !== latest.key)
    );
    return Promise.reject(new Error('tip-expired'));
  }
  return recordTip(latest, hash, { retry: true });
}

/**
 * Why a record or comment failed, in words for the reader. from: where the
 * tip was sent, an article or the writer's page.
 */
export function tipRecordErrorMessage(
  error: unknown,
  from: 'article' | 'writer' = 'article'
): string {
  const code = error instanceof Error ? error.message : '';
  const onWriter = from === 'writer';
  if (code === 'payment-not-found') {
    return onWriter
      ? "Your payment isn't on the network yet. Try again in a minute on their page."
      : "Your payment isn't on the network yet. Try again in a minute at the end of the article.";
  }
  if (code === 'tip-expired') {
    return onWriter
      ? 'Your tip was paid but can no longer be counted on their page.'
      : 'Your tip was paid but can no longer be shown on the article.';
  }
  if (code === 'comment-unpublished') {
    return "Your tip was sent. Your comment isn't published yet.";
  }
  if (code === 'subject-unpublished') {
    return "Your tip and comment are published, but other apps can't tell yet which article your comment is on. Try again later.";
  }
  return onWriter
    ? "Your tip was sent, but it isn't counted on their page yet. You can try again there within a day."
    : "Your tip was sent, but it isn't shown on the article yet. You can try again at the end of the article within a day.";
}
