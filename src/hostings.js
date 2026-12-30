// Keep the admin session on boxpace.in. Never forward visitor credentials or
// arbitrary paths to the Hostings origin.
const hostings = "https://boxpace-hostings-desk.wrysundae8192.chatgpt.site";
const resources = new Set(["/api/owner-invoices", "/api/team-session", "/api/data", "/api/invoices", "/desk-lock",
  "/billing/logo.png", "/billing/Regular.ttf", "/billing/Bold.ttf",
  "/valley.svg", "/retreat.svg", "/icon-180.png", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"]);
export function adminPath(path) {
  return path === "/admin" || path === "/admin/" || resources.has(path) ||
    /^\/_next\/static\/[a-zA-Z0-9_.\/-]+$/.test(path);
}
export async function admin(request) {
  const url = new URL(request.url);
  const path = url.pathname;
  const team = path === "/api/team-session";
  if (team && request.method !== "POST") return new Response(null,{status:405});
  const entry = team || path === "/admin" || path === "/admin/";
  const method = request.method;
  const headers = new Headers();
  const write = !["GET","HEAD"].includes(method);
  const fail = (status) => new Response("Unable to open the dashboard. Please reload /admin.", {
    status, headers: {"Cache-Control":"no-store"}
  });
  if (url.hostname !== "boxpace.in" && url.hostname !== "www.boxpace.in") return fail(404);
  if (write) {
    if (request.headers.get("Origin") !== url.origin) return fail(403);
    if (!(method === "POST" && (entry || path === "/desk-lock" || path === "/api/invoices" || path === "/api/owner-invoices")) &&
        !(method === "PUT" && path === "/api/data")) return fail(405);
    headers.set("Origin",hostings);
    headers.set("Content-Type",request.headers.get("Content-Type") || "");
  }
  const session = request.headers.get("Cookie")?.match(/(?:^|;\s*)(__Host-bpdesk=[a-f0-9-]{72})(?:;|$)/);
  if (session) headers.set("X-Boxpace-Session",session[1].split("=")[1]);
  headers.set("Accept",request.headers.get("Accept") || "*/*");
  const target = entry ? (write ? "/desk-login" : "/") : path;
  let upstream;
  try {
    upstream = await fetch(hostings + target, {
      method, headers, redirect:"manual", body:write ? request.body : undefined
    });
  } catch { return fail(502); }
  const out = new Headers({"Cache-Control":"private, no-store","Referrer-Policy":"same-origin",
    "X-Robots-Tag":"noindex, nofollow","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff"});
  if (upstream.status === 303 && write && (entry || path === "/desk-lock")) {
    const token = upstream.headers.get("Set-Cookie")?.match(/^__Host-bpdesk=([a-f0-9-]{72});/)?.[1];
    if (entry && !token) return fail(502);
    const lifetime = !entry ? "; Max-Age=0" : /Max-Age=2592000/i.test(upstream.headers.get("Set-Cookie")) ? "; Max-Age=2592000" : "";
    out.set("Set-Cookie","__Host-bpdesk="+(entry ? token : "")+"; Path=/; Secure; HttpOnly; SameSite=Lax"+lifetime);
    if (team) return new Response(null,{status:204,headers:out});
    out.set("Location","/admin");
    return new Response(null,{status:303,headers:out});
  }
  if (upstream.status >= 300 && upstream.status < 400) return fail(502);
  for (const key of ["Content-Type","Content-Security-Policy","Retry-After"]) {
    if (upstream.headers.has(key)) out.set(key, upstream.headers.get(key));
  }
  let body = upstream.body;
  if (method !== "HEAD" && entry && out.get("Content-Type")?.includes("text/html")) {
    const html = await upstream.text();
    body = html.replaceAll('action="/desk-login"', 'action="/admin"');
  }
  if (method === "GET" && path === "/manifest.webmanifest" && upstream.ok) {
    const manifest = await upstream.json();
    body = JSON.stringify({...manifest, id:"/admin", start_url:"/admin",scope:"/admin"});
  }
  return new Response(body,{status:upstream.status,headers:out});
}
