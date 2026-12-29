import { it, expect, beforeAll, vi } from "vitest";
import { once } from "node:events";
import { application } from "../server/app.js";
import { loadConfig } from "../server/config.js";
import { current } from "../server/clock.js";
import { sign, session } from "../server/session.js";
import { seed } from "../src/domain/seed.js";
import { postgres } from "./postgres.js";
import { createStore, type Store } from "../server/store.js";

let store: Store;
const secret = "test";
const assets = new Map([
  ["/", "entry"],
  ["/live.js", "script"],
  ["/styles.css", "css"],
]);
beforeAll(async () => {
  const cluster = await postgres();
  store = createStore(cluster.pool);
  return cluster.stop;
}, 30000);
async function start(secure = false) {
  const server = application({
    secure,
    store,
    secret,
    assets: secure ? new Map<string, string>() : assets,
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const origin = "http://127.0.0.1:" + String(address.port);
  const get = (path: string, cookie = "") =>
    fetch(origin + path, {
      headers: cookie ? { cookie } : {},
      redirect: "manual",
    });
  const post = (
    path: string,
    body: string,
    cookie = "",
    source = origin,
    type = "application/x-www-form-urlencoded",
  ) =>
    fetch(origin + path, {
      method: "POST",
      body,
      headers: { cookie, origin: source, "content-type": type },
      redirect: "manual",
    });
  return {
    get,
    origin,
    post,
    close: () => {
      server.close();
    },
  };
}
it("requires production configuration and limits requests", async () => {
  expect(() => loadConfig({ NODE_ENV: "production" })).toThrow();
  const { get, post, close } = await start(true);
  vi.spyOn(Date, "now").mockReturnValue(100000000);
  try {
    expect((await get("/missing")).status).toBe(404);
    for (let i = 0; i < 240; i++)
      expect((await post("/api/demo", "role=a")).status).toBe(403);
    expect((await post("/api/demo", "role=a")).status).toBe(429);
  } finally {
    close();
  }
});
it("isolates roles, rejects forged writes and supports read-only status", async () => {
  const { get, post, close } = await start();
  try {
    expect(await (await get("/?utm_source=unstop")).text()).toBe("entry");
    expect(await (await get("/live.js")).text()).toBe("script");
    expect(await (await get("/styles.css")).text()).toBe("css");
    expect((await get("/app")).status).toBe(303);
    expect((await get("/status/nope")).status).toBe(404);
    expect((await post("/api/action", "")).status).toBe(403);
    expect(
      (await post("/api/demo", "role=a", "", undefined, "text/plain")).status,
    ).toBe(403);
    expect((await post("/api/demo", "a".repeat(4097))).status).toBe(422);
    expect((await post("/api/reset", "stock=3")).status).toBe(422);
    const login = await post("/api/demo", "role=a");
    const token = String(login.headers.get("set-cookie"));
    const id = String(session(secret, token)?.id);
    expect(await (await get("/app", token)).text()).toContain("Student A");
    const path = "/status/" + id + "." + sign(secret, "share", id);
    expect(await (await get(path + "?ref=wa")).text()).toContain("2 of 3 free");
    const warden = String(
      (await post("/api/demo", "role=warden", token)).headers.get("set-cookie"),
    );
    const act = (body: string) => post("/api/action", body, warden);
    expect((await act("action=tick&now=99")).status).toBe(422);
    expect((await act("action=advance&minutes=10")).status).toBe(422);
    const page = await (await get("/app", warden)).text();
    const scope = /name="scope" value="([^"]+)"/.exec(page)?.[1] ?? "";
    expect(scope).not.toBe("");
    const advance = "action=advance&minutes=10&version=0&scope=" + scope;
    expect((await post("/api/action", advance, token)).status).toBe(409);
    const other = String(
      (await post("/api/demo", "role=warden")).headers.get("set-cookie"),
    );
    expect((await post("/api/action", advance, other)).status).toBe(409);
    expect((await act(advance)).status).toBe(303);
    expect((await act(advance)).status).toBe(303);
    expect((await act(advance.replace("minutes=10", "minutes=1"))).status).toBe(
      409,
    );
    expect(await (await get(path)).text()).toContain("0 of 3 free");
    const reset = await post("/api/reset", "stock=3", warden);
    expect(
      await (await get("/app", String(reset.headers.get("set-cookie")))).text(),
    ).toContain("3 of 3");
    vi.spyOn(store, "read").mockRejectedValueOnce(Error("sensitive"));
    const failure = await get(path);
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain("sensitive");
  } finally {
    close();
  }
});
it("settles clock deadlines on access with no double advance", async () => {
  await expect(current(store, "missing", 100)).rejects.toThrow("unavailable");
  const state = seed(100, false);
  state.pending = state.standby.map((s) => ({
    ...s.plan,
    id: "waiting-" + s.plan.id,
  }));
  await store.create("clock", state);
  expect((await current(store, "clock", 109)).version).toBe(0);
  expect(
    (await current(store, "clock", 110)).bookings.map((b) => b.id),
  ).toContain("film");
  expect((await current(store, "clock", 111)).now).toBe(111);
  expect((await current(store, "clock", 220)).bookings).toEqual([]);
});
it("separates expiring shared passes from role switching, read links and staff controls", async () => {
  const { get, post, origin, close } = await start();
  try {
    const method = await fetch(origin + "/app", { method: "PUT" });
    expect(method.status).toBe(405);
    expect(method.headers.get("allow")).toBe("GET, HEAD, POST");
    for (const invalid of ["role=a&role=b", "path=demo", "extra=1&role=a"])
      expect((await post("/api/demo", invalid)).status).toBe(422);
    const create = await post("/api/create", "name=Arts+%26+Sports");
    const staff = String(create.headers.get("set-cookie"));
    const html = await (await get("/app", staff)).text();
    expect(html).toContain("Arts &amp; Sports");
    expect(html).not.toMatch(/Advance 10|Reset demo|Theatre Club/);
    const codes = Array.from(html.matchAll(/readonly value="([^"]+)"/g), (m) =>
      String(m[1]),
    );
    expect(codes).toHaveLength(2);
    for (const code of codes) {
      const joined = await post("/api/join", "pass=" + code);
      const token = String(joined.headers.get("set-cookie"));
      const body = await (await get("/app", token)).text();
      expect(body).toContain("New booking");
      expect(body).not.toMatch(/Invite students|Warden desk|readonly value/);
      expect(session(secret, token)?.id).toEqual(session(secret, staff)?.id);
      expect((await post("/api/demo", "role=warden", token)).status).toBe(403);
      expect((await post("/api/reset", "stock=3", token)).status).toBe(403);
    }
    expect(
      (await post("/api/action", "action=advance&minutes=10&version=0", staff))
        .status,
    ).toBe(403);
    expect((await post("/api/join", "pass=invalid")).status).toBe(403);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86400001);
    expect(await (await get("/app", staff)).text()).toContain("Returns only");
    expect((await post("/api/join", "pass=" + String(codes[0]))).status).toBe(
      403,
    );
  } finally {
    vi.restoreAllMocks();
    close();
  }
});
it("keeps shared check-in codes valid across unrelated bookings and restores stale drafts", async () => {
  const { get, post, close } = await start();
  try {
    const staff = String(
      (await post("/api/create", "name=Studio")).headers.get("set-cookie"),
    );
    const view = async (token: string) => (await get("/app", token)).text();
    const codes = Array.from(
      (await view(staff)).matchAll(/readonly value="([^"]+)"/g),
      (m) => String(m[1]),
    );
    const join = async (pass: string) =>
      String(
        (await post("/api/join", "pass=" + pass)).headers.get("set-cookie"),
      );
    const a = await join(String(codes[0])),
      b = await join(String(codes[1]));
    const scope = async (token: string) =>
      String(/name="scope" value="([^"]+)"/.exec(await view(token))?.[1]);
    const book = async (token: string, space: string, version: number) =>
      post(
        "/api/action",
        `action=book&space=${space}&pool=&quantity=0&people=2&title=&start=now&duration=60&scope=${await scope(token)}&version=${String(version)}`,
        token,
      );
    expect((await book(a, "squash", 0)).status).toBe(303);
    const code = /<strong>(\d{6})<\/strong>/.exec(await view(staff))?.[1];
    expect(code).toBeTruthy();
    expect(await view(a)).not.toContain('class="otp"');
    expect((await book(b, "badminton", 1)).status).toBe(303);
    const stale = await book(a, "study", 1);
    expect(stale.status).toBe(409);
    const draft = await stale.text();
    expect(draft).toContain('value="study" selected');
    expect(draft).toContain('name="version" value="2"');
    expect(await view(staff)).toContain(
      "<strong>" + String(code) + "</strong>",
    );
    const elapsed = await post(
      "/api/action",
      `action=book&space=study&pool=&quantity=0&people=2&title=&start=100&duration=60&scope=${await scope(a)}&version=2`,
      a,
    );
    expect(elapsed.status).toBe(422);
    expect(await elapsed.text()).toContain("choose a new time");
    const check = await post(
      "/api/action",
      `action=checkin&id=p-0000000001&code=${String(code)}&version=2&scope=${await scope(a)}`,
      a,
    );
    expect(check.status).toBe(303);
    expect(await view(a)).toContain("Checked in");
  } finally {
    close();
  }
});

it("gives a new alias its own signed booking scope and never publishes the roster", async () => {
  const { get, post, close } = await start();
  try {
    const staff = String(
      (await post("/api/create", "name=Societies")).headers.get("set-cookie"),
    );
    const view = async (token: string) => (await get("/app", token)).text();
    const scope = (html: string) =>
      String(/data-scope="([^"]+)"/.exec(html)?.[1]);
    const initial = await view(staff);
    const invite =
      "action=invite&name=Mira+%26+Co&version=0&scope=" + scope(initial);
    expect((await post("/api/action", invite, staff)).status).toBe(303);
    expect((await post("/api/action", invite, staff)).status).toBe(303);
    const updated = await view(staff);
    const pass = String(
      /Mira &amp; Co pass<input readonly value="([^"]+)"/.exec(updated)?.[1],
    );
    expect(updated.match(/readonly value=/g)).toHaveLength(3);
    const token = String(
      (await post("/api/join", "pass=" + pass)).headers.get("set-cookie"),
    );
    expect(session(secret, token)?.role).toBe("seat-1");
    const html = await view(token);
    expect(html).toContain("Mira &amp; Co");
    expect(html).not.toMatch(/readonly value|Invite students/);
    expect((await post("/api/demo", "role=seat-1")).status).toBe(422);
    const submit =
      "action=book&space=squash&pool=&quantity=0&people=2&title=&start=now&duration=60&version=1&scope=" +
      scope(html);
    expect((await post("/api/action", submit, token)).status).toBe(303);
    expect(await view(staff)).toContain("Mira &amp; Co");
    const url = new URL(
      String(/href="([^"]+\/status\/[^"]+)"/.exec(updated)?.[1]),
    );
    expect(await (await get(url.pathname)).text()).not.toContain("Mira");
  } finally {
    close();
  }
});
