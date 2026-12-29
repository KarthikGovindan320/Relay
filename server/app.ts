import { enter, parseAction } from "./access.js";
import { createServer, type Server, type IncomingMessage } from "node:http";
import { Rejection } from "../src/domain/campus.js";

import {
  cookie,
  formKey,
  passes,
  session,
  otp,
  publicId,
  sign,
} from "./session.js";
import { current, mutate } from "./clock.js";
import { headers, route } from "./routes.js";
import { bookingForm } from "./dashboard-book.js";
import { escape } from "./dashboard-html.js";
import { dashboard } from "./dashboard.js";
import { statusPage } from "./status.js";
import type { Store } from "./store.js";

interface Options {
  secret: string;
  secure: boolean;
  store: Store;
  assets: Map<string, string>;
}
type Response = ReturnType<typeof route>;
type User = ReturnType<typeof session>;
interface Visit extends Options {
  user: User;
  path: string;
  origin: string;
  wall: number;
}
function page(body: string, status = 200): Response {
  return {
    body,
    status,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  };
}
function redirect(location: string): Response {
  const response = page("", 303);
  response.headers["Location"] = location;
  return response;
}
async function view(v: Visit): Promise<Response> {
  const { path, user, store, wall, secret, assets } = v;
  if (path === "/app") {
    if (!user) return redirect("/");
    const state = await current(store, user.id, wall);
    const share =
      v.origin + "/status/" + user.id + "." + sign(secret, "share", user.id);
    return page(
      dashboard(
        { ...state, formKey: formKey(secret, user) },
        {
          role: user.role,
          passes: passes(secret, user, state),
          otp: state.deskName
            ? (plan: string) => otp(secret, user.id, plan)
            : otp(secret, user.id, state.version),
          share,
        },
      ),
    );
  }
  if (path.startsWith("/status/")) {
    const id = publicId(secret, path.slice(8));
    if (id) return page(statusPage(await current(store, id, wall)));
  }
  return asset(assets, path);
}
function asset(assets: Map<string, string>, path: string): Response {
  const body = assets.get(path);
  if (body && path !== "/") {
    const mime = path.endsWith(".js") ? "text/javascript" : "text/css";
    return {
      body,
      status: 200,
      headers: { ...headers, "Content-Type": mime + "; charset=utf-8" },
    };
  }
  return route(path, assets.get("/") ?? "", "");
}
async function form(
  req: IncomingMessage,
  origin: string,
): Promise<Record<string, string>> {
  if (
    req.headers.origin !== origin ||
    req.headers["content-type"] !== "application/x-www-form-urlencoded"
  )
    throw new Rejection(403, "Submit this form from Relay.");
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > 4096) throw new Rejection(422, "Form too large.");
  }
  const fields = new URLSearchParams(body);
  if (fields.size !== new Set(fields.keys()).size || fields.has("path"))
    throw new Rejection(422, "Unexpected form fields.");
  return Object.fromEntries(fields);
}
async function post(v: Visit, req: IncomingMessage): Promise<Response> {
  const data = await form(req, v.origin);
  if (
    ["/api/demo", "/api/reset", "/api/create", "/api/join"].includes(v.path)
  ) {
    const response = redirect("/app");
    response.headers["Set-Cookie"] = cookie(
      v.secret,
      await enter(v, data),
      v.secure,
    );
    return response;
  }
  if (v.path !== "/api/action" || !v.user)
    throw new Rejection(403, "Sign in first.");
  return submit(v, v.user, data);
}
async function submit(
  v: Visit,
  user: NonNullable<User>,
  data: Record<string, string>,
): Promise<Response> {
  const { version, scope, input } = parseAction(user, data, v.secret);
  try {
    await mutate(v.store, v.secret, {
      ...user,
      wall: v.wall,
      version,
      command: input,
    });
    return redirect(input.action === "invite" ? "/app#new-seat" : "/app");
  } catch (error) {
    if (
      !(error instanceof Rejection) ||
      input.action !== "book" ||
      error.status === 403
    )
      throw error;
    const state = await current(v.store, user.id, v.wall);
    const form = bookingForm({ ...state, formKey: scope, draft: input });
    return page(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review booking · Relay</title><link rel="stylesheet" href="/dashboard.css"><main><h1>Review booking</h1><p role="alert" tabindex="-1" autofocus>${escape(error.message)} Review the start time and choices before retrying.</p>${form}<a href="/app">Refresh schedule</a></main></html>`,
      error.status,
    );
  }
}
function failure(error: unknown): Response {
  const known = error instanceof Rejection;
  const message = known
    ? error.message.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    : "Please try again shortly.";
  return page(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Booking update · Relay</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/status.css"><main><h1>Update paused</h1><p>${message}</p><a href="/app">Refresh schedule</a><a href="/">Home</a></main></html>`,
    known ? error.status : 503,
  );
}
/** Serve a single origin. No actor or campus ID is accepted from command fields. */
export function application(options: Options): Server {
  let minute = 0;
  let writes = 0;
  return createServer((req, res) => {
    const wall = Math.floor(Date.now() / 60000);
    if (wall !== minute) {
      minute = wall;
      writes = 0;
    }
    const visit = {
      ...options,
      wall,
      path: String(req.url).replace(/\?.*$/, ""),
      user: session(options.secret, req.headers.cookie ?? ""),
      origin:
        (options.secure ? "https://" : "http://") + String(req.headers.host),
    };
    if (req.method === "POST" && ++writes > 240) {
      res.writeHead(429, { ...headers, "Retry-After": "60" }).end();
      return;
    }
    if (!["GET", "HEAD", "POST"].includes(String(req.method))) {
      res.writeHead(405, { ...headers, Allow: "GET, HEAD, POST" }).end();
      return;
    }
    const result = req.method === "POST" ? post(visit, req) : view(visit);
    void result.catch(failure).then((response) => {
      res.writeHead(response.status, response.headers).end(response.body);
    });
  });
}
