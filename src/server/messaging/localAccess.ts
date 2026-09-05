import type { RequestHandler } from "express";

export function isLocalMessagingRequest(address: string | undefined, host: string | undefined, origin?: string, fetchSite?: string): boolean {
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address || "")) return false;
  try {
    const target = new URL(`http://${host || ""}`);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) return false;
    if (fetchSite === "cross-site") return false;
    if (origin) {
      const source = new URL(origin);
      if (!["http:", "https:"].includes(source.protocol) || source.host !== target.host) return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Check the actual socket, not forwarded headers controlled by a remote client.
export const requireLocalMessagingAccess: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!isLocalMessagingRequest(req.socket.remoteAddress, req.get("host"), req.get("origin"), req.get("sec-fetch-site"))) {
    res.status(403).json({ error: "Private MAX controls are available only from the local MAX app." });
    return;
  }
  next();
};
