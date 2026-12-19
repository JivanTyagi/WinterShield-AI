export function apiOrigin(value, production) {
  if (!value) return "";
  const url = new URL(value);
  if (!["", "/", "/api", "/api/"].includes(url.pathname) || url.username || url.password ||
      url.search || url.hash || !["http:", "https:"].includes(url.protocol) ||
      (production && (url.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
    throw Error("Set VITE_API_BASE_URL to the public API HTTPS origin.");
  }
  return url.origin;
}
