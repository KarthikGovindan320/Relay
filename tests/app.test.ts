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
    expect(await (await get("/")).text()).toBe("entry");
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
    expect(await (await get(path)).text()).toContain("2 of 3 free");
    const warden = String(
      (await post("/api/demo", "role=warden", token)).headers.get("set-cookie"),
    );
    const act = (body: string) => post("/api/action", body, warden);
    expect((await act("action=tick&now=99")).status).toBe(422);
    expect((await act("action=advance&minutes=10")).status).toBe(422);
    const advance = "action=advance&minutes=10&version=0";
    expect((await act(advance)).status).toBe(303);
    expect((await act(advance)).status).toBe(303);
    expect((await act(advance.replace("10", "1"))).status).toBe(409);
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
