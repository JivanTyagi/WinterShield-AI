import { once } from "node:events";
import { expect, test } from "vitest";
import app from "../backend/src/app.js";

test("Express returns 404 for an unknown route", async () => {
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/unknown`);
    expect(response.status).toBe(404);
  } finally {
    server.close();
  }
});
