// Labels that are hashed into article identifiers. Changing a value changes
// the identifiers, so published content would no longer be found.
// They are kept apart from articleQdn.ts so that pages and hooks that only
// search for articles don't load the publishing code.

// Article entity identifiers
export const ENTITY_ROOT = 'SUBWIRE_ROOT';
export const ENTITY_ARTICLE = 'SUBWIRE_ARTICLE';
export const ENTITY_EPISODE = 'SUBWIRE_EPISODE';
export const ENTITY_AUDIO = 'ARTICLE_AUDIO';

// Group encrypted content identifiers
export const GROUP_PRIVATE_ARTICLE = 'GROUP_PRIVATE_ARTICLE';
export const GROUP_PRIVATE_EPISODE = 'GROUP_PRIVATE_EPISODE';
export const GROUP_VIDEO_PRIVATE = 'GROUP_VIDEO_PRIVATE';
export const GROUP_AUDIO_PRIVATE = 'GROUP_AUDIO_PRIVATE';
