// Tests for the shop's main journeys: browsing, choosing a product, the cart, checkout.
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import App from "./App";
import { useCatalog } from "./data/products";
import { useCurrency } from "./store/currency";
import { TEST_PRODUCTS } from "./test/fixtures";
import { countItems, subtotal, useCart } from "./store/cart";
import { useUi } from "./store/ui";

// Show the app at a given address, as if the visitor typed it in, then wait until
// the page has appeared (most pages are loaded on demand, so they take a moment).
async function renderAt(path: string) {
  // The catalogue and currency are fetched (from the pretend backend) on start-up;
  // wait until both have arrived.
  await waitFor(() => {
    expect(useCatalog.getState().status).toBe("ready");
    expect(useCurrency.getState().detected).toBe("KES");
  });
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("main");
  return result;
}

// Every photo of every product, as the lookbook shows them.
const photos = () => useCatalog.getState().photos;

// Start every test with an empty cart, everything closed, and prices in the
// visitor's detected currency (Kenyan shillings in the test data).
beforeEach(() => {
  useCurrency.setState({ code: "KES", chosen: null });
  useCart.getState().clear();
  useUi.setState({ cartOpen: false, menuOpen: false });
});

describe("welcome page", () => {
  // The welcome page shows the owner's headline and button (from Site content), and
  // the button leads into the shop.
  it("shows the owner's headline and button", async () => {
    await renderAt("/");
    expect(
      await screen.findByRole("heading", { name: "New Season" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enter" })).toHaveAttribute(
      "href",
      "/shop",
    );
  });

  // The owner's announcement bar shows at the top; closing it hides it.
  it("shows the announcement bar until it's closed", async () => {
    sessionStorage.clear();
    await renderAt("/");
    const message = await screen.findByRole("link", {
      name: "Free delivery in Nairobi",
    });
    expect(message).toHaveAttribute("href", "/shop");
    await userEvent.click(
      screen.getByRole("button", { name: "Close announcement" }),
    );
    expect(screen.queryByText("Free delivery in Nairobi")).toBeNull();
  });

  // The hamburger opens the menu, which lists the shop pages.
  it("opens the menu from the hamburger button", async () => {
    await renderAt("/");
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(menu).getByRole("link", { name: "Lookbook" }),
    ).toBeInTheDocument();
  });
});

describe("shop gallery", () => {
  // The wall shows only the main (first) photo of each product colour, once each.
  it("shows only the main photo of each piece, once", async () => {
    const { container } = await renderAt("/shop");
    const main = photos().filter((p) => p.image === p.colorway.images[0]);
    // Each tile is named "<photo description>. <piece> / <price>".
    for (const p of main) {
      expect(
        screen.getAllByRole("button", { name: new RegExp(`^${p.alt}\\.`) }),
      ).toHaveLength(1);
    }
    // No other tiles: no extra photos and no hidden repeats.
    expect(container.querySelectorAll(".gallery-tile")).toHaveLength(
      main.length,
    );
  });

  // Tapping a photo opens it large, with a link to the piece it shows.
  it("opens a photo with a link to its product", async () => {
    await renderAt("/shop");
    const photo = photos()[0];
    await userEvent.click(
      screen.getByRole("button", { name: new RegExp(`^${photo.alt}`) }),
    );
    const viewer = screen.getByRole("dialog", { name: photo.alt });
    expect(
      within(viewer).getByRole("link", { name: "View piece" }),
    ).toHaveAttribute("href", `/product/${photo.product.slug}?color=1`);
  });

  // Tiles name the price in the visitor's currency: 280 USD x 130 = KES 36,400.
  it("shows prices in the visitor's currency", async () => {
    await renderAt("/shop");
    expect(
      screen.getAllByRole("button", {
        name: /Quilted overshirt set \/ KES 36,400$/,
      }).length,
    ).toBeGreaterThan(0);
  });
});

describe("changes made in the admin portal", () => {
  // Replace what the backend sends for the catalogue until the test ends.
  const realFetch = globalThis.fetch;
  function sendProducts(products: typeof TEST_PRODUCTS) {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith("/api/shop/catalog/")
        ? new Response(JSON.stringify({ products }))
        : realFetch(input, init)) as typeof fetch;
  }
  // Afterwards, put the normal products back for the other tests.
  afterEach(async () => {
    globalThis.fetch = realFetch;
    await act(() => useCatalog.getState().refresh());
  });
  // What the browser does when the visitor comes back to the tab.
  const comeBack = () => act(async () => void fireEvent.focus(window));

  // An archived product leaves the open shop page, without reloading it, even while
  // its photo is open large.
  it("removes an archived product from the open shop page", async () => {
    const { container } = await renderAt("/shop");
    await userEvent.click(
      screen.getByRole("button", { name: /Quilted overshirt set/ }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    sendProducts(TEST_PRODUCTS.slice(1));
    await comeBack();
    await waitFor(() =>
      expect(container.querySelectorAll(".gallery-tile")).toHaveLength(2),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Someone looking at the archived product's own page is told it's gone.
  it("says so on the archived product's page", async () => {
    await renderAt("/product/quilted-set");
    sendProducts(TEST_PRODUCTS.slice(1));
    await comeBack();
    expect(
      await screen.findByText("This product isn't available"),
    ).toBeInTheDocument();
  });

  // The lookbook drops its photos too, including one that's open large.
  it("removes an archived product from the lookbook", async () => {
    await renderAt("/lookbook");
    await userEvent.click(
      screen.getByRole("button", { name: /Back view of the denim suit/ }),
    );
    sendProducts(TEST_PRODUCTS.slice(0, 2));
    await comeBack();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.getAllByRole("button", { name: /^Open photo/ })).toHaveLength(
      3,
    );
  });
});

describe("currency picker", () => {
  // Choosing US dollars in the menu shows prices in dollars instead.
  it("switches prices to the chosen currency", async () => {
    await renderAt("/product/denim-suit");
    expect(screen.getByText("KES 31,200")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Currency" }),
      "USD",
    );
    expect(screen.getByText("USD 240.00")).toBeInTheDocument();
  });
});

describe("product page on a touch screen", () => {
  // Act like a phone for these tests, then go back to a mouse computer afterwards.
  beforeEach(() => {
    globalThis.__touchScreen = true;
  });
  afterEach(() => {
    globalThis.__touchScreen = false;
  });

  // On phones the product page shows the angles side by side with one dot each.
  it("shows the product pictures as a sideways gallery with dots", async () => {
    await renderAt("/product/denim-suit");
    expect(
      screen.getAllByRole("button", { name: /^Show picture \d of 4$/ }),
    ).toHaveLength(4);
  });
});

describe("product page", () => {
  // Adding to cart puts the chosen size in the cart and opens the cart panel.
  it("adds the chosen size to the cart", async () => {
    await renderAt("/product/two-tone-shirt");
    // XS is sold out, so it can't be chosen and S is picked to start.
    expect(screen.getByRole("button", { name: "XS, sold out" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "L" }));
    await userEvent.click(screen.getByRole("button", { name: /add to cart/i }));

    const cart = screen.getByRole("dialog", { name: "Cart" });
    expect(within(cart).getByText("Size: L")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cart, 1 item" }),
    ).toBeInTheDocument();
  });

  // A bad product link explains itself instead of showing a blank page.
  it("handles a product that does not exist", async () => {
    await renderAt("/product/nothing-here");
    expect(
      screen.getByRole("heading", { name: "This product isn't available" }),
    ).toBeInTheDocument();
  });
});

describe("lookbook", () => {
  // Every campaign photo appears on the lookbook page.
  it("shows every campaign photo", async () => {
    await renderAt("/lookbook");
    expect(screen.getAllByRole("button", { name: /^Open photo/ })).toHaveLength(
      photos().length,
    );
  });
});

describe("cart maths", () => {
  // Adding the same item twice raises its quantity rather than adding a new line.
  it("counts items and adds up the subtotal", async () => {
    const { add } = useCart.getState();
    add({ slug: "denim-suit", colorwayId: "3", size: "M" });
    add({ slug: "denim-suit", colorwayId: "3", size: "M" });
    add({ slug: "two-tone-shirt", colorwayId: "2", size: "L" });
    const { lines } = useCart.getState();
    expect(lines).toHaveLength(2);
    expect(countItems(lines, TEST_PRODUCTS)).toBe(3);
    expect(subtotal(lines, TEST_PRODUCTS)).toBe(240 * 2 + 150);
  });
});

describe("checkout", () => {
  // With an empty cart, checkout points people back to the shop.
  it("shows an empty state with no items", async () => {
    await renderAt("/checkout");
    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
  });

  // With something in the bag, the visitor's country (Kenya) is picked, its delivery
  // option is offered, and the shilling amount to be charged is shown:
  // $280 set + $5 delivery = $285, x130 = KES 37,050.
  it("offers delivery for the visitor's country and shows the charge", async () => {
    useCart.getState().add({ slug: "quilted-set", colorwayId: "1", size: "M" });
    await renderAt("/checkout");
    expect(await screen.findByText("Kenya delivery")).toBeInTheDocument();
    expect(screen.getByLabelText("Country/Region")).toHaveValue("KE");
    // (The bold amount in the Payment section; the total shows it too.)
    expect(
      screen.getByText("KES 37,050", { selector: "strong" }),
    ).toBeInTheDocument();

    // Choosing another country switches to that country's delivery option.
    await userEvent.selectOptions(
      screen.getByLabelText("Country/Region"),
      "GB",
    );
    expect(screen.getByText("Worldwide")).toBeInTheDocument();
    expect(screen.queryByText("Kenya delivery")).not.toBeInTheDocument();
  });

  // Back from Paystack, a confirmed payment shows the thank-you page and empties the bag.
  it("thanks the customer after paying", async () => {
    useCart.getState().add({ slug: "quilted-set", colorwayId: "1", size: "M" });
    await renderAt("/checkout/complete?reference=nso_test");
    expect(
      await screen.findByRole("heading", { name: "Thank you, Ama." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Order NS1001")).toBeInTheDocument();
    expect(useCart.getState().lines).toHaveLength(0);
  });
});

describe("info pages", () => {
  // Contact lists only the ways to get in touch the owner filled in, as links.
  it("shows the owner's contact details", async () => {
    await renderAt("/contact");
    expect(
      await screen.findByRole("link", { name: "+254712345678" }),
    ).toHaveAttribute("href", "https://wa.me/254712345678");
    expect(screen.getByRole("link", { name: "@nsorohq" })).toBeInTheDocument();
    expect(screen.queryByText("Phone")).toBeNull();
  });

  // Policies skips any section the owner left empty.
  it("shows the owner's policies", async () => {
    await renderAt("/policies");
    expect(
      await screen.findByText("Orders leave in 2 days."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Returns" })).toBeNull();
  });

  // Track my order: a wrong email isn't found; the right one shows the steps.
  it("finds an order by its number and email", async () => {
    await renderAt("/track");
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText("Order number"), "NS1001");
    await user.type(screen.getByPlaceholderText("Email"), "x@example.com");
    await user.click(screen.getByRole("button", { name: "Find my order" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't find it.",
    );

    await user.clear(screen.getByPlaceholderText("Email"));
    await user.type(screen.getByPlaceholderText("Email"), "ama@example.com");
    await user.click(screen.getByRole("button", { name: "Find my order" }));
    expect(
      await screen.findByText("DHL", { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("On its way", { selector: "strong" }),
    ).toBeInTheDocument();
  });
});
