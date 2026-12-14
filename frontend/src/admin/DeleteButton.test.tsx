// Checks the portal's delete button: it asks first, Cancel deletes nothing, Delete
// deletes once, and a refusal from the server is shown.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, expect, test, vi } from "vitest";
import { ApiError } from "./api";
import { DeleteButton } from "./DeleteButton";

// The pretend browser used by the tests can't open pop-ups, so give it a simple way to.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});

// Show a delete button and press it, so the question is open.
function openQuestion(onDelete: () => Promise<void>) {
  render(
    <DeleteButton
      title="Delete Red?"
      text="It's gone for good."
      onDelete={onDelete}
    >
      Delete this colour
    </DeleteButton>,
  );
  fireEvent.click(screen.getByText("Delete this colour"));
}

test("asks first, and Cancel deletes nothing", () => {
  const onDelete = vi.fn(async () => {});
  openQuestion(onDelete);
  expect(screen.getByText("Delete Red?")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  expect(screen.queryByText("Delete Red?")).toBeNull();
  expect(onDelete).not.toHaveBeenCalled();
});

test("Delete deletes once and closes the question", async () => {
  const onDelete = vi.fn(async () => {});
  openQuestion(onDelete);
  fireEvent.click(screen.getByText("Delete"));
  await vi.waitFor(() => expect(screen.queryByText("Delete Red?")).toBeNull());
  expect(onDelete).toHaveBeenCalledTimes(1);
});

test("shows why the server refused, and stays open", async () => {
  openQuestion(async () => {
    throw new ApiError(400, "A product needs at least one colour.", {});
  });
  fireEvent.click(screen.getByText("Delete"));
  expect(
    await screen.findByText("A product needs at least one colour."),
  ).toBeTruthy();
  expect(screen.getByText("Delete Red?")).toBeTruthy();
});
