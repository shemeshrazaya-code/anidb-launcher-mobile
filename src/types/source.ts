export const QUERY_PLACEHOLDER = '{query}';
const PREVIEW_QUERY = 'Attack on Titan';
const SEARCH_PARAM_NAMES = new Set([
  'q',
  'query',
  'search',
  'keyword',
  'keywords',
  'term',
  'text',
  's',
  'name',
]);

export const sourceScopes = { anime: 'Anime', screen: 'Movies & TV', all: 'All catalogs' };
export type Scope = keyof typeof sourceScopes;
export function supports(source: Source, screen: boolean) {
  return source.scope === 'all' || (source.scope ?? 'anime') === (screen ? 'screen' : 'anime');
}

export interface Source {
  scope?: Scope;
  name: string;
  searchUrlTemplate: string;
}

export class SourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceError';
  }
}

function withHttpScheme(input: string): string {
  const trimmed = input.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return `https://${trimmed}`;
}

// React Native's URL implementation appends mutated searchParams to the original
// URL and has no working pathname setter. Work on the raw string instead.
function inferTemplateFromUrl(input: string): string {
  const raw = withHttpScheme(input);
  const parts = /^(https?:\/\/[^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(raw);
  if (!parts) throw new SourceError('Use an http or https search URL.');
  const [, authority, path, search = '', hash = ''] = parts;

  if (search) {
    const params = search.slice(1).split('&');
    const entries = params.map((part, index) => {
      const equals = part.indexOf('=');
      const key = equals < 0 ? part : part.slice(0, equals);
      let decodedKey = key;
      try { decodedKey = decodeURIComponent(key); } catch { /* keep raw key */ }
      return { index, key, decodedKey, value: equals < 0 ? '' : part.slice(equals + 1) };
    });
    // A known search parameter wins even when empty: /search?&q=
    const chosen = entries.find((entry) => SEARCH_PARAM_NAMES.has(entry.decodedKey.toLowerCase()))
      ?? [...entries].reverse().find((entry) => entry.value.trim());
    if (chosen) {
      params[chosen.index] = chosen.key + '=' + QUERY_PLACEHOLDER;
      return authority + path + '?' + params.join('&') + hash;
    }
    throw new SourceError('Add {query} after the search parameter, e.g. /search?q={query}.');
  }

  // Only infer from a path with both a route and a title, never /search alone.
  const segments = path.split('/');
  const populated = segments.map((segment, index) => segment ? index : -1).filter(index => index >= 0);
  if (populated.length >= 2) {
    segments[populated[populated.length - 1]] = QUERY_PLACEHOLDER;
    return authority + segments.join('/') + hash;
  }

  throw new SourceError('Paste a search results URL or add {query} where the title belongs.');
}

export function normalizeSourceUrlTemplate(input: string): string {
  const trimmed = input.trim().replace(/%7bquery%7d/gi, QUERY_PLACEHOLDER);
  if (!trimmed) throw new SourceError('search URL must be non-empty');

  if (/[\\\u0000-\u001f]/.test(trimmed)) throw new SourceError('Remove backslashes and control characters from the URL.');
  const template = trimmed.includes(QUERY_PLACEHOLDER)
    ? withHttpScheme(trimmed)
    : inferTemplateFromUrl(trimmed);

  validateSourceUrlTemplate(template);
  return template;
}

function validateSourceUrlTemplate(template: string): void {
  if (!template.includes(QUERY_PLACEHOLDER)) {
    throw new SourceError(`search URL template must contain ${QUERY_PLACEHOLDER}: ${template}`);
  }

  try {
    const authority = template.match(/^https?:\/\/([^/?#]+)/i)?.[1];
    if (!authority || /[{}@\s]/.test(authority) || /[\\\u0000-\u001f]/.test(template)) {
      throw new SourceError('Use an http or https URL with a fixed host and no login details.');
    }
    const previewUrl = new URL(template.replaceAll(QUERY_PLACEHOLDER, PREVIEW_QUERY));
    if (previewUrl.protocol !== 'http:' && previewUrl.protocol !== 'https:') {
      throw new SourceError('search URL must start with http:// or https://');
    }
  } catch (e) {
    if (e instanceof SourceError) throw e;
    throw new SourceError('search URL must be a valid web URL');
  }
}

export function validateSource(source: Source): void {
  if (source.scope !== undefined && !Object.prototype.hasOwnProperty.call(sourceScopes, source.scope)) {
    throw new SourceError('Invalid catalog selection');
  }
  if (!source.name.trim()) {
    throw new SourceError('source name must be non-empty');
  }
  validateSourceUrlTemplate(source.searchUrlTemplate);
}

export function buildSourceUrl(source: Source, query: string): string {
  validateSource(source);
  if (!query.trim()) {
    throw new SourceError('query must be non-empty');
  }
  return source.searchUrlTemplate.replaceAll(
    QUERY_PLACEHOLDER,
    encodeURIComponent(query),
  );
}

export function previewSourceUrl(template: string): string {
  return buildSourceUrl({ name: 'Preview', searchUrlTemplate: template }, PREVIEW_QUERY);
}
