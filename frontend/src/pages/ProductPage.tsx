// ProductPage: one product, with the page turned to the chosen colour.
// The studio campaign photos show the piece from different angles:
// - Computers with a mouse: the pictures are stacked so you scroll down through them;
//   thumbnails sit bottom-left, and the details card and add-to-cart bar bottom-right.
// - Phones and tablets (touch screens): the pictures sit side by side and you swipe
//   left and right through them, with dots showing which one you're on. The details
//   card follows below, and add-to-cart stays pinned to the bottom of the screen.
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { SizeChart } from "../components/SizeChart";
import {
  findProduct,
  photoSrcSet,
  useCatalog,
  type Product,
  type ProductImage,
  type Size,
} from "../data/products";
import { usePrice } from "../store/currency";
import { SCROLL_SHOP_QUERY, useMediaQuery } from "../lib/useMediaQuery";
import { useCart } from "../store/cart";
import { useUi } from "../store/ui";

export function ProductPage() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { status, products, load } = useCatalog();
  const product = findProduct(products, slug);

  // The catalogue is still loading: wait a moment (usually already loaded).
  if (status === "loading")
    return <main aria-busy="true" className="min-h-dvh" />;
  // The catalogue couldn't load: offer to try again.
  if (status === "error") {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <div>
          <p>This page couldn&apos;t load. Check your connection.</p>
          <button
            type="button"
            onClick={load}
            className="mt-4 underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  // Product not found (bad link, or no longer on sale): say so and point back to
  // the shop.
  if (!product) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <div>
          <h1 className="text-3xl font-bold [font-stretch:115%]">
            This product isn't available
          </h1>
          <Link
            to="/shop"
            className="mt-4 inline-block underline underline-offset-4"
          >
            Back to the shop
          </Link>
        </div>
      </main>
    );
  }

  // The colour comes from the address (?color=12); fall back to the first one.
  const colorway =
    product.colorways.find((c) => c.id === searchParams.get("color")) ??
    product.colorways[0];

  // Keying by product + colour resets the size choice and scroll tracking on change.
  return (
    <ProductView
      key={`${product.slug}-${colorway.id}`}
      product={product}
      colorwayId={colorway.id}
      onPickColour={(id) => setSearchParams({ color: id }, { replace: true })}
    />
  );
}

interface ViewProps {
  product: Product;
  colorwayId: string;
  onPickColour: (id: string) => void;
}

// The actual product layout, for one product in one colour.
function ProductView({ product, colorwayId, onPickColour }: ViewProps) {
  const colorway = product.colorways.find((c) => c.id === colorwayId)!;
  const setBackground = useUi((s) => s.setBackground);
  const setCartOpen = useUi((s) => s.setCartOpen);
  const addToCart = useCart((s) => s.add);
  const formatPrice = usePrice();

  // Start on the first size that isn't sold out.
  const firstAvailable =
    product.sizes.find((s) => !colorway.soldOutSizes.includes(s)) ?? null;
  const [pickedSize, setSize] = useState<Size | null>(firstAvailable);
  // The picked size, unless it sold out (or was removed) while the page was open.
  const size =
    pickedSize !== null &&
    product.sizes.includes(pickedSize) &&
    !colorway.soldOutSizes.includes(pickedSize)
      ? pickedSize
      : firstAvailable;
  const [chartOpen, setChartOpen] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const imageRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Touch screens (phones, tablets) get the left-right swipe gallery instead of the
  // stacked pictures; the same check the shop page uses.
  const touchLayout = useMediaQuery(SCROLL_SHOP_QUERY);

  // Sold out entirely: every size is sold out, or (for one-size products) the single
  // stock count, kept under the size name "", is at zero.
  const soldOut =
    product.sizes.length > 0
      ? firstAvailable === null
      : colorway.soldOutSizes.includes("");

  // Turn the page this colour while the product is shown.
  useEffect(() => {
    setBackground(colorway.background);
  }, [colorway.background, setBackground]);

  // Start each product at the top of the page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Watch which picture is in the middle of the screen, to highlight its thumbnail.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting)
            setActiveImage(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    imageRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
    // Again if the owner changes the photos while the page is open.
  }, [colorway.images]);

  // Scroll smoothly to a picture when its thumbnail is clicked.
  function showImage(index: number) {
    imageRefs.current[index]?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }

  // Put the chosen item in the cart and open the cart so the customer sees it.
  function handleAdd() {
    addToCart({ slug: product.slug, colorwayId: colorway.id, size });
    setCartOpen(true);
  }

  return (
    <main className="relative pb-24 lg:pb-0">
      {touchLayout ? (
        // Phones and tablets: swipe left and right through the pictures.
        <SwipeGallery
          images={colorway.images}
          altFor={(index) =>
            `${product.name} in ${colorway.name}, picture ${index + 1} of ${colorway.images.length}`
          }
        />
      ) : (
        <>
          {/* The stacked pictures, one screen-height each, centred on the page.
          On wide screens each picture is limited in width so it stays clear of the
          details card: the card plus its gaps takes 428px on the right, so the picture
          may use the page width minus that amount on both sides (at most 520px, and
          never smaller than 220px). */}
          <div className="flex flex-col items-center pt-[calc(5rem+var(--announce-h))] lg:pt-0">
            {colorway.images.map((image, index) => (
              <div
                key={image.large}
                ref={(el) => {
                  imageRefs.current[index] = el;
                }}
                data-index={index}
                className="flex min-h-[60dvh] w-full items-center justify-center px-6 lg:min-h-dvh"
              >
                {/* The photo, with soft corners and a shadow like a print. Its height
                    is set (and the width follows from the 4:5 shape), so the page
                    doesn't jump while photos download. */}
                <img
                  src={image.large}
                  srcSet={photoSrcSet(image)}
                  sizes="(min-width: 1024px) 52vh, 46vh"
                  alt={
                    image.alt ||
                    `${product.name} in ${colorway.name}, picture ${index + 1} of ${colorway.images.length}`
                  }
                  // The first photo is the one people see first; the rest can wait.
                  loading={index === 0 ? "eager" : "lazy"}
                  fetchPriority={index === 0 ? "high" : "auto"}
                  decoding="async"
                  className="aspect-[4/5] h-[58dvh] w-auto max-w-full rounded-[14px] object-cover shadow-2xl lg:h-[64dvh] lg:max-w-[max(220px,min(520px,calc(100vw-856px)))]"
                />
              </div>
            ))}
          </div>

          {/* Thumbnails: fixed bottom-left on wide screens. */}
          <div className="glass fixed bottom-6 left-6 z-10 hidden gap-1 rounded-xl p-1.5 lg:flex">
            {colorway.images.map((image, index) => (
              <button
                key={image.large}
                type="button"
                onClick={() => showImage(index)}
                aria-label={`Show picture ${index + 1}`}
                aria-current={activeImage === index}
                className={`aspect-[4/5] w-13 rounded-lg border p-0.5 transition-colors ${
                  activeImage === index
                    ? "border-current bg-white/20"
                    : "border-transparent"
                }`}
              >
                {/* The small copy of the photo, cropped to fill the thumbnail. */}
                <img
                  src={image.small}
                  alt=""
                  className="size-full rounded-md object-cover"
                />
              </button>
            ))}
          </div>
        </>
      )}

      {/* Details card and add-to-cart: fixed bottom-right on wide screens,
          and in the normal page flow (after the pictures) on phones. */}
      <aside className="z-10 px-4 pb-6 lg:fixed lg:right-6 lg:bottom-6 lg:w-[380px] lg:px-0 lg:pb-0">
        <div className="glass rounded-2xl p-5">
          {/* Name and description. */}
          <h1 className="text-[1.75rem] leading-tight font-bold uppercase [font-stretch:118%]">
            {product.name}
          </h1>
          <p className="mt-1.5 max-w-[60ch] text-[0.9375rem] leading-snug opacity-90">
            {product.description}
          </p>

          <hr className="my-5 border-current/30" />

          {/* Colour choice: the label shows the chosen colour's name. */}
          <fieldset>
            <legend className="font-mono text-[0.9375rem] uppercase">
              Colour&nbsp;&nbsp;[&nbsp;{colorway.name}&nbsp;]
            </legend>
            <div className="mt-2 flex gap-2.5">
              {product.colorways.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPickColour(c.id)}
                  aria-label={c.name}
                  aria-pressed={c.id === colorway.id}
                  className={`size-7 rounded-full border-2 ${
                    c.id === colorway.id ? "border-current" : "border-white/40"
                  }`}
                  style={{ background: c.swatch }}
                />
              ))}
            </div>
          </fieldset>

          {/* Size choice: sold-out sizes are crossed out and can't be picked. */}
          {product.sizes.length > 0 && (
            <fieldset className="mt-5">
              <legend className="font-mono text-[0.9375rem] uppercase">
                Size&nbsp;&nbsp;[&nbsp;{size ?? "Sold out"}&nbsp;]
              </legend>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {product.sizes.map((s) => {
                  const out = colorway.soldOutSizes.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={out}
                      onClick={() => setSize(s)}
                      aria-pressed={size === s}
                      aria-label={out ? `${s}, sold out` : s}
                      className={`min-w-10 rounded-md border px-2 py-1 font-mono text-[0.8125rem] ${
                        size === s
                          ? "border-white bg-white text-ink"
                          : "border-current/40 hover:border-current"
                      } ${out ? "line-through opacity-45" : ""}`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <hr className="my-5 border-current/30" />

          {/* Stock status and the size chart link. */}
          <div className="flex items-center justify-between font-mono text-[0.8125rem] uppercase">
            <span className="bg-white px-2 py-0.5 text-ink">
              {soldOut ? "Sold out" : "Ready to ship"}
            </span>
            {product.sizeChart && (
              <button
                type="button"
                onClick={() => setChartOpen(true)}
                className="underline-offset-4 hover:underline"
              >
                Size chart
              </button>
            )}
          </div>
        </div>

        {/* Add to cart bar, with the price on the right. On phones it stays pinned to the
            bottom of the screen so it's always in reach while scrolling the pictures. */}
        <button
          type="button"
          onClick={handleAdd}
          disabled={soldOut}
          className="fixed inset-x-4 bottom-4 z-20 flex lg:static lg:mt-3 lg:w-full items-center justify-between rounded-2xl bg-white px-5 py-5 text-lg font-semibold text-ink uppercase shadow-lg [font-stretch:110%] hover:bg-white/90 disabled:opacity-60"
        >
          <span>{soldOut ? "Sold out" : "Add to cart"}</span>
          <span>{formatPrice(product.price)}</span>
        </button>
      </aside>

      {/* The size chart pop-up. */}
      {chartOpen && (
        <SizeChart product={product} onClose={() => setChartOpen(false)} />
      )}
    </main>
  );
}

// SwipeGallery: the phone picture viewer on the product page. The pictures sit side by
// side in a row; you swipe left and right, and each picture snaps neatly into the
// middle. It uses the phone's own sideways scrolling, which is smooth on iPhone.
// Dots underneath show which picture you're on, and tapping a dot jumps to it.
function SwipeGallery({
  images,
  altFor,
}: {
  images: ProductImage[];
  altFor: (index: number) => string;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [current, setCurrent] = useState(0);

  // While swiping, work out which picture is in the middle from how far the row has
  // scrolled (each picture is exactly one row-width wide).
  function onScroll() {
    const row = rowRef.current;
    if (!row) return;
    setCurrent(Math.round(row.scrollLeft / row.clientWidth));
  }

  // Tapping a dot glides the row to that picture.
  function showPicture(index: number) {
    const row = rowRef.current;
    row?.scrollTo({ left: index * row.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="pt-[calc(5rem+var(--announce-h))]">
      {/* The row of pictures. snap-x/snap-center make each picture settle in the
          middle; the scrollbar is hidden, and overscroll-x-contain keeps a swipe at
          the ends from moving the whole page. */}
      <div
        ref={rowRef}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((image, index) => (
          // One full-width slide per picture, centred.
          <div
            key={image.large}
            className="flex h-[62svh] w-full shrink-0 snap-center items-center justify-center px-6"
          >
            {/* The photo with soft corners, like on the computer layout. Its height
                is fixed (the width follows from the 4:5 shape), so nothing jumps while
                it downloads. The first photo gets top priority. */}
            <img
              src={image.large}
              srcSet={photoSrcSet(image)}
              sizes="88vw"
              alt={image.alt || altFor(index)}
              loading="eager"
              fetchPriority={index === 0 ? "high" : "low"}
              decoding="async"
              draggable={false}
              className="aspect-[4/5] h-full w-auto max-w-full rounded-[14px] object-cover"
            />
          </div>
        ))}
      </div>

      {/* The dots: one per picture, the current one filled in. */}
      <div className="flex justify-center gap-2 py-5">
        {images.map((image, index) => (
          <button
            key={image.large}
            type="button"
            onClick={() => showPicture(index)}
            aria-label={`Show picture ${index + 1} of ${images.length}`}
            aria-current={current === index}
            className={`size-2 rounded-full border border-current transition-colors ${
              current === index ? "bg-current" : "bg-transparent"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
