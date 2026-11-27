/**
 * Unified Pagination Service
 * Handles cursor-based, page-based, and offset-based pagination for enterprise APIs.
 */

export const paginationService = {
  /**
   * Paginates array in memory with standard offset & limit
   */
  paginateArray(items = [], page = 1, pageSize = 50) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const size = Math.max(1, Math.min(250, parseInt(pageSize, 10) || 50));
    const offset = (p - 1) * size;
    const paginatedItems = items.slice(offset, offset + size);
    return {
      items: paginatedItems,
      page: p,
      pageSize: size,
      totalCount: items.length,
      totalPages: Math.ceil(items.length / size),
      hasNextPage: offset + size < items.length,
      hasPreviousPage: p > 1
    };
  },

  /**
   * Universal asynchronous fetch-all loop supporting token/cursor or page increment
   */
  async fetchAllPages(fetchPageFn, options = {}) {
    const { maxPages = 50, pageSize = 100, onPage } = options;
    const allRecords = [];
    let page = 1;
    let nextPageToken = null;
    let hasMore = true;

    while (hasMore && page <= maxPages) {
      const response = await fetchPageFn({ page, pageSize, pageToken: nextPageToken });
      if (!response) break;

      const records = response.records || response.items || response.data || [];
      allRecords.push(...records);

      if (typeof onPage === 'function') {
        await onPage(records, page);
      }

      nextPageToken = response.nextPageToken || response.next_page_token || response.cursor || null;
      if (nextPageToken) {
        hasMore = true;
      } else if (response.hasMore !== undefined) {
        hasMore = Boolean(response.hasMore);
      } else if (records.length < pageSize) {
        hasMore = false;
      }

      page++;
    }

    return allRecords;
  }
};

