/**
 * Shared comment threads (Torq Standard Comments v1, "tqc1"). One thread per
 * thing, read and written the same way by every Q-App: COMMENT resources
 * `tqc1-{S}-{P}-{C}`, where S is the first 16 hex characters of
 * SHA-256(subject). An article's subject is `DOCUMENT:{author}\n{identifier}`.
 *
 * Pure helpers only: no React and no qortalRequest.
 */

const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).length;

export const TQC1_PREFIX = 'tqc1-';
export const TQC1_SERVICE = 'COMMENT';
export const DESCRIPTION_MAX_BYTES = 240;
/** Core keeps a single file of up to 239 bytes inside the transaction. */
export const ON_CHAIN_MAX_BYTES = 239;
/** A resource listed at this size or less is stored on the chain. */
export const ON_CHAIN_MAX_LISTED_SIZE = 256;
/** How much of a long text the description keeps before its keywords. */
export const START_BYTES = 160;
export const SUBJECT_MAX_BYTES = 200;
/** One byte ("D"): Core lists it as size 32. How Qortal apps delete. */
export const DELETED_DATA64 = 'RA==';
export const DELETED_MAX_SIZE = 32;
/** The app's registered name, written as `~a:SubWire~` in every description. */
export const COMMENTS_APP = 'SubWire';
const MAX_MENTIONS = 3;
const MAX_TAGS = 3;
const MAX_TAG_BYTES = 24;
const MAX_APP_BYTES = 24;
const TIP_DECIMALS = 8;
/** How many characters of the payment's signature a tip token carries. */
export const TIP_SIG_START = 16;
const TIP_TOKEN = /^~tip:(\d+(?:\.\d{1,8})?):([1-9A-HJ-NP-Za-km-z]{16})~$/;
const TIP_SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{40,100}$/;

async function sha256hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Names compared and hashed: trimmed and in lower case. */
export const lowerName = (name: unknown) =>
  String(name ?? '')
    .trim()
    .toLowerCase();

const ownIdentifier = (identifier: unknown) =>
  typeof identifier === 'string' &&
  identifier.trim() !== '' &&
  identifier !== 'default'
    ? identifier
    : null;

/** The thing a thread is about. */
export const tqc1Subjects = {
  qdn: (service: string, name: string, identifier?: string | null) => {
    const id = ownIdentifier(identifier);
    return `${String(service).toUpperCase()}:${lowerName(name)}${id ? `\n${id}` : ''}`;
  },
  name: (name: string) => `name:${lowerName(name)}`,
};

/** An article's subject: the DOCUMENT that holds it. */
export const articleSubject = (name: string, identifier: string) =>
  tqc1Subjects.qdn('DOCUMENT', name, identifier);

export const threadKey = async (subject: string) =>
  (await sha256hex(subject)).slice(0, 16);

export const nameKey = async (name: string) =>
  (await sha256hex(lowerName(name))).slice(0, 16);

/** 12 random characters from a-z0-9, without modulo bias. */
export function newCommentId(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const out: string[] = [];
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 252 && out.length < 12) out.push(abc[b % 36]);
    }
  }
  return out.join('');
}

export const commentIdentifier = (S: string, P: string, C: string) =>
  `${TQC1_PREFIX}${S}-${P || '0'}-${C}`;
export const ownerIdentifier = (S: string) => `${TQC1_PREFIX}${S}-owner`;
export const subjectIdentifier = (S: string) => `${TQC1_PREFIX}${S}-subject`;

const ID_RE = /^tqc1-([0-9a-f]{16})-(0|[a-z0-9]{12})-([a-z0-9]{12})$/;

export interface Tqc1Id {
  S: string;
  P: string;
  C: string;
}

export function parseCommentIdentifier(identifier: unknown): Tqc1Id | null {
  const m = ID_RE.exec(typeof identifier === 'string' ? identifier : '');
  return m ? { S: m[1], P: m[2], C: m[3] } : null;
}

function cutToBytes(text: string, maxBytes: number) {
  let out = '';
  let used = 0;
  for (const ch of text) {
    const size = byteLength(ch);
    if (used + size > maxBytes) return { text: out, cut: true };
    out += ch;
    used += size;
  }
  return { text: out, cut: false };
}

/** Cut at a whole character; step back to a space if one is near, so no word is cut in two. */
export function startOf(text: string, maxBytes: number) {
  const { text: start, cut } = cutToBytes(text, maxBytes);
  if (!cut) return start;
  const space = start.search(/\s\S*$/);
  return space > 0 && byteLength(start.slice(space)) <= 24
    ? start.slice(0, space)
    : start;
}

/** A hashtag as a token value: no '#', lower case, no '~' or spaces, at most 24 bytes. */
export function tagToken(raw: unknown): string | null {
  const tag = String(raw ?? '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[~\s]+/g, '');
  return tag && byteLength(tag) <= MAX_TAG_BYTES ? tag : null;
}

// Keywords: which words a writer picks is up to the writer. Readers never
// show them and searches only look for words, so apps don't have to agree.
const COMMON_WORDS = new Set(
  `a about above after again against all also am an and any are aren as at be
  because been before being below between both but by can could did didn do
  does doesn doing don done down during each else even ever every few for from
  further get gets got had has hasn have haven having he her here hers herself
  him himself his how i if in into is isn it its itself just let lets like ll
  me more most much must my myself no nor not now of off on once one only or
  other our ours ourselves out over own re really same she should so some still
  such than that thats the their theirs them themselves then there theres these
  they this those through to too under until up us very was wasn we were weren
  what when where which while who whom why will with won would yes yet you your
  yours yourself yourselves ve im ive id youre cant dont wont isnt yeah lol okay
  ok thanks thank please https http www com org net html htm utm`
    .split(/\s+/)
    .filter(Boolean)
);
const DENSE_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

function isKeyword(word: string) {
  if (!word || COMMON_WORDS.has(word)) return false;
  if (/^\d+$/.test(word)) return word.length >= 4;
  return [...word].length >= (DENSE_SCRIPT.test(word) ? 2 : 3);
}

interface WordSegmenter {
  segment(text: string): Iterable<{ segment: string; isWordLike?: boolean }>;
}
type WordSegmenterConstructor = new (
  locale: undefined,
  options: { granularity: 'word' }
) => WordSegmenter;

function wordSegments(text: string): string[] {
  const Segmenter = (
    Intl as unknown as { Segmenter?: WordSegmenterConstructor }
  ).Segmenter;
  if (Segmenter) {
    return [...new Segmenter(undefined, { granularity: 'word' }).segment(text)]
      .filter((s) => s.isWordLike)
      .map((s) => s.segment);
  }
  return text.match(/[\p{L}\p{M}\p{N}'’._]+/gu) || [];
}

function wordsOf(text: string) {
  const found = new Map<string, { n: number; at: number }>();
  for (const segment of wordSegments(text)) {
    for (const part of segment.split(/['’._]+/)) {
      const word = part.toLowerCase();
      if (!isKeyword(word)) continue;
      const entry = found.get(word) || { n: 0, at: found.size };
      entry.n += 1;
      found.set(word, entry);
    }
  }
  return found;
}

/**
 * Words from the text that search can't see yet, most frequent first, then
 * longest, within maxBytes. Search matches "contains", so a word inside
 * another picked word or inside `searchable` is skipped.
 */
export function pickKeywords(
  text: string,
  searchable: string,
  maxBytes: number
): string {
  if (maxBytes <= 0) return '';
  const seen = String(searchable ?? '').toLowerCase();
  const found = wordsOf(String(text ?? ''));
  let words = [...found.keys()].filter((w) => !seen.includes(w));
  words = words.filter(
    (w) => !words.some((other) => other !== w && other.includes(w))
  );
  words.sort(
    (a, b) =>
      found.get(b)!.n - found.get(a)!.n ||
      byteLength(b) - byteLength(a) ||
      found.get(a)!.at - found.get(b)!.at
  );
  const out: string[] = [];
  let used = 0;
  for (const word of words) {
    const cost = byteLength(word) + (out.length ? 1 : 0);
    if (used + cost <= maxBytes) {
      out.push(word);
      used += cost;
    }
  }
  return out.join(' ');
}

/** An app's name as a token value: trimmed, no '~' or line breaks, at most 24 bytes. */
export function appToken(raw: unknown): string | null {
  const app = String(raw ?? '')
    .replace(/[~\r\n]+/g, ' ')
    .trim();
  return app && byteLength(app) <= MAX_APP_BYTES ? app : null;
}

// --- Tips --------------------------------------------------------------------

/** QORT as plain decimal text: up to 8 decimals, no exponent, no trailing zeros. */
export const tipAmountText = (amount: number): string =>
  amount.toFixed(TIP_DECIMALS).replace(/\.?0+$/, '');

/** An amount in 1e-8 QORT units, so two amounts compare exactly. */
export const qortUnits = (amount: number | string): number =>
  Math.round(Number(amount) * 10 ** TIP_DECIMALS);

/** A tip as a comment's description carries it. */
export interface DescriptionTip {
  amountText: string;
  /** The payment's signature, or at least its first 16 characters. */
  signature: string;
}

/** A tip as read from a description: the amount and the signature's start. */
export interface ParsedTip {
  amountText: string;
  sigStart: string;
}

/** The tip a comment's body carries. */
export interface BodyTip {
  signature: string;
  amount: number;
}

/** `~tip:{amount}:{first 16 characters of the signature}~`. */
export function tipToken(tip: DescriptionTip): string | null {
  const token = `~tip:${tip.amountText}:${tip.signature.slice(0, TIP_SIG_START)}~`;
  return parseTipToken(token) ? token : null;
}

export function parseTipToken(token: string): ParsedTip | null {
  const m = TIP_TOKEN.exec(token);
  if (!m || !(Number(m[1]) > 0)) return null;
  return { amountText: m[1], sigStart: m[2] };
}

/** The body's tip field when it is a whole one: a signature and an amount above 0. */
export function readBodyTip(body: unknown): BodyTip | null {
  const tip = (body as { tip?: unknown } | null)?.tip as
    | { signature?: unknown; amount?: unknown }
    | null
    | undefined;
  if (!tip || typeof tip !== 'object') return null;
  const { signature, amount } = tip;
  if (typeof signature !== 'string' || !TIP_SIGNATURE.test(signature)) {
    return null;
  }
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return { signature, amount };
}

/** Whether a description's token and a body's field describe the same tip. */
export function tipsAgree(token: ParsedTip, body: BodyTip): boolean {
  return (
    body.signature.startsWith(token.sigStart) &&
    qortUnits(token.amountText) === qortUnits(body.amount)
  );
}

/** The body field of a tip: the full signature and the amount in QORT. */
export const bodyTipField = (tip: BodyTip) => ({
  tip: { signature: tip.signature, amount: tip.amount },
});

export interface DescriptionInput {
  /** The app it was written in, as its name is registered: shown as a label. */
  app?: string | null;
  /** Name key of the person answered: the parent's author, or the subject's publisher. */
  answersKey?: string | null;
  mentionKeys?: string[];
  tags?: string[];
  hasMedia?: boolean;
  /** A tip the comment carries: kept in the head, before `~m~` and `~+~`. */
  tip?: DescriptionTip | null;
  text?: string;
}

/**
 * First line: tokens. Then a line break and the text. A text that doesn't
 * fit keeps its first 160 bytes or so, and the rest of the 240 bytes holds
 * keywords from the remainder (~k:…~).
 */
export function buildDescription({
  app,
  answersKey,
  mentionKeys = [],
  tags = [],
  hasMedia = false,
  tip = null,
  text = '',
}: DescriptionInput): string {
  const tokens = ['~tqc1~'];
  const appName = appToken(app);
  if (appName) tokens.push(`~a:${appName}~`);
  if (answersKey) tokens.push(`~r:${answersKey}~`);
  for (const key of mentionKeys.slice(0, MAX_MENTIONS)) {
    tokens.push(`~@:${key}~`);
  }
  const tagTokens = tags.map(tagToken).filter((t): t is string => !!t);
  for (const tag of tagTokens.slice(0, MAX_TAGS)) tokens.push(`~t:${tag}~`);
  const tipped = tip ? tipToken(tip) : null;
  if (tipped) tokens.push(tipped);
  if (hasMedia) tokens.push('~m~');
  const body = String(text ?? '').trim();
  const head = tokens.join('');
  if (byteLength(head) + 1 + byteLength(body) <= DESCRIPTION_MAX_BYTES) {
    return body ? `${head}\n${body}` : head;
  }
  const cutHead = `${head}~+~`;
  const room = DESCRIPTION_MAX_BYTES - byteLength(cutHead) - 1;
  const start = startOf(body, Math.min(START_BYTES, room));
  // 4 bytes for "~k:" and "~".
  const keywords = pickKeywords(
    body,
    `${cutHead}\n${start}`,
    room - byteLength(start) - 4
  );
  if (!keywords) return `${cutHead}\n${startOf(body, room)}`;
  return `${cutHead}~k:${keywords}~\n${start}`;
}

export const deletedDescription = () => '~tqc1~~x~';

export interface ParsedDescription {
  /** The app it was written in, when its writer said. */
  app: string | null;
  answers: string | null;
  mentions: string[];
  tags: string[];
  keywords: string[];
  hasMedia: boolean;
  more: boolean;
  deleted: boolean;
  subjectRecord: boolean;
  hidden: string[];
  pinned: string[];
  locked: boolean;
  /** The first tip token, if any. */
  tip: ParsedTip | null;
  text: string;
}

/** Tokens are read from the first line only; the text may hold anything. */
export function parseDescription(
  description: unknown
): ParsedDescription | null {
  const value = typeof description === 'string' ? description : '';
  if (!value.startsWith('~tqc1~')) return null;
  const nl = value.indexOf('\n');
  const head = nl === -1 ? value : value.slice(0, nl);
  const tokens: string[] = head.match(/~[^~]+~/g) || [];
  const values = (prefix: string) =>
    tokens
      .filter((t) => t.startsWith(`~${prefix}`))
      .map((t) => t.slice(prefix.length + 1, -1));
  return {
    app: values('a:')[0] || null,
    answers: values('r:')[0] || null,
    mentions: values('@:'),
    tags: values('t:'),
    keywords: (values('k:')[0] || '').split(' ').filter(Boolean),
    hasMedia: tokens.includes('~m~'),
    more: tokens.includes('~+~'),
    deleted: tokens.includes('~x~'),
    subjectRecord: tokens.includes('~s~'),
    hidden: values('h:'),
    pinned: values('pin:'),
    locked: tokens.includes('~lock~'),
    tip:
      tokens
        .filter((t) => t.startsWith('~tip:'))
        .map(parseTipToken)
        .find((t) => !!t) ?? null,
    text: nl === -1 ? '' : value.slice(nl + 1),
  };
}

export interface Tqc1Media {
  service: string;
  identifier: string;
  name?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export interface Tqc1Body {
  tqc: 1;
  text: string;
  parent?: { service: string; name: string; identifier: string };
  media?: Tqc1Media[];
  edited?: number;
  [extra: string]: unknown;
}

/** The body: as small as possible, so short comments go on the chain itself. */
export function buildBody({
  text,
  parent,
  media,
  edited,
  extras,
}: {
  text: string;
  parent?: Tqc1Body['parent'];
  media?: Tqc1Media[];
  edited?: number;
  extras?: Record<string, unknown>;
}): string {
  return JSON.stringify({
    tqc: 1,
    text: String(text ?? '').trim(),
    ...(parent ? { parent } : {}),
    ...(media?.length ? { media } : {}),
    ...(edited ? { edited } : {}),
    ...(extras || {}),
  });
}

/** True when Core will keep this body inside the transaction (on the chain). */
export const bodyGoesOnChain = (body: string) =>
  byteLength(body) <= ON_CHAIN_MAX_BYTES;

/** Reads a body; null when it isn't a tqc1 body. */
export function parseBody(raw: unknown): Tqc1Body | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const body = value as Partial<Tqc1Body>;
  if (body.tqc !== 1 || typeof body.text !== 'string') return null;
  return body as Tqc1Body;
}

export interface SubjectRecord {
  identifier: string;
  description: string;
  body: string;
}

/** The thread's subject record: lets anyone who finds a comment learn what it is about. */
export function buildSubjectRecord(subject: string, S: string): SubjectRecord {
  if (byteLength(subject) > SUBJECT_MAX_BYTES) {
    throw new Error('Subject over 200 bytes');
  }
  return {
    identifier: subjectIdentifier(S),
    description: `~tqc1~~s~\n${subject}`,
    body: JSON.stringify({ tqc: 1, subject }),
  };
}

/** What the subject's publisher decided: hidden and pinned comments, and a closed thread. */
export interface OwnerSettings {
  hidden: string[];
  pinned: string[];
  locked: boolean;
}

/** The publisher's record: the lists in the description, or `~+~` and the body when they don't fit. */
export function buildOwnerRecord({ hidden, pinned, locked }: OwnerSettings): {
  description: string;
  body: string;
} {
  const full =
    '~tqc1~' +
    hidden.map((c) => `~h:${c}~`).join('') +
    pinned.map((c) => `~pin:${c}~`).join('') +
    (locked ? '~lock~' : '');
  return {
    description: byteLength(full) <= DESCRIPTION_MAX_BYTES ? full : '~tqc1~~+~',
    body: JSON.stringify({ tqc: 1, hidden, pinned, locked }),
  };
}

/** Reads a publisher's record body; null when it isn't one. */
export function parseOwnerBody(raw: unknown): OwnerSettings | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const body = value as {
    tqc?: unknown;
    hidden?: unknown;
    pinned?: unknown;
    locked?: unknown;
  };
  if (body.tqc !== 1) return null;
  const ids = (list: unknown) =>
    Array.isArray(list)
      ? list.filter((c): c is string => typeof c === 'string')
      : [];
  return {
    hidden: ids(body.hidden),
    pinned: ids(body.pinned),
    locked: body.locked === true,
  };
}

/** A row from SEARCH_QDN_RESOURCES with metadata. */
export interface Tqc1Row {
  name: string;
  identifier: string;
  service?: string;
  size?: number;
  created?: number;
  updated?: number | null;
  metadata?: { description?: string | null } | null;
}

/** The subject from a thread's rows, checked against S. Any name's record will do. */
export async function subjectFromRows(
  rows: Tqc1Row[],
  S: string
): Promise<string | null> {
  for (const row of rows) {
    if (row.identifier !== subjectIdentifier(S)) continue;
    const meta = parseDescription(row.metadata?.description);
    if (meta?.subjectRecord && meta.text) {
      if ((await threadKey(meta.text)) === S) return meta.text;
    }
  }
  return null;
}

/** SEARCH_QDN_RESOURCES for a whole thread (every level, both records too). */
export const threadSearch = (S: string) => ({
  action: 'SEARCH_QDN_RESOURCES' as const,
  service: TQC1_SERVICE,
  identifier: `${TQC1_PREFIX}${S}-`,
  prefix: true,
  mode: 'ALL' as const,
  includeMetadata: true,
  excludeBlocked: true,
  limit: 0,
});

export interface Tqc1Node extends Tqc1Id {
  name: string;
  identifier: string;
  created: number;
  updated: number | null;
  deleted: boolean;
  /** Stored on the chain (listed at 256 bytes or less). */
  onChain: boolean;
  /** The description's text: the whole text unless `textCut`. */
  text: string | null;
  /** The description holds only the start of the text (`~+~`). */
  textCut: boolean;
  needsBody: boolean;
  hasMedia: boolean;
  hiddenByOwner: boolean;
  /** The app it was written in, from its description: null when unsaid. */
  app: string | null;
  /** The tip its description claims; checked against its body and the chain. */
  tip: ParsedTip | null;
  replies: Tqc1Node[];
}

export interface Tqc1Tree {
  comments: Tqc1Node[];
  /** Every comment by its id, at any level. */
  byC: Map<string, Tqc1Node>;
  count: number;
  hasSubjectRecord: boolean;
  hidden: Set<string>;
  pinned: string[];
  locked: boolean;
  /** The publisher's record when its lists are only in its body. */
  ownerRowNeedingBody: Tqc1Row | null;
}

/**
 * Turn one thread search into a tree. owner: the subject's publisher name,
 * whose record (hidden, pinned, locked) applies.
 */
export function buildTree(
  rows: Tqc1Row[],
  S: string,
  { owner = null }: { owner?: string | null } = {}
): Tqc1Tree {
  const prefix = `${TQC1_PREFIX}${S}-`;
  let ownerRecord: ParsedDescription | null = null;
  let ownerRowNeedingBody: Tqc1Row | null = null;
  let hasSubjectRecord = false;
  const byC = new Map<string, Tqc1Node>();
  const nodes: Tqc1Node[] = [];
  const sorted = [...rows].sort((a, b) => (a.created || 0) - (b.created || 0));
  for (const row of sorted) {
    const identifier = row.identifier || '';
    // Searches ignore case; identifiers don't.
    if (!identifier.startsWith(prefix)) continue;
    if (identifier === subjectIdentifier(S)) {
      hasSubjectRecord = true;
      continue;
    }
    if (identifier === ownerIdentifier(S)) {
      if (owner && lowerName(row.name) === lowerName(owner)) {
        ownerRecord = parseDescription(row.metadata?.description);
        ownerRowNeedingBody = !ownerRecord || ownerRecord.more ? row : null;
      }
      continue;
    }
    const id = parseCommentIdentifier(identifier);
    if (!id) continue;
    const meta = parseDescription(row.metadata?.description);
    const size = row.size ?? Infinity;
    const deleted = size <= DELETED_MAX_SIZE || Boolean(meta?.deleted);
    const node: Tqc1Node = {
      name: row.name,
      identifier,
      ...id,
      created: row.created || 0,
      updated: row.updated ?? null,
      deleted,
      onChain: size <= ON_CHAIN_MAX_LISTED_SIZE,
      text: deleted ? '' : (meta?.text ?? null),
      textCut: !deleted && (!meta || meta.more),
      // A tip is checked against the body's full signature.
      needsBody:
        !deleted && (!meta || meta.more || meta.hasMedia || !!meta.tip),
      hasMedia: Boolean(meta?.hasMedia),
      hiddenByOwner: false,
      app: meta?.app ?? null,
      tip: deleted ? null : (meta?.tip ?? null),
      replies: [],
    };
    // The earliest comment owns its id.
    if (!byC.has(id.C)) byC.set(id.C, node);
    nodes.push(node);
  }
  const top: Tqc1Node[] = [];
  const order = new Map(nodes.map((node, i) => [node, i]));
  for (const node of nodes) {
    if (node.P !== '0') {
      const parent = byC.get(node.P);
      // Only under an earlier comment, so two answers can't hide each other.
      if (parent && (order.get(parent) ?? 0) < (order.get(node) ?? 0)) {
        parent.replies.push(node);
        continue;
      }
    }
    top.push(node); // on the subject, or its parent is gone
  }
  const tree: Tqc1Tree = {
    comments: top,
    byC,
    count: nodes.filter((n) => !n.deleted).length,
    hasSubjectRecord,
    hidden: new Set<string>(),
    pinned: [],
    locked: false,
    ownerRowNeedingBody,
  };
  return applyOwner(tree, {
    hidden: ownerRecord?.hidden || [],
    pinned: ownerRecord?.pinned || [],
    locked: Boolean(ownerRecord?.locked),
  });
}

/** Applies the publisher's settings to a tree (also once a record's body is read). */
export function applyOwner(tree: Tqc1Tree, settings: OwnerSettings): Tqc1Tree {
  const hidden = new Set(settings.hidden);
  const walk = (list: Tqc1Node[]) => {
    for (const node of list) {
      node.hiddenByOwner = hidden.has(node.C);
      walk(node.replies);
    }
  };
  walk(tree.comments);
  return {
    ...tree,
    hidden,
    pinned: settings.pinned,
    locked: settings.locked,
  };
}
