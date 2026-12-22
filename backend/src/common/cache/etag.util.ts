import { createHash } from 'node:crypto';

type EntityTag = {
  weak: boolean;
  opaqueTag: string;
};

type EntityTagList = {
  wildcard: boolean;
  tags: EntityTag[];
};

function skipWhitespace(value: string, start: number): number {
  let index = start;
  while (value[index] === ' ' || value[index] === '\t') index += 1;
  return index;
}

function parseEntityTagList(value: string): EntityTagList | null {
  let index = skipWhitespace(value, 0);
  if (value[index] === '*') {
    index = skipWhitespace(value, index + 1);
    return index === value.length ? { wildcard: true, tags: [] } : null;
  }

  const tags: EntityTag[] = [];
  while (index < value.length) {
    index = skipWhitespace(value, index);
    if (value[index] === ',') {
      index += 1;
      continue;
    }

    let weak = false;
    if (value.startsWith('W/', index)) {
      weak = true;
      index += 2;
    }
    if (value[index] !== '"') return null;
    index += 1;

    const start = index;
    while (index < value.length && value[index] !== '"') {
      const code = value.charCodeAt(index);
      if (
        code !== 0x21 &&
        !(code >= 0x23 && code <= 0x7e) &&
        !(code >= 0x80 && code <= 0xff)
      ) {
        return null;
      }
      index += 1;
    }
    if (index === value.length) return null;

    tags.push({ weak, opaqueTag: value.slice(start, index) });
    index = skipWhitespace(value, index + 1);
    if (index < value.length && value[index] !== ',') return null;
    if (value[index] === ',') index += 1;
  }

  return { wildcard: false, tags };
}

function getOpaqueTag(etag: string): string {
  const parsed = parseEntityTagList(etag);
  const tag = parsed?.tags[0];
  if (
    !parsed ||
    parsed.wildcard ||
    parsed.tags.length !== 1 ||
    !tag ||
    tag.weak
  ) {
    throw new TypeError('The current ETag must be one strong entity tag.');
  }
  return tag.opaqueTag;
}

export function createEtag(representation: object): string {
  const serialized = JSON.stringify(representation);
  if (serialized === undefined) {
    throw new TypeError('The representation must be JSON serializable.');
  }

  const digest = createHash('sha256').update(serialized).digest('hex');
  return `"${digest}"`;
}

export function matchesIfNoneMatch(
  ifNoneMatch: string | undefined,
  currentEtag: string,
): boolean {
  if (ifNoneMatch === undefined) return false;
  const parsed = parseEntityTagList(ifNoneMatch);
  if (!parsed) return false;
  if (parsed.wildcard) return true;

  const currentTag = getOpaqueTag(currentEtag);
  return parsed.tags.some((tag) => tag.opaqueTag === currentTag);
}

export function matchesIfMatch(
  ifMatch: string | undefined,
  currentEtag: string,
): boolean {
  if (ifMatch === undefined) return false;
  const parsed = parseEntityTagList(ifMatch);
  if (!parsed) return false;
  if (parsed.wildcard) return true;

  const currentTag = getOpaqueTag(currentEtag);
  return parsed.tags.some((tag) => !tag.weak && tag.opaqueTag === currentTag);
}
