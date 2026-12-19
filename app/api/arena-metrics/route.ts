import { getArenaAnswersFile, getArenaMetrics } from "@/lib/arena";

export async function GET(request: Request) {
  const download = new URL(request.url).searchParams.get("download") === "1";

  if (download) {
    return new Response(`${JSON.stringify(getArenaAnswersFile(), null, 2)}\n`, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="answers.json"',
      },
    });
  }

  return Response.json(getArenaMetrics());
}
