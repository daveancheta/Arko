import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ asset: string }> },
) {
  const { asset } = await params;
  const file =
    asset === "worker.js"
      ? "tesseract.js/dist/worker.min.js"
      : asset === "core.js"
        ? "tesseract.js-core/tesseract-core-lstm.wasm.js"
        : asset === "eng.traineddata.gz"
          ? "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"
          : null;
  if (!file) return new Response(null, { status: 404 });
  return new Response(
    await readFile(path.join(process.cwd(), "node_modules", file)),
    {
      headers: {
        "Content-Type": asset.endsWith(".js")
          ? "text/javascript"
          : "application/octet-stream",
        "Cache-Control": "public,max-age=86400",
      },
    },
  );
}
