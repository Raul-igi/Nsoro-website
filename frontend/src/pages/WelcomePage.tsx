// WelcomePage: the first thing visitors see. One full-screen campaign photo, the
// campaign headline across the lower part, and a button that leads into the shop
// (the endless photo gallery). Inspired by Media/Inspo pictures/update 1.
// The photo, its description, the headline and the button's label are set by the
// owner in the admin portal (Site content page).
import { Link } from "react-router";
import { useContent, useShopContent } from "../store/content";

// The shop's built-in welcome photo (from Media/NSORO 2.0, saved in public/photos in
// two widths) and its description, used until the owner uploads their own, and if the
// content can't be loaded. index.html preloads whichever photo applies, using the
// same widths, so keep the two in step.
const BUILT_IN = {
  large: "/photos/ED248529.webp", // 1280px wide
  xl: "/photos/ED248529-xl.webp", // 1800px wide
};
const BUILT_IN_ALT =
  "Model in the Nsoro black quilted set on a leather sofa beside a red lamp";

export function WelcomePage() {
  const content = useShopContent();
  const failed = useContent((s) => s.status === "error");
  const welcome = content?.welcome;
  // Until the content arrives (a moment, usually before the page's code), the page
  // stays near-black; then the photo appears. If it can't load, the built-in photo
  // and a plain "Discover" button are shown, so the page always works.
  const photo = welcome
    ? (welcome.photo ?? BUILT_IN)
    : failed
      ? BUILT_IN
      : null;
  const alt = welcome ? welcome.alt : BUILT_IN_ALT;

  return (
    <main className="relative h-dvh min-h-[560px] w-full overflow-hidden bg-ink text-white">
      {/* The photo fills the whole screen. It's cropped to fit; the focus point keeps
          the middle of the picture in view on wide and narrow screens. */}
      {photo && (
        <img
          // Two sizes: 1280px wide for phones and small screens, 1800px for large ones.
          src={photo.xl}
          srcSet={`${photo.large} 1280w, ${photo.xl} 1800w`}
          sizes="100vw"
          alt={alt}
          // The most important picture on the page: download it before anything else.
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover object-[38%_62%]"
        />
      )}

      {/* A soft dark fade at the top (behind the header) and the bottom (behind the
          headline), so white text stays readable on any part of the photo. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.35)_0%,transparent_22%,transparent_52%,rgb(0_0_0/0.55)_100%)]"
      />

      {/* Headline and button, centred near the bottom of the screen. */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-5 pb-14 text-center sm:pb-16">
        {/* The headline in the Pinyon Script handwriting font. Script letters look
            small next to block capitals, so it is set larger, with each word capitalised. */}
        <h1 className="font-script max-w-[14ch] text-[3.6rem] leading-[1.05] font-normal drop-shadow-[0_2px_12px_rgb(0_0_0/0.35)] sm:text-[5.6rem] lg:max-w-[20ch] lg:text-[7rem]">
          {welcome?.headline}
        </h1>

        {/* The button (e.g. "Discover"): goes to the shop page, the endless photo gallery. It uses the
            shared black button style (btn-black in index.css); only its size and
            spacing are set here. */}
        {(welcome || failed) && (
          <Link to="/shop" className="btn-black mt-8 w-full max-w-[320px]">
            {welcome?.button ?? "Discover"}
          </Link>
        )}
      </div>
    </main>
  );
}
