// Placeholder until the dashboard (Task 11): proves the site reaches the API.
const el = document.getElementById("count")!;
fetch("/api/payments?limit=200")
  .then((r) => r.json())
  .then((b: { payments: unknown[] }) => (el.textContent = `${b.payments.length} confirmed payments recorded.`))
  .catch(() => (el.textContent = "API not reachable."));
