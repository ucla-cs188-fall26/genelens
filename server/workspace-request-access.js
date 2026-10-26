import {sendWorkspaceJSON} from './workspace-json-publication.js';
// Shared HTTP/upgrade authority. Read the canonical database at request time;
// never retain a user, session or workspace snapshot across requests.
export function createWorkspaceRequestAccess({getDatabase}) {
  function session(req) {
    const db=getDatabase();
    const match = (req.headers.cookie || "").match(
        /(?:^|;\s*)biolens=([a-f0-9]{64})/,
      ),
      s = match && db.sessions[match[1]];
    return s && s.expires > Date.now() && db.users[s.userId]
      ? { ...s, token: match[1], user: db.users[s.userId] }
      : null;
  }
  function authorize(req, res, next) {
    const s = session(req);
    if (!s){
      res.status(401);return sendWorkspaceJSON(res,{ error: "Sign in to open this workspace." });
    }
    req.auth = s;
    next();
  }
  function workspace(req) {
    const db=getDatabase();
    const w = db.workspaces[req.params.id];
    if (!w || !w.members.includes(req.auth.userId)) {
      const e = new Error("Workspace not found.");
      e.status = 404;
      throw e;
    }
    if (req.method !== "GET" && w.owner !== req.auth.userId && w.roles?.[req.auth.userId] === "viewer" && !req.path.endsWith("/copy")) {
      const error = new Error("This project is read-only. Create your own copy to edit."); error.status = 403; throw error;
    }
    return w;
  }
  return {session,authorize,workspace};
}
