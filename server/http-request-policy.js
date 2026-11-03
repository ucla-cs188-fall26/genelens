// Request admission policy only. The server retains registration, rate storage,
// committed authentication and session issuance timing.
export function createHttpRequestPolicy({port,rates,readEnvironment,now}) {
  const allowedOrigin = (origin) =>
    !origin ||
    readEnvironment().PUBLIC_ORIGIN === "*" ||
    [
      readEnvironment().PUBLIC_ORIGIN,
      `http://localhost:${port}`,
      `http://127.0.0.1:${port}`,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]
      .filter(Boolean)
      .includes(origin);
  function securityHeaders(req, res, next) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    if (!allowedOrigin(req.headers.origin))
      return res.status(403).json({ error: "Origin not allowed." });
    if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
    next();
  }
  function limited(req, res, next) {
    const k = req.ip + ":" + req.path,
      n = rates.get(k) || { time: now(), count: 0 };
    if (now() - n.time > 60000) {
      n.time = now();
      n.count = 0;
    }
    n.count++;
    rates.set(k, n);
    if (n.count > 30)
      return res
        .status(429)
        .json({ error: "Too many requests. Try again shortly." });
    next();
  }
  async function issueSession(res, token) {
    // Caller has already passed the canonical committed-auth barrier.
    res.cookie("biolens", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: readEnvironment().COOKIE_SECURE === "1",
      maxAge: 30 * 86400000,
      path: "/",
    });
  }
  return {allowedOrigin,securityHeaders,limited,issueSession};
}
