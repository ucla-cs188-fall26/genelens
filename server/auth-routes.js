// Explicit registration only; session/cookie/persistence ownership stays bootstrap-owned.
export function installAuthRoutes(app,{limited,session,publicUser,createUser,issueSession,getDatabase,bcrypt,peers,save}){
  app.get("/api/auth/me", (req, res) => {
    const s = session(req);
    res.json({ user: s ? publicUser(s.user) : null });
  });
  app.post("/api/auth/guest", limited, async (req, res) => {
    let s = session(req);
    if (s) return res.json({ user: publicUser(s.user) });
    const u = createUser("Researcher " + (Object.keys(getDatabase().users).length + 1));
    await issueSession(res, u);
    res.json({ user: publicUser(u) });
  });
  app.post("/api/auth/register", limited, async (req, res) => {
    const { email, password, name } = req.body;
    if (
      typeof email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 100 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 60
    )
      return res.status(400).json({
        error: "Use a valid email, name, and a password of 10–100 characters.",
      });
    const normalized = email.toLowerCase();
    if (Object.values(getDatabase().users).some((u) => u.email === normalized))
      return res.status(409).json({ error: "An account with this email already exists." });
    // Hash before mutating a guest or creating a user: a hashing failure must
    // leave the existing account usable. Recheck uniqueness after the await.
    const passwordHash = await bcrypt.hash(password, 12);
    if (Object.values(getDatabase().users).some((u) => u.email === normalized))
      return res.status(409).json({ error: "An account with this email already exists." });
    const s = session(req),
      u = s?.user.guest ? s.user : createUser(name, false);
    u.name = name;
    u.guest = false;
    u.email = normalized;
    u.passwordHash = passwordHash;
    await issueSession(res, u);
    res.json({ user: publicUser(u) });
  });
  app.post("/api/auth/login", limited, async (req, res) => {
    const { email, password } = req.body;
    const u = Object.values(getDatabase().users).find(
      (u) => u.email === String(email).toLowerCase(),
    );
    if (
      typeof password !== "string" ||
      password.length > 100 ||
      !u ||
      !(await bcrypt.compare(password, u.passwordHash || ""))
    )
      return res.status(401).json({ error: "Email or password is incorrect." });
    await issueSession(res, u);
    res.json({ user: publicUser(u) });
  });
  app.post("/api/auth/logout", async (req, res) => {
    const s = session(req);
    if (s) {
      delete getDatabase().sessions[s.token];
      for (const peer of peers.values())
        if (peer.token === s.token) peer.socket.close(4001, "Signed out");
      await save({ auth: true });
    }
    res.clearCookie("biolens", { path: "/" });
    res.json({ ok: true });
  });
}
