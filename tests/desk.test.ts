import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

class Choices {
  readonly options = [{ defaultSelected: false }, { defaultSelected: true }];
  selectedIndex = 0;
}
class Form {
  constructor(public version: string | null) {}
  querySelector() {
    return this.version ? { value: this.version } : null;
  }
}

function panel() {
  return {
    matches: vi.fn(() => false),
    isEqualNode: vi.fn(() => false),
    querySelectorAll: vi.fn<() => unknown[]>(() => []),
    querySelector: vi.fn<(name: string) => unknown>(() => null),
    replaceWith: vi.fn(),
  };
}
type Panels = Record<string, ReturnType<typeof panel>>;

async function desk(enabled = true) {
  vi.useFakeTimers();
  const status = { textContent: "", focus: vi.fn() };
  const data = { scope: "a", mode: "active", version: "1" };
  const listeners: Record<string, (event: unknown) => void> = {};
  const main = {
    dataset: data,
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener;
    },
  };
  const submit = (target: unknown) => {
    const preventDefault = vi.fn();
    listeners["submit"]?.({ target, preventDefault });
    return preventDefault.mock.calls.length;
  };
  const current: Panels = {};
  const fresh: Panels = {};
  const next = { dataset: { ...data, version: "2" } };
  const link = { focus: vi.fn() };
  const remove = vi.fn();
  const reload = vi.fn();
  const notices: { textContent: string }[] = [];
  const request = vi.fn(() => Promise.resolve(new Response("ok")));
  const snapshot = vi.fn((selector: string) =>
    selector === "main" ? next : fresh[selector],
  );
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("HTMLSelectElement", Choices);
  vi.stubGlobal("HTMLFormElement", Form);
  vi.stubGlobal("document", {
    getElementById: () => status,
    querySelector: (selector: string) =>
      selector === "main[data-scope]" && enabled ? main : current[selector],
    querySelectorAll: () => notices,
    createElement: () => link,
    body: { replaceChildren: remove },
  });
  vi.stubGlobal(
    "DOMParser",
    class {
      parseFromString() {
        return { querySelector: snapshot };
      }
    },
  );
  await import("../src/desk.js");
  return {
    status,
    next,
    current,
    fresh,
    notices,
    remove,
    reload,
    link,
    request,
    snapshot,
    submit,
  };
}
const tick = async () => vi.advanceTimersByTimeAsync(4000);

it("never polls a dashboard without signed scope", async () => {
  const { request } = await desk(false);
  await tick();
  expect(request).not.toHaveBeenCalled();
});
it("shows the latest notice after failure without losing unchanged panels", async () => {
  const { status, request, current, fresh, notices } = await desk();
  request
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(new Response("", { status: 503 }));
  const old = panel();
  current["#schedule"] = old;
  fresh["#schedule"] = panel();
  current[".clock"] = panel();
  old.isEqualNode.mockReturnValueOnce(true);
  await tick();
  expect(status.textContent).toContain("Connection lost");
  await tick();
  expect(old.replaceWith).not.toHaveBeenCalled();
  await tick();
  expect(status.textContent).toContain("Live");
  expect(old.replaceWith).not.toHaveBeenCalled();
  notices.push({ textContent: "Approved" }, { textContent: "Hall closed" });
  await tick();
  expect(status.textContent).toContain("Hall closed");
  expect(old.replaceWith).toHaveBeenCalledWith(fresh["#schedule"]);
  expect(request).toHaveBeenCalledWith(
    "/app",
    expect.objectContaining({ cache: "no-store", mode: "same-origin" }),
  );
});
it("keeps focused inputs and edited actions on their original revision, only advancing a new booking", async () => {
  const { current, fresh, status, submit } = await desk();
  const booking = panel(),
    incoming = panel(),
    plan = panel(),
    maintenance = panel(),
    invite = panel();
  const version = { value: "1" };
  booking.querySelectorAll.mockReturnValue([
    { value: "", defaultValue: "" },
    { value: "Concert", defaultValue: "" },
  ]);
  booking.querySelector.mockImplementation((key) =>
    key.includes(".book") ? version : null,
  );
  incoming.querySelector.mockReturnValue({ value: "2" });
  plan.matches.mockReturnValue(true);
  maintenance.querySelectorAll.mockReturnValue([new Choices()]);
  invite.querySelector.mockReturnValue(true);
  const details = { setAttribute: vi.fn() };
  const codes = panel();
  codes.querySelector.mockReturnValueOnce(details);
  const pass = { dataset: { seat: "1" }, open: false };
  codes.querySelectorAll.mockReturnValue([pass]);
  Object.assign(current, {
    ".work > .request": booking,
    "#schedule": plan,
    "#maintenance": maintenance,
    "#invites": invite,
  });
  Object.assign(fresh, {
    ".work > .request": incoming,
    "#schedule": panel(),
    "#maintenance": panel(),
    "#invites": codes,
  });
  await tick();
  expect(version.value).toBe("2");
  expect(pass.open).toBe(true);
  expect(details.setAttribute).toHaveBeenCalledWith("open", "");
  expect(status.textContent).toContain("Refresh before");
  for (const held of [booking, plan, maintenance])
    expect(held.replaceWith).not.toHaveBeenCalled();
  expect(submit(new Form("1"))).toBe(1);
  expect(status.focus).toHaveBeenCalled();
  expect(submit(new Form("2"))).toBe(0);
  expect(submit(new Form(null))).toBe(0);
  expect(submit({})).toBe(0);
  incoming.querySelector.mockReturnValue(null);
  await tick();
  expect(booking.replaceWith).not.toHaveBeenCalled();
});
it("stops polling and removes the previous account when the session changes", async () => {
  const { link, request, snapshot, remove } = await desk();
  snapshot.mockReturnValueOnce({
    dataset: { scope: "b", mode: "active", version: "0" },
  });
  await tick();
  await tick();
  expect(request).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith(link);
  expect(link.focus).toHaveBeenCalled();
});
it("switches to the server's return-only view at desk expiry", async () => {
  const { next, reload } = await desk();
  next.dataset.mode = "returns";
  await tick();
  expect(reload).toHaveBeenCalledTimes(1);
});
