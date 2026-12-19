import { buildPaginationLinks } from '../../../../src/common/http/pagination.util';

describe('buildPaginationLinks', () => {
  const basePath = '/patients';

  it('sur la première page, donne self et next sans prev', () => {
    expect(buildPaginationLinks(basePath, 0, 20, 3)).toEqual({
      self: '/patients?page=0&size=20',
      next: '/patients?page=1&size=20',
      prev: null,
    });
  });

  it('sur une page intermédiaire, donne next et prev', () => {
    expect(buildPaginationLinks(basePath, 1, 20, 3)).toEqual({
      self: '/patients?page=1&size=20',
      next: '/patients?page=2&size=20',
      prev: '/patients?page=0&size=20',
    });
  });

  it('sur la dernière page, donne prev sans next', () => {
    expect(buildPaginationLinks(basePath, 2, 20, 3)).toEqual({
      self: '/patients?page=2&size=20',
      next: null,
      prev: '/patients?page=1&size=20',
    });
  });

  it('avec une page unique, ne donne ni next ni prev', () => {
    const links = buildPaginationLinks(basePath, 0, 20, 1);
    expect(links.next).toBeNull();
    expect(links.prev).toBeNull();
  });

  it('sans aucune page (résultat vide), ne donne ni next ni prev', () => {
    expect(buildPaginationLinks(basePath, 0, 20, 0)).toEqual({
      self: '/patients?page=0&size=20',
      next: null,
      prev: null,
    });
  });

  it('au-delà de la dernière page, ramène prev sur la dernière page existante', () => {
    const links = buildPaginationLinks(basePath, 10, 20, 3);
    expect(links.self).toBe('/patients?page=10&size=20');
    expect(links.next).toBeNull();
    expect(links.prev).toBe('/patients?page=2&size=20');
  });

  it('place les filtres avant page et size dans tous les liens', () => {
    const links = buildPaginationLinks(basePath, 1, 10, 3, {
      typeMesure: 'FREQUENCE_CARDIAQUE',
    });
    expect(links.self).toBe(
      '/patients?typeMesure=FREQUENCE_CARDIAQUE&page=1&size=10',
    );
    expect(links.next).toBe(
      '/patients?typeMesure=FREQUENCE_CARDIAQUE&page=2&size=10',
    );
    expect(links.prev).toBe(
      '/patients?typeMesure=FREQUENCE_CARDIAQUE&page=0&size=10',
    );
  });

  it('ignore les filtres absents ou vides', () => {
    const links = buildPaginationLinks(basePath, 0, 20, 1, {
      startDate: undefined,
      endDate: '',
      typeMesure: 'POIDS',
    });
    expect(links.self).toBe('/patients?typeMesure=POIDS&page=0&size=20');
  });

  it('encode les valeurs de filtre', () => {
    const links = buildPaginationLinks(basePath, 0, 20, 1, {
      startDate: '2026-01-01T00:00:00+02:00',
    });
    expect(links.self).toBe(
      '/patients?startDate=2026-01-01T00%3A00%3A00%2B02%3A00&page=0&size=20',
    );
  });

  it('remplace un filtre nommé page ou size par la pagination réelle', () => {
    const links = buildPaginationLinks(basePath, 0, 20, 1, {
      page: '9',
      size: '5',
    });
    expect(links.self).toBe('/patients?page=0&size=20');
  });
});
