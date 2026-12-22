import {
  createEtag,
  matchesIfMatch,
  matchesIfNoneMatch,
} from '../../../../src/common/cache/etag.util';

describe('Utilitaires ETag', () => {
  const representation = {
    seuilId: 'seuil-001',
    valeurMin: 60,
    valeurMax: 100,
    actif: true,
  };

  it('produit un ETag fort stable pour une représentation identique', () => {
    const etag = createEtag(representation);

    expect(etag).toMatch(/^"[0-9a-f]{64}"$/);
    expect(createEtag({ ...representation })).toBe(etag);
  });

  it('change l’ETag lorsque la représentation change', () => {
    expect(createEtag({ ...representation, valeurMax: 101 })).not.toBe(
      createEtag(representation),
    );
  });

  it('applique la comparaison faible, les listes et le joker à If-None-Match', () => {
    const etag = createEtag(representation);

    expect(matchesIfNoneMatch(`"autre", W/${etag}`, etag)).toBe(true);
    expect(matchesIfNoneMatch(`"tag,avec,virgules", ${etag}`, etag)).toBe(true);
    expect(matchesIfNoneMatch('*', etag)).toBe(true);
    expect(matchesIfNoneMatch(`W/${etag}`, etag)).toBe(true);
  });

  it('ne fait pas correspondre un ETag absent, différent ou mal formé', () => {
    const etag = createEtag(representation);

    expect(matchesIfNoneMatch(undefined, etag)).toBe(false);
    expect(matchesIfNoneMatch('"autre"', etag)).toBe(false);
    expect(matchesIfNoneMatch('not-an-etag', etag)).toBe(false);
  });

  it('applique la comparaison forte, les listes et le joker à If-Match', () => {
    const etag = createEtag(representation);

    expect(matchesIfMatch(`"autre", ${etag}`, etag)).toBe(true);
    expect(matchesIfMatch('*', etag)).toBe(true);
    expect(matchesIfMatch(`W/${etag}`, etag)).toBe(false);
    expect(matchesIfMatch('"autre"', etag)).toBe(false);
    expect(matchesIfMatch(undefined, etag)).toBe(false);
  });
});
