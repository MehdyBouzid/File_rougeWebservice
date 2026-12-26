export interface PaginationLinks {
  self: string;
  next: string | null;
  prev: string | null;
}

/**
 * Construit les liens `self`, `next` et `prev` d'une page, en conservant les filtres renseignés.
 * `next` et `prev` valent `null` aux extrémités ; `prev` est ramené à la dernière page si `page`
 * dépasse le total.
 */
export function buildPaginationLinks(
  basePath: string,
  page: number,
  size: number,
  totalPages: number,
  filters?: Record<string, string | undefined>,
): PaginationLinks {
  let activeFilters: Record<string, string | undefined> = {};
  if (filters !== undefined) {
    activeFilters = filters;
  }

  /** Construit l'URL de la page demandée avec les filtres actifs et la taille de page. */
  const buildUrl = (targetPage: number): string => {
    const queryParams = new URLSearchParams();
    for (const key of Object.keys(activeFilters)) {
      const value = activeFilters[key];
      if (value !== undefined && value !== '') {
        queryParams.set(key, value);
      }
    }
    queryParams.set('page', String(targetPage));
    queryParams.set('size', String(size));
    return `${basePath}?${queryParams.toString()}`;
  };

  let next: string | null = null;
  if (page + 1 < totalPages) {
    next = buildUrl(page + 1);
  }

  let prev: string | null = null;
  if (page > 0 && totalPages > 0) {
    prev = buildUrl(Math.min(page - 1, totalPages - 1));
  }

  return { self: buildUrl(page), next: next, prev: prev };
}
