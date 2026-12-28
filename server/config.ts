import { z } from "zod";
/** Reject invalid listener ports before binding. */
export function loadConfig(env: NodeJS.ProcessEnv): {
  port: number;
  secure: boolean;
  secret: string | undefined;
} {
  const secure = env["NODE_ENV"] === "production";
  if (secure)
    z.object({
      PGHOST: z.string().min(1),
      PGUSER: z.string().min(1),
      PGDATABASE: z.string().min(1),
      PGPASSWORD: z.string().min(1),
      SESSION_SECRET: z.string().min(32),
    }).parse(env);
  return {
    secure,
    secret: env["SESSION_SECRET"],
    port: z.coerce
      .number()
      .int()
      .min(1)
      .max(65535)
      .default(8080)
      .parse(env["PORT"]),
  };
}
