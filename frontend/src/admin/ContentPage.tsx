// ContentPage: the shop's words and pictures the owner can change.
// - Announcement bar: a thin message across the top of the shop, on or off.
// - Welcome page: the full-screen photo (upload a new one, or go back to the
//   built-in one), its description, the headline and the button's label.
// - Contact: the Contact page's text, email, phone, WhatsApp, Instagram and hours.
// - Policies: the shipping, returns and privacy text.
// The texts are saved together with one "Save changes" button; a new photo is saved
// as soon as it's chosen. The shop shows changes within about a minute.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type SiteContent } from "./api";

// The shop's built-in welcome photo, shown when no photo has been uploaded.
const BUILT_IN_PHOTO = "/photos/ED248529.webp";

// The texts on this page (everything except the photo and the save time).
type Texts = Omit<SiteContent, "welcome_photo_url" | "updated_at">;

export function ContentPage() {
  // What's saved on the backend, and the owner's edits on top of it.
  const [saved, setSaved] = useState<SiteContent | null>(null);
  const [draft, setDraft] = useState<Texts | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Load the content when the page opens.
  useEffect(() => {
    api<SiteContent>("/content/")
      .then((c) => {
        setSaved(c);
        setDraft(c);
      })
      .catch((err) => setError(err.message));
  }, []);

  if (!saved || !draft) {
    return (
      <div className="mx-auto max-w-3xl">
        <Title />
        <p className={`mt-6 ${error ? "text-[#b03a2e]" : "text-slate"}`}>
          {error || "Loading…"}
        </p>
      </div>
    );
  }

  // Whether any text differs from what's saved (the Save button is off until then).
  const changed = (Object.keys(draft) as (keyof Texts)[]).some(
    (key) => draft[key] !== saved[key],
  );

  // Change one or more texts in the draft (clearing their old error messages).
  function change(fields: Partial<Texts>) {
    setDraft((d) => (d ? { ...d, ...fields } : d));
    setState("idle");
    setFieldErrors((errors) => {
      const left = { ...errors };
      for (const key of Object.keys(fields)) delete left[key];
      return left;
    });
  }

  // Save every text at once. Problems are shown under the fields they belong to.
  async function save() {
    if (!draft) return;
    setState("saving");
    setError("");
    try {
      const result = await api<SiteContent>("/content/", {
        method: "PATCH",
        body: draft,
      });
      setSaved(result);
      setDraft(result);
      setFieldErrors({});
      setState("saved");
    } catch (err) {
      setState("idle");
      setError(err instanceof Error ? err.message : "Couldn't save.");
      if (err instanceof ApiError) setFieldErrors(err.fields);
    }
  }

  // A photo was uploaded or removed: keep the new photo, without touching the
  // owner's unsaved text edits.
  function photoChanged(content: SiteContent) {
    setSaved((s) =>
      s ? { ...s, welcome_photo_url: content.welcome_photo_url } : s,
    );
  }

  // The props every text field needs: its value, how to change it, and its error.
  function field(key: keyof Texts) {
    return {
      value: draft![key] as string,
      onChange: (value: string) => change({ [key]: value }),
      error: fieldErrors[key],
    };
  }

  // The Save button and its message, shown at the top and the bottom of the page.
  const saveBar = (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {state === "saved" && !changed && (
        <span className="text-sm text-slate">
          Saved. The shop shows it within a minute.
        </span>
      )}
      {error && <span className="text-sm text-[#b03a2e]">{error}</span>}
      <button
        type="button"
        onClick={save}
        disabled={!changed || state === "saving"}
        className="admin-btn"
      >
        {state === "saving" ? "Saving…" : "Save changes"}
      </button>
    </div>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Title />
        {saveBar}
      </div>

      {/* The message strip across the top of the shop. */}
      <Section
        title="Announcement bar"
        hint="A short message across the top of every shop page, e.g. free delivery or a new drop."
      >
        <label className="flex items-center gap-2 text-[0.9375rem]">
          <input
            type="checkbox"
            checked={draft.announcement_on}
            onChange={(e) => change({ announcement_on: e.target.checked })}
            className="size-4 accent-ink"
          />
          Show the announcement bar
        </label>
        <TextField
          label="Message"
          maxLength={120}
          placeholder="Free delivery in Nairobi this week"
          {...field("announcement_text")}
        />
        <TextField
          label="Link (optional)"
          maxLength={200}
          placeholder="/shop or https://…"
          hint="Where tapping the message goes: a shop page like /shop, or a full link."
          {...field("announcement_link")}
        />
      </Section>

      {/* The welcome page. */}
      <Section title="Welcome page" hint="The first screen visitors see.">
        <WelcomePhoto
          url={saved.welcome_photo_url}
          alt={draft.welcome_photo_alt}
          onChanged={photoChanged}
        />
        <TextField
          label="Photo description"
          maxLength={200}
          hint="What's in the photo, for blind visitors and search engines."
          {...field("welcome_photo_alt")}
        />
        <TextField
          label="Headline"
          maxLength={80}
          {...field("welcome_headline")}
        />
        <TextField
          label="Button label"
          maxLength={30}
          {...field("welcome_button")}
        />
      </Section>

      {/* The Contact page. Empty fields are left off the page. */}
      <Section
        title="Contact"
        hint="Shown on the Contact page. Leave a field empty to hide it."
      >
        <TextArea
          label="Text at the top"
          rows={3}
          {...field("contact_intro")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Email"
            type="email"
            maxLength={254}
            {...field("contact_email")}
          />
          <TextField
            label="Phone"
            type="tel"
            maxLength={30}
            {...field("contact_phone")}
          />
          <TextField
            label="WhatsApp number"
            type="tel"
            maxLength={30}
            placeholder="+254 712 345 678"
            hint="With the country code."
            {...field("contact_whatsapp")}
          />
          <TextField
            label="Instagram username"
            maxLength={60}
            placeholder="nsorohq"
            hint="Also used for the Instagram link in the menu."
            {...field("instagram")}
          />
        </div>
        <TextField
          label="Opening hours"
          maxLength={120}
          placeholder="Mon to Fri, 9am to 5pm"
          {...field("contact_hours")}
        />
      </Section>

      {/* The Policies page. */}
      <Section
        title="Policies"
        hint="Shown on the Policies page. Leave a blank line between paragraphs."
      >
        <TextArea label="Shipping" rows={4} {...field("shipping_policy")} />
        <TextArea label="Returns" rows={4} {...field("returns_policy")} />
        <TextArea label="Privacy" rows={4} {...field("privacy_policy")} />
      </Section>

      {saveBar}
    </div>
  );
}

// The page title.
function Title() {
  return (
    <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
      Site content
    </h1>
  );
}

// One white card: a heading, a line explaining it, then its fields.
function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="admin-card flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-0.5 text-sm text-slate">{hint}</p>
      </div>
      {children}
    </section>
  );
}

// A one-line text box with its label above, an optional hint, and its error (with a
// red border) when the backend refused it.
function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  type = "text",
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  type?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="admin-label mb-1.5">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className="admin-input"
      />
      {error ? (
        <span className="mt-1 block text-sm text-[#b03a2e]">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-slate">{hint}</span>
      )}
    </label>
  );
}

// A multi-line text box, laid out like TextField.
function TextArea({
  label,
  value,
  onChange,
  error,
  rows,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  rows: number;
}) {
  return (
    <label className="block">
      <span className="admin-label mb-1.5">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        aria-invalid={error ? true : undefined}
        className="admin-input resize-y"
      />
      {error && (
        <span className="mt-1 block text-sm text-[#b03a2e]">{error}</span>
      )}
    </label>
  );
}

// The welcome photo: a preview, a button to upload a new one, and (when one was
// uploaded) a button to go back to the shop's built-in photo. Saved straight away.
function WelcomePhoto({
  url,
  alt,
  onChanged,
}: {
  url: string | null;
  alt: string;
  onChanged: (content: SiteContent) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Upload the chosen photo; the backend makes the web-sized copies.
  async function upload(file: File) {
    setBusy(true);
    setError("");
    const form = new FormData();
    form.append("photo", file);
    try {
      onChanged(
        await api<SiteContent>("/content/welcome-photo/", {
          method: "POST",
          body: form,
        }),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't upload the photo.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Remove the uploaded photo, so the shop uses its built-in one again.
  async function useBuiltIn() {
    setBusy(true);
    setError("");
    try {
      onChanged(
        await api<SiteContent>("/content/welcome-photo/", { method: "DELETE" }),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't remove the photo.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <span className="admin-label mb-1.5">Photo</span>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <img
          src={url ?? BUILT_IN_PHOTO}
          alt={alt}
          className="aspect-[16/10] w-full rounded-lg border border-mist object-cover sm:w-72"
        />
        <div className="flex flex-col items-start gap-2">
          <p className="text-xs text-slate">
            {url ? "Your uploaded photo." : "The shop's built-in photo."} A wide
            photo works best (at least 1800px across). JPG, PNG or WebP.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
              className="admin-btn-quiet"
            >
              {busy ? "Saving…" : "Upload a new photo"}
            </button>
            {url && (
              <button
                type="button"
                onClick={useBuiltIn}
                disabled={busy}
                className="admin-btn-quiet"
              >
                Use the built-in photo
              </button>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-[#b03a2e]">{error}</p>}
    </div>
  );
}
