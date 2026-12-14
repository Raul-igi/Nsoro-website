// DeliveryPage: the delivery options customers choose from at checkout, at
// /admin/delivery. Each option has a name, a short detail line, a price in US
// dollars, and the countries it's offered in, and can be switched off.
//
// How countries work: a country gets the options that name it. Countries no option
// names get the "every other country" options. So, for example, "Nairobi delivery"
// for Kenya plus "Worldwide shipping" for every other country covers the world.
import { useEffect, useState } from "react";
import { api, ApiError, countryName, type ShippingOption } from "./api";
import { DeleteButton } from "./DeleteButton";

export function DeliveryPage() {
  const [options, setOptions] = useState<ShippingOption[] | null>(null);
  const [countries, setCountries] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  // Load the options, and every country code for the country pickers.
  useEffect(() => {
    api<{ options: ShippingOption[]; countries: string[] }>("/shipping/")
      .then((data) => {
        setOptions(data.options);
        setCountries(data.countries);
      })
      .catch((err) => setError(err.message));
  }, []);

  // Add a new option, switched off until it's filled in and saved.
  async function add() {
    setAdding(true);
    try {
      const created = await api<ShippingOption>("/shipping/", {
        method: "POST",
        body: {
          name: "New delivery option",
          price_usd: "0",
          countries: ["KE"],
          active: false,
          position: (options?.length ?? 0) + 1,
        },
      });
      setOptions((list) => [...(list ?? []), created]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't add it.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
          Delivery
        </h1>
        <button
          type="button"
          onClick={add}
          disabled={adding || options === null}
          className="admin-btn"
        >
          + Add delivery option
        </button>
      </div>
      <p className="mt-3 text-slate">
        Customers see the options for their country at checkout. Prices are in
        US dollars and shown in each customer&apos;s currency. A country with no
        option of its own gets the options set to &ldquo;every other
        country&rdquo;.
      </p>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}
      {options === null && !error && (
        <p className="mt-6 text-slate">Loading delivery options…</p>
      )}
      {options?.length === 0 && (
        <div className="admin-card mt-6 text-slate">
          No delivery options yet, so checkout can&apos;t take orders. Add your
          first one.
        </div>
      )}

      <ul className="mt-6 flex flex-col gap-4">
        {options?.map((option) => (
          <li key={option.id}>
            <OptionCard
              option={option}
              countries={countries}
              onSaved={(saved) =>
                setOptions((list) =>
                  list!.map((o) => (o.id === saved.id ? saved : o)),
                )
              }
              onDeleted={() =>
                setOptions((list) => list!.filter((o) => o.id !== option.id))
              }
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

// One delivery option, edited in place: change anything, then Save.
function OptionCard({
  option,
  countries,
  onSaved,
  onDeleted,
}: {
  option: ShippingOption;
  countries: string[];
  onSaved: (option: ShippingOption) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState(option);
  // "some": only the listed countries; "rest": every country with no option of its own.
  const [scope, setScope] = useState<"some" | "rest">(
    option.countries.length ? "some" : "rest",
  );
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");

  // Change one part of the draft (marks it unsaved).
  function change(patch: Partial<ShippingOption>) {
    setDraft((d) => ({ ...d, ...patch }));
    setState("idle");
  }

  const chosen = scope === "some" ? draft.countries : [];
  const unchanged =
    JSON.stringify({ ...draft, countries: chosen }) === JSON.stringify(option);
  const missingCountries = scope === "some" && draft.countries.length === 0;

  // Save the draft. Choosing "every other country" saves an empty country list.
  async function save() {
    setState("saving");
    setError("");
    try {
      const saved = await api<ShippingOption>(`/shipping/${option.id}/`, {
        method: "PATCH",
        body: { ...draft, countries: chosen },
      });
      onSaved(saved);
      setDraft(saved);
      setState("saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save.");
      setState("idle");
    }
  }

  // Remove the option for good (past orders keep their own copy of it). Its button asks
  // first, and shows the reason if it can't be deleted.
  async function remove() {
    await api(`/shipping/${option.id}/`, { method: "DELETE" });
    onDeleted();
  }

  return (
    <div className={`admin-card ${draft.active ? "" : "opacity-80"}`}>
      {/* Name, detail line and price. */}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_120px]">
        <label>
          <span className="admin-label mb-1.5">Name</span>
          <input
            className="admin-input"
            value={draft.name}
            onChange={(e) => change({ name: e.target.value })}
            maxLength={80}
          />
        </label>
        <label>
          <span className="admin-label mb-1.5">Detail</span>
          <input
            className="admin-input"
            value={draft.detail}
            onChange={(e) => change({ detail: e.target.value })}
            placeholder="e.g. 1 to 2 business days"
            maxLength={120}
          />
        </label>
        <label>
          <span className="admin-label mb-1.5">Price (USD)</span>
          <input
            className="admin-input"
            type="number"
            min="0"
            step="0.01"
            value={draft.price_usd}
            onChange={(e) => change({ price_usd: e.target.value })}
          />
        </label>
      </div>

      {/* Where it's offered: chosen countries, or every other country. */}
      <fieldset className="mt-4">
        <legend className="admin-label mb-2">Offered in</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={scope === "some"}
              onChange={() => {
                setScope("some");
                setState("idle");
              }}
              className="accent-ink"
            />
            These countries
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={scope === "rest"}
              onChange={() => {
                setScope("rest");
                setState("idle");
              }}
              className="accent-ink"
            />
            Every other country
          </label>
        </div>
        {scope === "some" && (
          <CountryPicker
            chosen={draft.countries}
            all={countries}
            onChange={(list) => change({ countries: list })}
          />
        )}
      </fieldset>

      {/* Bottom row: on/off switch, delete, save. */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-mist pt-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(e) => change({ active: e.target.checked })}
            className="size-4 accent-ink"
          />
          Offered at checkout
        </label>
        <div className="flex items-center gap-2">
          {state === "saved" && (
            <span className="text-sm text-slate">Saved</span>
          )}
          {error && <span className="text-sm text-[#b03a2e]">{error}</span>}
          <DeleteButton
            title={`Delete “${option.name}”?`}
            text="Customers can't choose it any more. Past orders keep it."
            onDelete={remove}
          >
            Delete
          </DeleteButton>
          <button
            type="button"
            onClick={save}
            disabled={unchanged || missingCountries || state === "saving"}
            title={missingCountries ? "Add at least one country" : undefined}
            className="admin-btn"
          >
            {state === "saving" ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

// The chosen countries as removable chips, plus a dropdown to add another.
function CountryPicker({
  chosen,
  all,
  onChange,
}: {
  chosen: string[];
  all: string[];
  onChange: (countries: string[]) => void;
}) {
  // Countries not yet chosen, sorted by name, for the dropdown.
  const addable = all
    .filter((code) => !chosen.includes(code))
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {chosen.map((code) => (
        <span
          key={code}
          className="inline-flex items-center gap-1.5 rounded-full bg-mist py-1 pr-1.5 pl-3 text-sm"
        >
          {countryName(code)}
          <button
            type="button"
            onClick={() => onChange(chosen.filter((c) => c !== code))}
            aria-label={`Remove ${countryName(code)}`}
            className="grid size-5 place-items-center rounded-full hover:bg-white"
          >
            ×
          </button>
        </span>
      ))}
      <select
        value=""
        onChange={(e) =>
          e.target.value && onChange([...chosen, e.target.value])
        }
        aria-label="Add a country"
        className="admin-input w-auto py-1.5 text-sm"
      >
        <option value="">+ Add a country</option>
        {addable.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}
