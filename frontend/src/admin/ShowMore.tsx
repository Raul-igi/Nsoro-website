// The "Show more" button under a long list. Shows nothing when there are no more rows.
export function ShowMore({
  list,
}: {
  list: { hasMore: boolean; loadingMore: boolean; showMore: () => void };
}) {
  if (!list.hasMore) return null;
  return (
    <div className="mt-4 flex justify-center">
      <button
        type="button"
        onClick={list.showMore}
        disabled={list.loadingMore}
        className="admin-btn-quiet"
      >
        {list.loadingMore ? "Loading…" : "Show more"}
      </button>
    </div>
  );
}
