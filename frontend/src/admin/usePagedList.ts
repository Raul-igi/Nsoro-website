// usePagedList: loads one of the portal's long lists (products, orders, customers),
// 50 rows at a time, with "Show more" for the next 50. All three lists use it, so they
// search, refresh and grow in exactly the same way.
import { useEffect, useState } from "react";
import { useLiveTick } from "../lib/live";
import { api, ApiError, type Page } from "./api";

// - path: where the list is, e.g. "/orders/"
// - query: the search and filters as address settings, e.g. "status=paid&q=ama"
// `P` is the shape of one page (some lists send extra totals along with the rows).
export function usePagedList<T extends { id: number }, P extends Page<T>>(
  path: string,
  query: string,
) {
  // How many pages to show, and for which search. A different search doesn't match the
  // remembered one, so it starts again from one page by itself.
  const [wanted, setWanted] = useState({ query, pages: 1 });
  const pages = wanted.query === query ? wanted.pages : 1;
  // What has loaded: the first page (for its totals), every row, and whether the
  // backend has more rows after these.
  const [list, setList] = useState<{
    first: P;
    items: T[];
    pages: number;
    hasMore: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  // Goes up when the list may be out of date, which loads it again (see lib/live.ts).
  const tick = useLiveTick();

  // Load every page being shown, together. Loading them all again (not just the
  // newest) keeps the list right when rows were added or removed in the meantime.
  // Typing waits a moment (250 ms), so the backend isn't asked on every key press.
  useEffect(() => {
    let current = true;
    const load = async () => {
      const numbers = Array.from({ length: pages }, (_, i) => i + 1);
      try {
        const replies = await Promise.all(
          numbers.map((page) =>
            api<P>(`${path}?${query}${query ? "&" : ""}page=${page}`).catch(
              (err) => {
                // A later page can stop existing when rows are removed: skip it.
                if (page > 1 && err instanceof ApiError && err.status === 404)
                  return null;
                throw err;
              },
            ),
          ),
        );
        if (!current) return;
        const found = replies.filter((reply) => reply !== null);
        // A row can shift from one page to the next between two requests, so keep
        // each one only once.
        const rows = new Map(
          found.flatMap((reply) => reply.results).map((row) => [row.id, row]),
        );
        setList({
          first: found[0],
          items: [...rows.values()],
          pages,
          hasMore: Boolean(found[found.length - 1].next),
        });
        setError("");
      } catch (err) {
        if (current)
          setError(err instanceof Error ? err.message : "Couldn't load.");
      }
    };
    const timer = setTimeout(load, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [path, query, pages, tick]);

  return {
    first: list?.first ?? null,
    items: list?.items ?? null,
    error,
    hasMore: list?.hasMore ?? false,
    // True between pressing "Show more" and the new rows arriving.
    loadingMore: list !== null && pages > list.pages,
    showMore: () => setWanted({ query, pages: pages + 1 }),
  };
}
