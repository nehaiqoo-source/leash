import type { RequestHandler } from "express";

export interface PaidRoute {
  path: string;
  method: string;
  /** Human price, e.g. "1". */
  price: string;
  token: string;
  description?: string;
}

/** Serves GET /.well-known/leash.json: what this seller charges for, so agents can list it. */
export function wellKnown(routes: PaidRoute[]): RequestHandler {
  const body = { leash: 1, routes };
  return (_req, res) => {
    res.json(body);
  };
}
