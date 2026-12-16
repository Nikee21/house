import { getStore } from "@netlify/blobs";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default async (req) => {
  const store = getStore({ name: "plan", consistency: "strong" });

  if (req.method === "GET") {
    const cur = await store.get("current");
    return new Response(cur || "null", {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }

  if (req.method === "PUT" || req.method === "POST") {
    const key = process.env.EDIT_KEY;
    if (!key) return json({ error: "no_key_configured" }, 503);
    if ((req.headers.get("x-edit-key") || "") !== key) return json({ error: "bad_key" }, 401);

    const body = await req.text();
    if (body.length > 3_000_000) return json({ error: "too_large" }, 413);
    let d;
    try { d = JSON.parse(body); } catch { return json({ error: "bad_json" }, 400); }
    if (!d || typeof d !== "object" || !d.S || !Array.isArray(d.S.rooms) || !Array.isArray(d.F)) {
      return json({ error: "bad_plan" }, 400);
    }

    const prevRaw = await store.get("current");
    const prev = prevRaw ? JSON.parse(prevRaw) : null;
    if (prev && prev.savedAt && d.base !== prev.savedAt) {
      return json({ error: "conflict", savedAt: prev.savedAt }, 409);
    }
    if (prevRaw) await store.set("history/" + (prev.savedAt || Date.now()), prevRaw);

    const savedAt = Date.now();
    await store.set("current", JSON.stringify({ S: d.S, F: d.F, savedAt }));
    return json({ ok: true, savedAt });
  }

  return json({ error: "method_not_allowed" }, 405);
};

export const config = { path: "/api/plan" };
