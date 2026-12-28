import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { route } from "./routes.js";
import { loadConfig } from "./config.js";
const config = loadConfig(process.env);
const html = readFileSync("dist/public/index.html", "utf8");
const css = readFileSync("dist/public/styles.css", "utf8");
createServer((request, response) => {
  const result = route(request.url ?? "", html, css);
  response.writeHead(result.status, result.headers).end(result.body);
}).listen(config.port, "0.0.0.0");
