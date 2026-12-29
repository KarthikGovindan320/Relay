// Public display bootstrap. Keep the last good snapshot visible on a network failure.
const message = document.querySelector('[role="status"]');
async function refresh(): Promise<void> {
  try {
    const response = await fetch(location.href, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const next = new DOMParser()
      .parseFromString(await response.text(), "text/html")
      .querySelector("section");
    if (!response.ok || !next) throw Error();
    document.querySelector("section")?.replaceWith(next);
    if (message)
      message.textContent = next.dataset["closed"]
        ? "Desk closed · Equipment counts update every 10 seconds"
        : "Live · Updates every 10 seconds";
  } catch {
    if (message)
      message.textContent =
        "Connection lost · These counts may be out of date.";
  }
  setTimeout(() => {
    void refresh();
  }, 10000);
}
void refresh();
