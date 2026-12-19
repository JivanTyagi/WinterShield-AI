import { cpSync } from "node:fs";
import { join } from "node:path";

const output = process.argv[2];
// npm resolves LangGraph SDK's optional browser peers from the frontend workspace.
const exclude = new Set(["backend", "react", "react-dom", "scheduler"].map(name => join("node_modules", name)));
cpSync("backend", join(output, "backend"), { recursive: true });
cpSync("node_modules", join(output, "node_modules"), {
  recursive: true,
  filter: path => !exclude.has(path),
});
