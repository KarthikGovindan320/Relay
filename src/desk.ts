// Poll only the signed-in view. A campus version can stay unchanged when a slot starts.
const delay = 4000;
const panels = [
  ".clock",
  ".resources",
  ".notices",
  "#schedule",
  "#maintenance",
  "#invites",
  ".work > .request",
];

function edited(field: HTMLInputElement | HTMLSelectElement) {
  if (field instanceof HTMLSelectElement) {
    const index = Array.from(field.options).findIndex(
      (option) => option.defaultSelected,
    );
    return field.selectedIndex !== Math.max(index, 0);
  }
  return field.value !== field.defaultValue;
}

function busy(panel: Element) {
  return (
    panel.matches(":focus-within") ||
    Array.from(
      panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        "input, select",
      ),
    ).some(edited)
  );
}

function copyBookingVersion(panel: Element, next: Element) {
  const selector = ".book input[name=version]";
  const field = panel.querySelector<HTMLInputElement>(selector);
  const version = next.querySelector<HTMLInputElement>(selector);
  if (!field || !version) return false;
  // A new request has no existing target. Never rebase an approval, return or override.
  field.value = version.value;
  return true;
}

function patch(snapshot: Document, selector: string) {
  const panel = document.querySelector(selector);
  const next = snapshot.querySelector(selector);
  if (!panel || !next) return false;
  // Seat indices are stable even when a new invitation appears at the top.
  if (panel.querySelector("details.passes[open]"))
    next.querySelector("details.passes")?.setAttribute("open", "");
  for (const pass of next.querySelectorAll<HTMLDetailsElement>(
    "details[data-seat]",
  ))
    pass.open = Boolean(
      panel.querySelector(
        `details[data-seat="${String(pass.dataset["seat"])}"][open]`,
      ),
    );
  if (panel.isEqualNode(next)) return false;
  if (busy(panel)) return !copyBookingVersion(panel, next);
  panel.replaceWith(next);
  return false;
}

function announce(status: Element, text: string) {
  if (status.textContent !== text) status.textContent = text;
}

function update(snapshot: Document, main: HTMLElement, status: Element) {
  const next = snapshot.querySelector<HTMLElement>("main");
  if (!next || next.dataset["scope"] !== main.dataset["scope"]) {
    // Never render the replacement user's data in an old browser tab.
    const link = document.createElement("a");
    link.href = "/app";
    link.textContent = "Desk or account changed. Open the current session.";
    document.title = "Session changed · Relay";
    document.body.replaceChildren(link);
    link.focus();
    return false;
  }
  if (main.dataset["mode"] !== next.dataset["mode"]) {
    location.reload();
    return false;
  }
  const held = panels
    .map((selector) => patch(snapshot, selector))
    .includes(true);
  main.dataset["version"] = next.dataset["version"];
  const notice = Array.from(
    document.querySelectorAll(".notices p:not(:has(b))"),
  ).at(-1);
  const prompt = held
    ? " Schedule changed. Refresh before submitting the form being edited."
    : "";
  announce(
    status,
    "Live · " + (notice?.textContent ?? "Checking availability") + prompt,
  );
  return true;
}

function watch(main: HTMLElement, status: HTMLElement) {
  main.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const version = form.querySelector<HTMLInputElement>("input[name=version]");
    if (version && version.value !== main.dataset["version"]) {
      event.preventDefault();
      announce(
        status,
        "This form is out of date. Refresh and review the new schedule first.",
      );
      status.tabIndex = -1;
      status.focus();
    }
  });
  async function refresh() {
    try {
      const response = await fetch("/app", {
        cache: "no-store",
        mode: "same-origin",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      const snapshot = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      if (!update(snapshot, main, status)) return;
    } catch {
      announce(
        status,
        "Connection lost · Showing the last schedule. Retrying automatically.",
      );
    }
    schedule();
  }
  function schedule() {
    setTimeout(() => {
      void refresh();
    }, delay);
  }
  schedule();
}

const main = document.querySelector<HTMLElement>("main[data-scope]");
const status = document.getElementById("sync");
if (main && status) watch(main, status);
