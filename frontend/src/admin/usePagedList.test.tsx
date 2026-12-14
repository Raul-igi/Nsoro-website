// Tests for the portal's long lists: 50 rows at first, then "Show more".
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ProductsPage } from "./ProductsPage";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// A pretend backend with some number of products, sent 50 per page.
function pretendProducts(total: number) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://test");
    const page = Number(url.searchParams.get("page"));
    const q = url.searchParams.get("q") ?? "";
    const all = Array.from({ length: total }, (_, i) => ({
      id: i + 1,
      name: `Piece ${i + 1}`,
      slug: `piece-${i + 1}`,
      status: "published",
      price_usd: "10.00",
      total_stock: 5,
      thumbnail: "",
      updated_at: "2026-12-14T10:00:00Z",
    })).filter((p) => p.name.includes(q));
    return new Response(
      JSON.stringify({
        count: all.length,
        next: page * 50 < all.length ? "more" : null,
        previous: null,
        results: all.slice((page - 1) * 50, page * 50),
      }),
    );
  }) as typeof fetch;
}

// Pressing "Show more" reaches every product, each listed once.
it("reaches products past the first 50", async () => {
  pretendProducts(60);
  render(<ProductsPage />, { wrapper: MemoryRouter });
  await screen.findByText("Piece 50");
  expect(screen.queryByText("Piece 51")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Show more" }));
  await screen.findByText("Piece 60");
  expect(screen.getAllByRole("listitem")).toHaveLength(60);
  expect(
    screen.queryByRole("button", { name: "Show more" }),
  ).not.toBeInTheDocument();

  // A search starts again from the first page of its own results.
  await userEvent.type(screen.getByRole("searchbox"), "Piece 60");
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
});
