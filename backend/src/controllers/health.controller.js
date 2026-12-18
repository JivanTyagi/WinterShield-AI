export function getHealth(req, res) {
  res.set("Cache-Control", "no-store");
  res.json({
    status: "ok",
    application: "WinterShield AI",
    timestamp: new Date().toISOString(),
  });
}
