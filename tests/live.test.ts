import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("keeps the previous counts on failure and resumes polling after recovery", async () => {
  vi.useFakeTimers();
  const message = { textContent: "" };
  const replaceWith = vi.fn();
  const next = { dataset: { closed: "" }, textContent: "Two cameras" };
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
    .mockResolvedValueOnce(new Response("missing"))
    .mockImplementation(() => Promise.resolve(new Response("counts")));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("location", { href: "https://campus.test/status/one" });
  vi.stubGlobal("document", {
    querySelector: (selector: string) =>
      selector === "section" ? { replaceWith } : message,
  });
  vi.stubGlobal(
    "DOMParser",
    class {
      parseFromString(html: string) {
        return { querySelector: () => (html === "counts" ? next : null) };
      }
    },
  );
  await import("../src/main.js");
  await vi.advanceTimersByTimeAsync(20001);
  expect(request).toHaveBeenCalledTimes(3);
  expect(message.textContent).toContain("Connection lost");
  expect(replaceWith).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(10000);
  expect(replaceWith).toHaveBeenCalledWith(next);
  expect(message.textContent).toContain("Live");
  next.dataset.closed = "true";
  await vi.advanceTimersByTimeAsync(10000);
  expect(message.textContent).toContain("Desk closed");
  expect(request).toHaveBeenLastCalledWith(
    "https://campus.test/status/one",
    expect.objectContaining({ cache: "no-store" }),
  );
});

it("handles a detached status page and never overlaps a pending request", async () => {
  vi.useFakeTimers();
  const pending = new Promise<Response>((resolve) => {
    setTimeout(() => {
      resolve(new Response("counts"));
    }, 30001);
  });
  const request = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockRejectedValueOnce(Error("offline"));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("location", { href: "https://campus.test/status/two" });
  vi.stubGlobal("document", { querySelector: () => null });
  vi.stubGlobal(
    "DOMParser",
    class {
      parseFromString() {
        return { querySelector: () => ({}) };
      }
    },
  );
  await import("../src/main.js");
  await vi.advanceTimersByTimeAsync(30000);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(10001);
  expect(request).toHaveBeenCalledTimes(2);
});
