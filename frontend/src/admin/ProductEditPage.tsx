// ProductEditPage: everything about one product on one screen.
// - Details: name, description, USD price.
// - Colours & photos: each colour version with its own photos (upload, describe,
//   drag to reorder, delete).
// - Sizes & stock: the sizes sold, and how many are left of each colour in each size.
// - Size chart: measurements per size.
// - Status (draft / published / archived), web address, and deleting the product.
//
// Text, prices, sizes, stock and colours are changed freely and saved together with the
// Save button (or Ctrl/Cmd + S). Photos and adding/removing colours are saved right
// away, because the files go straight to the server.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  api,
  ApiError,
  formatDate,
  LOW_STOCK,
  type Colorway,
  type Photo,
  type Product,
  type ProductStatus,
} from "./api";
import { DeleteButton } from "./DeleteButton";
import { StatusBadge } from "./ProductsPage";

// Ready-made size lists, to fill in sizes with one click.
const SIZE_PRESETS = [
  { label: "Clothing XS–XXL", sizes: ["XS", "S", "M", "L", "XL", "XXL"] },
  {
    label: "Shoes EU 39–45",
    sizes: ["EU 39", "EU 40", "EU 41", "EU 42", "EU 43", "EU 44", "EU 45"],
  },
  { label: "One size", sizes: [] as string[] },
];

// The parts of a product the Save button saves (photos are saved separately), used to
// tell whether anything has changed since the last save.
function editableParts(p: Product) {
  return JSON.stringify({
    name: p.name,
    slug: p.slug,
    description: p.description,
    price_usd: p.price_usd,
    status: p.status,
    sizes: p.sizes,
    size_chart: p.size_chart,
    colorways: p.colorways.map((c) => ({
      id: c.id,
      name: c.name,
      swatch: c.swatch,
      background: c.background,
      stock: c.stock,
    })),
  });
}

export function ProductEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  // The product as last saved on the server, and the version being edited.
  const [saved, setSaved] = useState<Product | null>(null);
  const [draft, setDraft] = useState<Product | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // Which colour's tab is open in "Colours & photos".
  const [colourIndex, setColourIndex] = useState(0);

  // Load the product when the page opens.
  useEffect(() => {
    api<Product>(`/products/${id}/`)
      .then((p) => {
        setSaved(p);
        setDraft(p);
      })
      .catch((err) => setLoadError(err.message));
  }, [id]);

  // Whether there are changes the Save button hasn't saved yet.
  const dirty = useMemo(
    () => !!saved && !!draft && editableParts(saved) !== editableParts(draft),
    [saved, draft],
  );

  // Change some of the product's own fields in the version being edited.
  const update = useCallback((changes: Partial<Product>) => {
    setDraft((d) => (d ? { ...d, ...changes } : d));
    setMessage(null);
  }, []);

  // Change one colour version in the version being edited.
  const updateColorway = useCallback(
    (colorwayId: number, changes: Partial<Colorway>) => {
      setDraft((d) =>
        d
          ? {
              ...d,
              colorways: d.colorways.map((c) =>
                c.id === colorwayId ? { ...c, ...changes } : c,
              ),
            }
          : d,
      );
      setMessage(null);
    },
    [],
  );

  // Changes that are already saved on the server (photos, added or removed colours):
  // apply them to both versions, so they don't count as unsaved changes.
  const applySaved = useCallback((change: (p: Product) => Product) => {
    setSaved((s) => (s ? change(s) : s));
    setDraft((d) => (d ? change(d) : d));
  }, []);

  // Save the edited product. The server checks it (e.g. a product can't be published
  // without a price and a photo) and sends back what it stored.
  const save = useCallback(async () => {
    if (!draft || saving) return;
    setSaving(true);
    setMessage(null);
    setFieldErrors({});
    try {
      const result = await api<Product>(`/products/${draft.id}/`, {
        method: "PATCH",
        body: {
          name: draft.name,
          slug: draft.slug,
          description: draft.description,
          price_usd: draft.price_usd || "0",
          status: draft.status,
          sizes: draft.sizes,
          size_chart: draft.size_chart,
          colorways: draft.colorways.map((c) => ({
            id: c.id,
            name: c.name,
            swatch: c.swatch,
            background: c.background,
            stock: c.stock,
          })),
        },
      });
      setSaved(result);
      setDraft(result);
      setMessage({ kind: "ok", text: "Saved" });
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fields);
        setMessage({ kind: "error", text: err.message });
      } else {
        setMessage({
          kind: "error",
          text: "Couldn't reach the server. Try again.",
        });
      }
    } finally {
      setSaving(false);
    }
  }, [draft, saving]);

  // Ctrl/Cmd + S saves, like in any editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  // Warn before closing the tab or reloading with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Delete the whole product, then go back to the list (its button asks first).
  async function deleteProduct() {
    if (!draft) return;
    await api(`/products/${draft.id}/`, { method: "DELETE" });
    navigate("/admin/products");
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-5xl">
        <p className="text-[#b03a2e]">{loadError}</p>
        <Link to="/admin/products" className="mt-3 inline-block underline">
          Back to products
        </Link>
      </div>
    );
  }
  if (!draft || !saved) return <p className="text-slate">Loading…</p>;

  const colorway =
    draft.colorways[Math.min(colourIndex, draft.colorways.length - 1)];

  return (
    <div className="mx-auto max-w-6xl">
      {/* Top bar: back link, name and status, and the Save button. It stays at the top
          of the screen while scrolling, so Save is always in reach. */}
      <div className="sticky top-[65px] z-10 -mx-4 mb-6 flex flex-wrap items-center gap-3 border-b border-mist bg-paper/95 px-4 py-3 sm:-mx-8 sm:px-8 lg:top-0">
        <Link
          to="/admin/products"
          className="text-sm text-slate hover:text-ink"
        >
          ← Products
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">
          {draft.name || "Untitled"}
        </h1>
        <StatusBadge status={saved.status} />
        <span
          role="status"
          className={`text-sm ${message?.kind === "error" ? "text-[#b03a2e]" : "text-slate"}`}
        >
          {message?.text ?? (dirty ? "Unsaved changes" : "")}
        </span>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="admin-btn"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        {/* Main column. */}
        <div className="flex min-w-0 flex-col gap-6">
          <DetailsCard product={draft} errors={fieldErrors} onChange={update} />

          <section className="admin-card">
            <h2 className="text-lg font-semibold">Colours & photos</h2>
            <p className="mt-1 text-sm text-slate">
              Each colour has its own photos and stock. The first photo is the
              one shown first in the shop; drag photos to change the order.
            </p>
            <ColourTabs
              product={draft}
              activeId={colorway.id}
              onPick={(index) => setColourIndex(index)}
              onAdded={(added) => {
                applySaved((p) => ({
                  ...p,
                  colorways: [...p.colorways, added],
                }));
                setColourIndex(draft.colorways.length);
              }}
            />
            <ColourEditor
              key={colorway.id}
              colorway={colorway}
              canDelete={draft.colorways.length > 1}
              onChange={(changes) => updateColorway(colorway.id, changes)}
              onPhotosChanged={(images) =>
                applySaved((p) => ({
                  ...p,
                  colorways: p.colorways.map((c) =>
                    c.id === colorway.id ? { ...c, images } : c,
                  ),
                }))
              }
              onDeleted={() => {
                applySaved((p) => ({
                  ...p,
                  colorways: p.colorways.filter((c) => c.id !== colorway.id),
                }));
                setColourIndex(0);
              }}
            />
          </section>

          <SizesAndStockCard
            product={draft}
            error={fieldErrors.sizes}
            onChange={update}
            onStock={(colorwayId, stock) =>
              updateColorway(colorwayId, { stock })
            }
          />

          <SizeChartCard product={draft} onChange={update} />
        </div>

        {/* Side column: status, web address, dates and deleting. */}
        <aside className="flex flex-col gap-6">
          <StatusCard
            status={draft.status}
            error={fieldErrors.status}
            onChange={(status) => update({ status })}
          />

          <section className="admin-card">
            <label className="block">
              <span className="admin-label mb-1.5">Shop address</span>
              <div className="flex items-center gap-1 text-sm">
                <span className="text-slate">/product/</span>
                <input
                  className="admin-input"
                  value={draft.slug}
                  onChange={(e) =>
                    update({
                      slug: e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]+/g, "-"),
                    })
                  }
                  aria-invalid={!!fieldErrors.slug}
                />
              </div>
            </label>
            {fieldErrors.slug && (
              <p className="mt-1 text-sm text-[#b03a2e]">{fieldErrors.slug}</p>
            )}
            <p className="mt-4 text-xs text-slate">
              Created {formatDate(saved.created_at)} · Updated{" "}
              {formatDate(saved.updated_at)}
            </p>
          </section>

          <section className="admin-card">
            <h2 className="font-semibold">Delete product</h2>
            <p className="mt-1 text-sm text-slate">
              Removes it and all its photos for good. To just hide it from the
              shop, archive it instead.
            </p>
            <DeleteButton
              title={`Delete “${draft.name}”?`}
              text="All its colours, photos and stock go too. This can't be undone."
              onDelete={deleteProduct}
              className="admin-btn-danger mt-3"
            >
              Delete product
            </DeleteButton>
          </section>
        </aside>
      </div>
    </div>
  );
}

// DETAILS: name, description and price.
function DetailsCard({
  product,
  errors,
  onChange,
}: {
  product: Product;
  errors: Record<string, string>;
  onChange: (changes: Partial<Product>) => void;
}) {
  return (
    <section className="admin-card flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Details</h2>
      <label className="block">
        <span className="admin-label mb-1.5">Name</span>
        <input
          className="admin-input"
          value={product.name}
          maxLength={120}
          onChange={(e) => onChange({ name: e.target.value })}
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <span className="mt-1 block text-sm text-[#b03a2e]">
            {errors.name}
          </span>
        )}
      </label>
      <label className="block">
        <span className="admin-label mb-1.5">Description</span>
        <textarea
          className="admin-input min-h-28"
          value={product.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
      </label>
      <label className="block max-w-56">
        <span className="admin-label mb-1.5">Price (USD)</span>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate">
            $
          </span>
          <input
            className="admin-input pl-7"
            inputMode="decimal"
            value={product.price_usd}
            // Only digits and one decimal point, with at most two decimals (cents).
            onChange={(e) => {
              const value = e.target.value.replace(/[^0-9.]/g, "");
              if (/^\d*(\.\d{0,2})?$/.test(value))
                onChange({ price_usd: value });
            }}
            aria-invalid={!!errors.price_usd}
          />
        </div>
        {errors.price_usd && (
          <span className="mt-1 block text-sm text-[#b03a2e]">
            {errors.price_usd}
          </span>
        )}
        <span className="mt-1 block text-xs text-slate">
          Shoppers will see it converted to their own currency.
        </span>
      </label>
    </section>
  );
}

// STATUS: draft (hidden), published (on sale) or archived (taken off the shop).
function StatusCard({
  status,
  error,
  onChange,
}: {
  status: ProductStatus;
  error?: string;
  onChange: (status: ProductStatus) => void;
}) {
  const options: { value: ProductStatus; label: string; hint: string }[] = [
    {
      value: "draft",
      label: "Draft",
      hint: "Hidden from the shop while you prepare it.",
    },
    { value: "published", label: "Published", hint: "On sale in the shop." },
    {
      value: "archived",
      label: "Archived",
      hint: "Taken off the shop, kept for records.",
    },
  ];
  return (
    <section className="admin-card">
      <fieldset>
        <legend className="admin-label mb-2">Status</legend>
        <div className="flex flex-col gap-2">
          {options.map((o) => (
            <label
              key={o.value}
              className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${
                status === o.value
                  ? "border-ink"
                  : "border-mist hover:border-[#cfd6de]"
              }`}
            >
              <input
                type="radio"
                name="status"
                value={o.value}
                checked={status === o.value}
                onChange={() => onChange(o.value)}
                className="mt-1 accent-[var(--color-ink)]"
              />
              <span>
                <span className="block text-sm font-medium">{o.label}</span>
                <span className="block text-xs text-slate">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p className="mt-2 text-sm text-[#b03a2e]">{error}</p>}
      <p className="mt-3 text-xs text-slate">
        Changes apply when you press Save.
      </p>
    </section>
  );
}

// COLOUR TABS: one tab per colour, plus a button to add a new colour (saved at once).
function ColourTabs({
  product,
  activeId,
  onPick,
  onAdded,
}: {
  product: Product;
  activeId: number;
  onPick: (index: number) => void;
  onAdded: (colorway: Colorway) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function addColour() {
    setBusy(true);
    try {
      const added = await api<Colorway>(`/products/${product.id}/colorways/`, {
        method: "POST",
        body: { name: "New colour" },
      });
      onAdded(added);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Colours"
      className="mt-4 flex flex-wrap gap-2"
    >
      {product.colorways.map((c, index) => (
        <button
          key={c.id}
          type="button"
          role="tab"
          aria-selected={c.id === activeId}
          onClick={() => onPick(index)}
          className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
            c.id === activeId
              ? "border-ink"
              : "border-mist hover:border-[#cfd6de]"
          }`}
        >
          <span
            className="size-3.5 rounded-full border border-black/10"
            style={{ background: c.swatch }}
          />
          {c.name || "Unnamed"}
        </button>
      ))}
      <button
        type="button"
        onClick={addColour}
        disabled={busy}
        className="rounded-full border border-dashed border-[#cfd6de] px-3 py-1.5 text-sm hover:border-ink"
      >
        + Add colour
      </button>
    </div>
  );
}

// ONE COLOUR: its name and colours, and its photos (upload, describe, reorder, delete).
function ColourEditor({
  colorway,
  canDelete,
  onChange,
  onPhotosChanged,
  onDeleted,
}: {
  colorway: Colorway;
  canDelete: boolean;
  onChange: (changes: Partial<Colorway>) => void;
  onPhotosChanged: (images: Photo[]) => void;
  onDeleted: () => void;
}) {
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(0); // how many photos are uploading
  const [photoError, setPhotoError] = useState("");
  const [dragFrom, setDragFrom] = useState<number | null>(null); // photo being dragged
  const [dropping, setDropping] = useState(false); // files dragged over the area

  // Upload photos chosen with the button or dropped onto the photo area.
  async function upload(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setPhotoError("");
    setUploading(list.length);
    const form = new FormData();
    list.forEach((file) => form.append("photos", file));
    try {
      const added = await api<Photo[]>(`/colorways/${colorway.id}/photos/`, {
        method: "POST",
        body: form,
      });
      onPhotosChanged([...colorway.images, ...added]);
    } catch (err) {
      setPhotoError(
        err instanceof ApiError ? err.message : "Upload failed. Try again.",
      );
    } finally {
      setUploading(0);
    }
  }

  // Save a photo's description when the owner leaves the description box.
  async function saveAlt(photo: Photo, alt: string) {
    if (alt === photo.alt) return;
    const updated = await api<Photo>(`/photos/${photo.id}/`, {
      method: "PATCH",
      body: { alt },
    });
    onPhotosChanged(
      colorway.images.map((p) => (p.id === photo.id ? updated : p)),
    );
  }

  // Delete a photo (its button asks first).
  async function deletePhoto(photo: Photo) {
    await api(`/photos/${photo.id}/`, { method: "DELETE" });
    onPhotosChanged(colorway.images.filter((p) => p.id !== photo.id));
  }

  // Move a photo to a new place in the order and save the new order.
  async function move(from: number, to: number) {
    if (from === to) return;
    const order = [...colorway.images];
    const [photo] = order.splice(from, 1);
    order.splice(to, 0, photo);
    onPhotosChanged(order); // show the new order straight away
    const stored = await api<Photo[]>(
      `/colorways/${colorway.id}/photos/order/`,
      {
        method: "POST",
        body: { order: order.map((p) => p.id) },
      },
    );
    onPhotosChanged(stored);
  }

  // Delete this colour with its photos and stock (its button asks first).
  async function deleteColour() {
    await api(`/colorways/${colorway.id}/`, { method: "DELETE" });
    onDeleted();
  }

  return (
    <div className="mt-4 border-t border-mist pt-4">
      {/* Colour name, dot colour and shop background colour. */}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
        <label className="block">
          <span className="admin-label mb-1.5">Colour name</span>
          <input
            className="admin-input"
            value={colorway.name}
            maxLength={60}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </label>
        <ColourField
          label="Dot colour"
          value={colorway.swatch}
          onChange={(swatch) => onChange({ swatch })}
        />
        <ColourField
          label="Shop background"
          value={colorway.background}
          onChange={(background) => onChange({ background })}
        />
      </div>

      {/* The photos, in order. Files can also be dropped anywhere on this area. */}
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDropping(true);
          }
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e: DragEvent) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            setDropping(false);
            upload(e.dataTransfer.files);
          }
        }}
        className={`mt-5 rounded-xl p-1 transition-colors ${dropping ? "bg-mist" : ""}`}
      >
        <span className="admin-label mb-2">Photos</span>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {colorway.images.map((photo, index) => (
            <li
              key={photo.id}
              draggable
              onDragStart={() => setDragFrom(index)}
              onDragOver={(e) => dragFrom !== null && e.preventDefault()}
              onDrop={(e) => {
                if (dragFrom === null) return;
                e.preventDefault();
                e.stopPropagation();
                move(dragFrom, index);
                setDragFrom(null);
              }}
              onDragEnd={() => setDragFrom(null)}
              className={`group relative ${dragFrom === index ? "opacity-40" : ""}`}
            >
              {/* The photo; "Main" marks the first one. Drag it to reorder. */}
              <div className="relative aspect-[4/5] cursor-grab overflow-hidden rounded-lg bg-mist">
                {photo.small && (
                  <img
                    src={photo.small}
                    alt={photo.alt}
                    className="size-full object-cover"
                  />
                )}
                {index === 0 && (
                  <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 font-mono text-[0.6875rem] uppercase">
                    Main
                  </span>
                )}
                <DeleteButton
                  title="Delete this photo?"
                  text="This can't be undone."
                  onDelete={() => deletePhoto(photo)}
                  label={`Delete photo ${index + 1}`}
                  className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-white text-sm opacity-0 shadow group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                >
                  ✕
                </DeleteButton>
              </div>
              {/* Description for screen readers and search engines (saved on leaving
                  the box). Keyed by the stored text so it refreshes after saving. */}
              <input
                key={photo.alt}
                defaultValue={photo.alt}
                onBlur={(e) => saveAlt(photo, e.target.value.trim())}
                placeholder="Describe the photo"
                aria-label={`Description of photo ${index + 1}`}
                maxLength={200}
                className="admin-input mt-1.5 py-1.5 text-xs"
              />
            </li>
          ))}

          {/* The "add photos" tile: opens the file picker. */}
          <li>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={uploading > 0}
              className="grid aspect-[4/5] w-full place-items-center rounded-lg border border-dashed border-[#cfd6de] text-center text-sm text-slate hover:border-ink hover:text-ink"
            >
              {uploading > 0 ? (
                `Uploading ${uploading} photo${uploading > 1 ? "s" : ""}…`
              ) : (
                <span>
                  + Add photos
                  <span className="mt-1 block text-xs">or drop them here</span>
                </span>
              )}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) upload(e.target.files);
                e.target.value = "";
              }}
            />
          </li>
        </ul>
        {photoError && (
          <p className="mt-2 text-sm text-[#b03a2e]">{photoError}</p>
        )}
      </div>

      {canDelete && (
        <DeleteButton
          title={`Delete the colour “${colorway.name}”?`}
          text="Its photos and stock go too. This can't be undone."
          onDelete={deleteColour}
          className="admin-btn-danger mt-5"
        >
          Delete this colour
        </DeleteButton>
      )}
    </div>
  );
}

// A colour picker with its "#rrggbb" code beside it.
function ColourField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="admin-label mb-1.5">{label}</span>
      <span className="flex items-center gap-2 rounded-[10px] border border-[#cfd6de] bg-white px-2 py-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <span className="font-mono text-sm">{value}</span>
      </span>
    </label>
  );
}

// SIZES & STOCK: the sizes the product comes in, and a table of how many are left of
// each colour in each size.
function SizesAndStockCard({
  product,
  error,
  onChange,
  onStock,
}: {
  product: Product;
  error?: string;
  onChange: (changes: Partial<Product>) => void;
  onStock: (colorwayId: number, stock: Record<string, number>) => void;
}) {
  const [newSize, setNewSize] = useState("");
  const sizes = product.sizes;
  // One-size products keep their stock under an empty size name.
  const rows = sizes.length ? sizes : [""];

  // Change the size list, keeping the size chart's columns in step with it.
  function setSizes(next: string[]) {
    const chart = product.size_chart.map((row) => ({
      ...row,
      values: next.map((size) => {
        const old = sizes.indexOf(size);
        return old >= 0 ? (row.values[old] ?? "") : "";
      }),
    }));
    onChange({ sizes: next, size_chart: chart });
  }

  // Add the size typed in the box (if it isn't already listed).
  function addSize() {
    const size = newSize.trim();
    if (size && !sizes.includes(size)) setSizes([...sizes, size]);
    setNewSize("");
  }

  return (
    <section className="admin-card">
      <h2 className="text-lg font-semibold">Sizes & stock</h2>

      {/* The sizes as removable chips, a box to add one, and ready-made lists. */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {sizes.map((size) => (
          <span
            key={size}
            className="flex items-center gap-1 rounded-full border border-mist py-1 pr-1.5 pl-3 font-mono text-sm"
          >
            {size}
            <button
              type="button"
              onClick={() => setSizes(sizes.filter((s) => s !== size))}
              aria-label={`Remove size ${size}`}
              className="grid size-5 place-items-center rounded-full text-xs hover:bg-mist"
            >
              ✕
            </button>
          </span>
        ))}
        {!sizes.length && <span className="text-sm text-slate">One size</span>}
        <input
          value={newSize}
          onChange={(e) => setNewSize(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addSize();
            }
          }}
          onBlur={addSize}
          placeholder="Add size"
          aria-label="Add a size"
          maxLength={20}
          className="admin-input w-28 py-1.5 text-sm"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SIZE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => setSizes(preset.sizes)}
            className="text-xs text-slate underline-offset-4 hover:text-ink hover:underline"
          >
            Use {preset.label}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-sm text-[#b03a2e]">{error}</p>}

      {/* Stock table: one row per size, one column per colour. */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="admin-label py-2 pr-4 text-left">Size</th>
              {product.colorways.map((c) => (
                <th key={c.id} className="admin-label py-2 pr-4 text-left">
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((size) => (
              <tr key={size} className="border-t border-mist">
                <td className="py-2 pr-4 font-mono">{size || "One size"}</td>
                {product.colorways.map((c) => {
                  const count = c.stock[size] ?? 0;
                  return (
                    <td key={c.id} className="py-2 pr-4">
                      <input
                        type="number"
                        min={0}
                        value={count}
                        onChange={(e) =>
                          onStock(c.id, {
                            ...c.stock,
                            [size]: Math.max(
                              0,
                              Math.floor(Number(e.target.value) || 0),
                            ),
                          })
                        }
                        aria-label={`Stock of ${c.name}${size ? ` in ${size}` : ""}`}
                        className={`admin-input w-20 py-1.5 ${
                          count === 0
                            ? "text-[#b03a2e]"
                            : count <= LOW_STOCK
                              ? "text-[#9a6400]"
                              : ""
                        }`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate">
          0 shows the size as sold out in the shop. New sizes start at 0 when
          saved.
        </p>
      </div>
    </section>
  );
}

// SIZE CHART: rows of measurements (e.g. "Chest"), with one value per size.
function SizeChartCard({
  product,
  onChange,
}: {
  product: Product;
  onChange: (changes: Partial<Product>) => void;
}) {
  const rows = product.size_chart;
  const sizes = product.sizes;

  // Change one row's label or one of its values.
  function setRow(index: number, changes: Partial<(typeof rows)[number]>) {
    onChange({
      size_chart: rows.map((r, i) => (i === index ? { ...r, ...changes } : r)),
    });
  }

  return (
    <section className="admin-card">
      <h2 className="text-lg font-semibold">Size chart</h2>
      <p className="mt-1 text-sm text-slate">
        Optional. Shown to shoppers from the product page. Leave empty to hide
        it.
      </p>
      {!sizes.length ? (
        <p className="mt-4 text-sm text-slate">
          Add sizes first to build a size chart.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr>
                <th className="admin-label py-2 pr-3 text-left">Measurement</th>
                {sizes.map((size) => (
                  <th key={size} className="admin-label py-2 pr-3 text-left">
                    {size}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-mist">
                  <td className="py-2 pr-3">
                    <input
                      value={row.label}
                      onChange={(e) => setRow(index, { label: e.target.value })}
                      placeholder="e.g. Chest"
                      aria-label={`Measurement ${index + 1} name`}
                      className="admin-input w-40 py-1.5"
                    />
                  </td>
                  {sizes.map((size, column) => (
                    <td key={size} className="py-2 pr-3">
                      <input
                        value={row.values[column] ?? ""}
                        onChange={(e) => {
                          const values = sizes.map(
                            (_, i) => row.values[i] ?? "",
                          );
                          values[column] = e.target.value;
                          setRow(index, { values });
                        }}
                        aria-label={`${row.label || "Measurement"} for ${size}`}
                        className="admin-input w-24 py-1.5"
                      />
                    </td>
                  ))}
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          size_chart: rows.filter((_, i) => i !== index),
                        })
                      }
                      aria-label={`Remove measurement ${index + 1}`}
                      className="grid size-8 place-items-center rounded-full hover:bg-mist"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            onClick={() =>
              onChange({
                size_chart: [
                  ...rows,
                  { label: "", values: sizes.map(() => "") },
                ],
              })
            }
            className="admin-btn-quiet mt-3"
          >
            + Add measurement
          </button>
        </div>
      )}
    </section>
  );
}
