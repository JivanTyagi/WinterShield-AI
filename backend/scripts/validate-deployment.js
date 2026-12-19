import { validateBackend } from "./validate-backend.js";

const base = process.argv[2] || process.env.API_BASE_URL;
const origin = process.argv[3] || process.env.ALLOWED_ORIGIN;
function publicOrigin(value) {
  return URL.canParse(value) && new URL(value).protocol === "https:" && new URL(value).origin === value;
}
if (!base) {
  console.log("SKIPPED | Supply the deployed HTTPS API origin and optional frontend origin.");
  process.exitCode = 1;
} else if (!publicOrigin(base) || (origin && !publicOrigin(origin))) {
  console.log("FAIL | Use HTTPS origins without paths, credentials, queries or trailing slashes.");
  process.exitCode = 1;
} else if (!await validateBackend(base, console.log, Date.now(), { origin })) {
  process.exitCode = 1;
}
