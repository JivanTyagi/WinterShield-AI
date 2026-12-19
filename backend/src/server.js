import "dotenv/config";
import { createApp } from "./app.js";

const app = createApp();

const port = process.env.PORT || 5000;

const server = app.listen(port, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`Backend running at http://127.0.0.1:${port}`);
});

server.headersTimeout = 10000;
server.requestTimeout = 15000;
