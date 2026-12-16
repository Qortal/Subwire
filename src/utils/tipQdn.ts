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
 * address that owns the author's name. A payment counts once, for its
 * earliest record that checks out.
 */
import { EnumCollisionStrength } from 'qapp-core';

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

/** Plain decimal text with up to 8 decimals, never exponent notation. */
export const tipAmountText = (amount: number): string =>
  amount.toFixed(MAX_DECIMALS).replace(/\.?0+$/, '');

const toUnits = (amount: number | string): number =>
  Math.round(Number(amount) * 10 ** MAX_DECIMALS);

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
};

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
  // A transaction is final once found. One not found yet is asked again later.
  void payment.then((tx) => {
    if (tx) return;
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

/** Records that may share one payment, read back to find the one it counts for. */
const MAX_SIGNATURE_ROWS = 20;
const winners = new Map<string, Promise<string | null>>();

/**
 * The article one payment counts for: that of its earliest record anywhere
 * whose payment checks out. Without this, a reader could pay once and put
 * the same signature under each of the author's articles. One search per
 * signature per session; null (search failed or found nothing) isn't kept.
 */
function signatureArticle(
  signature: string,
  tx: PaymentTx,
  hash: HashFn
): Promise<string | null> {
  const hit = winners.get(signature);
  if (hit) return hit;
  const winner = (async () => {
    const tipHash = await hash('tip');
    if (!tipHash) return null;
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
    const records: TipRecord[] = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const fields = parseTipDescription(row?.metadata?.description || '');
      if (!fields || fields.signature !== signature) continue;
      const articleHash = await hash(fields.article);
      if (!articleHash) continue;
      const record = parseTipRow(row, tipHash + articleHash);
      if (record) records.push(record);
    }
    records.sort((a, b) => a.created - b.created);
    for (const record of records) {
      const [sender, recipient] = await Promise.all([
        nameOwner(record.name),
        nameOwner(record.author),
      ]);
      if (paymentMatches(tx, record, sender, recipient)) return record.article;
    }
    return null;
  })().catch(() => null);
  winners.set(signature, winner);
  void winner.then((article) => {
    if (!article && winners.get(signature) === winner) {
      winners.delete(signature);
    }
  });
  return winner;
}

/**
 * The records whose payments check out. A payment counts once, for its
 * earliest valid record, so a record copying someone else's signature can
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
    return paymentMatches(tx, record, sender, recipient) ? tx : null;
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
    const article = await signatureArticle(record.signature, tx, hash);
    // Not found (not indexed yet, or the search failed): the record's own
    // check stands.
    return !article || article === record.article;
  });
  return candidates
    .filter((_, index) => counted[index])
    .map(({ record }) => record);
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
  for (const record of records) {
    const key = record.name.toLowerCase();
    const tipper = byName.get(key);
    if (tipper) {
      tipper.total += record.amount;
      tipper.count += 1;
      tipper.pending ||= pending.has(record);
      if (record.created > tipper.latest) tipper.latest = record.created;
    } else {
      byName.set(key, {
        name: record.name,
        total: record.amount,
        count: 1,
        latest: record.created,
        pending: pending.has(record),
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

type StoredTip = Omit<OwnTip, 'identifier' | 'status'>;

const isStoredTip = (value: unknown): value is StoredTip => {
  if (!value || typeof value !== 'object') return false;
  const tip = value as Record<string, unknown>;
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

/** Too old for a record to still count (see paymentMatches). */
const isExpired = (tip: StoredTip, now: number) =>
  now - tip.since > PAYMENT_BEFORE_RECORD_MS;

let restored = false;

/** Bring back the tips a reload left without a record, once. */
function restoreOwnTips() {
  if (restored) return;
  restored = true;
  let stored: unknown;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return;
  }
  if (!stored || typeof stored !== 'object') return;
  const now = Date.now();
  for (const list of Object.values(stored as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (!isStoredTip(tip) || isExpired(tip, now)) continue;
      const own: OwnTip = { ...tip, identifier: '', status: 'unrecorded' };
      ownTips.set(tip.article, [...(ownTips.get(tip.article) ?? []), own]);
    }
  }
}

function saveOwnTips() {
  const now = Date.now();
  const byAddress: Record<string, StoredTip[]> = {};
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
 * Own tips whose record turns out to be out after all (published just
 * before a reload) no longer offer a retry.
 */
export function settleOwnTips(article: string, remote: TipRecord[]) {
  const list = ownTips.get(article);
  if (!list?.some((tip) => tip.status === 'unrecorded' && tip.signature)) {
    return;
  }
  const seen = new Set(remote.map((record) => record.signature));
  if (
    !list.some((tip) => tip.status === 'unrecorded' && seen.has(tip.signature))
  ) {
    return;
  }
  setOwnTips(
    article,
    list.map((tip) =>
      tip.status === 'unrecorded' && seen.has(tip.signature)
        ? { ...tip, status: 'recorded' }
        : tip
    )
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

async function publishTipRecord(tip: OwnTip, hash: HashFn): Promise<OwnTip> {
  const prefix = await articleTipPrefix(hash, tip.article);
  if (!prefix) throw new Error('Could not name the tip record.');
  const identifier = prefix + randomId(RANDOM_CHARS);
  const timestamp = Date.now();
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name: tip.name,
    identifier,
    title: 'tip',
    description: tipDescription(tip),
    data64: jsonToBase64({
      signature: tip.signature,
      article: tip.article,
      author: tip.author,
      amount: tip.amount,
      timestamp,
    }),
  });
  return { ...tip, identifier, created: timestamp, status: 'recorded' };
}

/**
 * Publish the record for a tip whose payment went through. Never pays: on
 * a retry it only looks the payment up again and publishes the record.
 * Resolves with the tip's new state; the store is updated as it goes.
 */
async function recordTip(tip: OwnTip, hash: HashFn): Promise<OwnTip> {
  let current: OwnTip = { ...tip, status: 'recording' };
  setOwnTip(current);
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
    current = await publishTipRecord(current, hash);
    setOwnTip(current);
    forgetArticleTips(current.article, current.author);
  } catch (error) {
    current = { ...current, status: 'unrecorded' };
    setOwnTip(current);
    throw error;
  }
  return current;
}

/** After a successful payment: show it at once, then publish its record. */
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
  },
  hash: HashFn
): Promise<OwnTip> {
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
  };
  return recordTip(tip, hash);
}

/** Try the record again for a tip already paid. No second payment. */
export function retryTipRecord(tip: OwnTip, hash: HashFn): Promise<OwnTip> {
  const latest = getOwnTips(tip.article).find((item) => item.key === tip.key);
  if (!latest) return Promise.reject(new Error('Unknown tip'));
  // Already on its way or out: don't publish a second record.
  if (latest.status !== 'unrecorded') return Promise.resolve(latest);
  return recordTip(latest, hash);
}

/** Why a record failed, in words for the reader. */
export function tipRecordErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message === 'payment-not-found') {
    return "Your payment isn't on the network yet. Try again in a minute at the end of the article.";
  }
  return "Your tip was sent, but it isn't shown on the article yet. You can try again at the end of the article within a day.";
}
