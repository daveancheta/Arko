import { instruction, readEdits } from "../../studio/ai-models";

function configured() {
  return Boolean(
    process.env.ARKO_LAYOUT_URL &&
    process.env.ARKO_LAYOUT_KEY &&
    process.env.ARKO_LAYOUT_MODEL,
  );
}
export async function GET() {
  return Response.json(
    { available: configured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Keep credentials on the server. Bound cost per process even on repeated retries.
let minute = 0,
  calls = 0;
export async function POST(request: Request) {
  if (!configured()) return new Response(null, { status: 503 });
  const origin = request.headers.get("origin");
  if (
    !origin ||
    !URL.canParse(origin) ||
    new URL(origin).host !== request.headers.get("host") ||
    (request.headers.has("sec-fetch-site") &&
      request.headers.get("sec-fetch-site") !== "same-origin") ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.prompt !== "string" ||
    body.prompt.length > 1000 ||
    !Array.isArray(body.footprint) ||
    body.footprint.length !== 2 ||
    !body.footprint.every(
      (n: unknown) => typeof n === "number" && n > 0 && n <= 500,
    ) ||
    ![1, 2, 3, 4].includes(body.bedrooms) ||
    ![1, 2].includes(body.bathrooms) ||
    typeof body.office !== "boolean" ||
    typeof body.feedback !== "string" ||
    body.feedback.length > 300
  )
    return new Response(null, { status: 400 });
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) {
    minute = now;
    calls = 0;
  }
  if (++calls > 12) return new Response(null, { status: 429 });
  const { prompt, footprint, bedrooms, bathrooms, office, feedback } = body;
  try {
    const response = await fetch(process.env.ARKO_LAYOUT_URL!, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(35000)]),
      headers: {
        Authorization: "Bearer " + process.env.ARKO_LAYOUT_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.ARKO_LAYOUT_MODEL,
        max_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              instruction +
              " For this whole-house design always return exactly one layout edit with explicit rooms coordinates. The selected counts and office setting are authoritative. Return JSON only.",
          },
          {
            role: "user",
            content: JSON.stringify({
              request: prompt,
              footprint,
              bedrooms,
              bathrooms,
              office,
              feedback,
            }),
          },
        ],
      }),
    });
    if (!response.ok) throw Error();
    const edits = readEdits((await response.json()).choices[0].message.content);
    const edit = edits[0] as { action?: string; rooms?: unknown[] };
    if (
      edits.length !== 1 ||
      edit?.action !== "layout" ||
      !Array.isArray(edit.rooms)
    )
      throw Error();
    return Response.json({ rooms: edit.rooms });
  } catch {
    return new Response(null, { status: 502 });
  }
}
