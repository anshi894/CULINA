// Lightweight smoke test so CI (or you) can confirm the API responds.
const { app } = require("./server");

async function run() {
  // Spin up the Express app on a random port to avoid conflicts.
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;

  try {
    // A single health request is enough to prove the JSON store loaded.
    const response = await fetch(`http://localhost:${port}/api/health`);
    const payload = await response.json();
    console.log("Health check OK:", payload);
  } finally {
    // Whether the request passed or not, clean up the listener.
    server.close();
  }
}

run().catch((error) => {
  // Surface failures via non-zero exit codes so scripts can react.
  console.error("Smoke test failed:", error);
  process.exitCode = 1;
});
