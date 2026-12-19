import { cpSync, mkdirSync, rmSync } from "node:fs";

// Make SAM copy only trusted source files, never the working tree or local dotenv files.
const target = ".sam-source";
rmSync(target, { recursive: true, force: true });
mkdirSync(target);
for (const path of ["package-lock.json", "package.json", "backend/package.json", "frontend/package.json"]) {
  cpSync(path, target + "/" + path);
}
cpSync("backend/src", target + "/backend/src", {
  recursive: true, filter: (path) => !path.split("/").at(-1).startsWith(".") && !/\.(pem|key|env)$/.test(path),
});
cpSync("infrastructure/Makefile", target + "/Makefile");
cpSync("infrastructure/package.mjs", target + "/package.mjs");
