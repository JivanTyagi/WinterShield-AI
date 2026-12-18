import "dotenv/config";
import app from "./app.js";

const port = process.env.PORT || 5000;

app.listen(port, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`Backend running at http://127.0.0.1:${port}`);
});
