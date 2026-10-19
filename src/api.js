export async function api(url, body, options = {}) {
  const r = await fetch("/api" + url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(options.signal ? {signal:options.signal} : {}),
  });
  const j = await r.json();
  if (!r.ok) {
    const error = new Error(j.error || "Request failed");
    error.workspace = j.workspace;
    error.conflict = j.conflict;
    error.status = r.status;
    throw error;
  }
  return j;
}
export function download(name, text, type = "application/json") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
