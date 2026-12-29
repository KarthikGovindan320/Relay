import { once } from "node:events";
import { beforeAll, expect, it, vi } from "vitest";
import { application } from "../server/app.js";
import { createStore } from "../server/store.js";
import { postgres } from "./postgres.js";

const day = 24 * 60 * 60 * 1000;
let origin: string;

beforeAll(async () => {
  const cluster = await postgres();
  const server = application({
    secure: false,
    secret: "test",
    assets: new Map(),
    store: createStore(cluster.pool),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing HTTP port");
  origin = "http://127.0.0.1:" + String(address.port);
  return async () => {
    server.close();
    await cluster.stop();
  };
}, 30_000);

function capture(html: string, pattern: RegExp) {
  const value = pattern.exec(html)?.[1];
  if (!value) throw Error("Missing response field " + pattern.source);
  return value;
}

function get(cookie: string) {
  return fetch(origin + "/app", { headers: { cookie }, redirect: "manual" });
}

function post(path: string, body: string, cookie = "") {
  return fetch(origin + path, {
    method: "POST",
    headers: {
      origin,
      cookie,
      "content-type": "application/x-www-form-urlencoded",
    },
    redirect: "manual",
    body,
  });
}

function act(cookie: string, html: string, fields: string) {
  const scope = capture(html, /data-scope="([^"]+)"/);
  const version = capture(html, /data-version="(\d+)"/);
  return post(
    "/api/action",
    fields + "&scope=" + scope + "&version=" + version,
    cookie,
  );
}

async function issueCamera() {
  const created = await post("/api/create", "name=Camera+desk");
  const header = String(created.headers.get("set-cookie"));
  // A signed token is useless if the browser already discarded the cookie.
  expect(Number(capture(header, /Max-Age=(\d+)/))).toBe((31 * day) / 1000);
  const staff = capture(header, /^(relay=[^;]+)/);
  const desk = await (await get(staff)).text();
  const pass = capture(desk, /readonly value="([^"]+)"/);
  const status = capture(desk, /href="([^"]+\/status\/[^"]+)"/);
  const joined = await post("/api/join", "pass=" + pass);
  const student = capture(
    String(joined.headers.get("set-cookie")),
    /^(relay=[^;]+)/,
  );
  const booking = await act(
    student,
    await (await get(student)).text(),
    "action=book&space=&pool=camera&quantity=1&people=1&title=&start=now&duration=60",
  );
  expect(booking.status).toBe(303);
  const code = capture(
    await (await get(staff)).text(),
    /<strong>(\d{6})<\/strong>/,
  );
  const ticket = await (await get(student)).text();
  const id = capture(ticket, /name="id" value="([^"]+)"/);
  expect(
    (await act(student, ticket, "action=checkin&id=" + id + "&code=" + code))
      .status,
  ).toBe(303);
  const custody = "action=custody&id=" + id;
  const issued = await act(
    staff,
    await (await get(staff)).text(),
    custody + "&step=issue&tags=C1",
  );
  expect(issued.status).toBe(303);
  return { staff, student, pass, status, custody };
}

it("allows only verified late returns after the desk closes, then expires staff access", async () => {
  const start = Date.UTC(2026, 11, 29, 8);
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  const { staff, student, pass, status, custody } = await issueCamera();
  clock.mockReturnValue(start + day + 60_000);
  expect((await get(student)).status).toBe(303);
  expect((await post("/api/join", "pass=" + pass)).status).toBe(403);
  const late = await get(staff);
  expect(late.status).toBe(200);
  const desk = await late.text();
  expect(desk).toContain("Returns only");
  expect(desk).toContain("Equipment tags · C1");
  expect(desk).not.toMatch(
    /Invite students|Approve|Verify handoff|readonly value=/,
  );
  expect((await act(staff, desk, "action=invite&name=Tim")).status).toBe(403);
  expect((await act(staff, desk, custody + "&step=issue&tags=C1")).status).toBe(
    403,
  );
  const verify = (tag: string) =>
    act(staff, desk, custody + "&step=return&tags=" + tag);
  expect((await verify("P1")).status).toBe(422);
  const closed = await (await fetch(status)).text();
  expect(closed).toContain("camera</dt><dd>0 of 1 free");
  expect(closed).toContain("Bookings have ended");
  expect(closed).toContain('data-closed="true"');
  expect(closed).not.toContain("Available");
  clock.mockReturnValue(start + 31 * day - 1);
  expect((await get(staff)).status).toBe(200);
  expect((await verify("C1")).status).toBe(303);
  expect(await (await get(staff)).text()).not.toContain("Verify return");
  expect(await (await fetch(status)).text()).toContain(
    "camera</dt><dd>1 of 1 free",
  );
  clock.mockReturnValue(start + 31 * day);
  expect((await get(staff)).status).toBe(303);
});
