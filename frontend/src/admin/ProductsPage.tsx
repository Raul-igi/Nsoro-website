// ProductsPage: every product in a table, with search, a status filter and a
// "New product" button. Clicking a product opens it in the editor.
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
  api,
  ApiError,
  formatDate,
  formatUsd,
  LOW_STOCK,
  type Page,
  type Product,
  type ProductStatus,
  type ProductSummary,
} from "./api";

// The filter tabs above the table.
const FILTERS: { value: ProductStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
  { value: "archived", label: "Archived" },
];

export function ProductsPage() {
  const [filter, setFilter] = useState<ProductStatus | "">("");
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  // Load the list whenever the filter or search changes. Typing waits a moment
  // (250 ms) before asking, so the backend isn't asked on every key press.
  useEffect(() => {
    const params = new URLSearchParams();
    if (filter) params.set("status", filter);
    if (search.trim()) params.set("q", search.trim());
    let current = true;
    const timer = setTimeout(() => {
      api<Page<ProductSummary>>(`/products/?${params}`)
        .then((page) => current && setProducts(page.results))
        .catch((err) => current && setError(err.message));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [filter, search]);

  return (
    <div className="mx-auto max-w-5xl">
      {/* Title and the New product button. */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
          Products
        </h1>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="admin-btn"
        >
          + New product
        </button>
      </div>

      {/* Filter tabs and the search box. */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Show products" className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`rounded-full px-3.5 py-1.5 text-sm ${
                filter === f.value ? "bg-ink text-white" : "hover:bg-mist"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products"
          aria-label="Search products"
          className="admin-input max-w-xs"
        />
      </div>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}

      {/* The table (on phones, each product becomes a stacked card). */}
      <div className="admin-card mt-4 overflow-hidden p-0">
        {/* Column titles, on larger screens only. */}
        <div className="hidden grid-cols-[64px_1fr_120px_100px_90px_120px] items-center gap-4 border-b border-mist px-4 py-3 sm:grid">
          <span />
          <span className="admin-label">Product</span>
          <span className="admin-label">Status</span>
          <span className="admin-label">Price</span>
          <span className="admin-label">Stock</span>
          <span className="admin-label">Updated</span>
        </div>

        {products === null && !error && (
          <p className="p-6 text-slate">Loading products…</p>
        )}
        {products?.length === 0 && (
          <p className="p-6 text-slate">
            {search || filter
              ? "No products match."
              : "No products yet. Add your first one."}
          </p>
        )}

        <ul>
          {products?.map((p) => (
            <li key={p.id} className="border-b border-mist last:border-b-0">
              <Link
                to={`/admin/products/${p.id}`}
                className="grid grid-cols-[64px_1fr] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:grid-cols-[64px_1fr_120px_100px_90px_120px]"
              >
                {/* Thumbnail (or an empty frame when there's no photo yet). */}
                <span className="row-span-3 block aspect-[4/5] w-16 overflow-hidden rounded-lg bg-mist sm:row-span-1">
                  {p.thumbnail && (
                    <img
                      src={p.thumbnail}
                      alt=""
                      className="size-full object-cover"
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate font-mono text-xs text-slate">
                    /{p.slug}
                  </span>
                </span>
                <span>
                  <StatusBadge status={p.status} />
                </span>
                <span className="text-sm">{formatUsd(p.price_usd)}</span>
                <StockCount count={p.total_stock} />
                <span className="hidden text-sm text-slate sm:block">
                  {formatDate(p.updated_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {creating && <NewProductDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

// The coloured badge showing a product's status.
export function StatusBadge({ status }: { status: ProductStatus }) {
  const label = {
    draft: "Draft",
    published: "Published",
    archived: "Archived",
  }[status];
  return (
    <span className={`admin-status admin-status--${status}`}>{label}</span>
  );
}

// Stock count: red when sold out, amber when running low.
function StockCount({ count }: { count: number }) {
  const colour =
    count === 0 ? "text-[#b03a2e]" : count <= LOW_STOCK ? "text-[#9a6400]" : "";
  return (
    <span className={`text-sm ${colour}`}>
      {count === 0 ? "Sold out" : `${count} in stock`}
    </span>
  );
}

// A small pop-up asking for the new product's name. Creating it makes a draft and
// opens it in the editor, where everything else is filled in.
function NewProductDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Escape closes the pop-up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const product = await api<Product>("/products/", {
        method: "POST",
        body: { name },
      });
      navigate(`/admin/products/${product.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Couldn't create the product.",
      );
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-product-title"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="admin-card w-full max-w-md p-6"
      >
        <h2 id="new-product-title" className="text-lg font-semibold">
          New product
        </h2>
        <label className="mt-4 block">
          <span className="admin-label mb-1.5">Name</span>
          <input
            className="admin-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Linen shirt"
            required
            autoFocus
            maxLength={120}
          />
        </label>
        <p className="mt-2 text-sm text-slate">
          It starts as a draft, hidden from the shop until you publish it.
        </p>
        {error && <p className="mt-2 text-sm text-[#b03a2e]">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="admin-btn-quiet">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="admin-btn">
            {busy ? "Creating…" : "Create and edit"}
          </button>
        </div>
      </form>
    </div>
  );
}
