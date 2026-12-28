import { z } from "zod";
/** Reject invalid listener ports before binding. */
export function loadConfig(env: NodeJS.ProcessEnv): { port: number } {
  return {
    port: z.coerce
      .number()
      .int()
      .min(1)
      .max(65535)
      .default(8080)
      .parse(env["PORT"]),
  };
}
