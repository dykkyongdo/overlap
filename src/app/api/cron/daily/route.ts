import { connection } from "next/server";
import { isProduction } from "@/lib/config";
import { runDailyJobs } from "@/lib/flows";

// Vercel Cron calls this once a day (see vercel.json): day-before reminders,
// next-day "how was it?" follow-ups, and tidying up expired passes.
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.

export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (secret ? auth !== `Bearer ${secret}` : isProduction) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await runDailyJobs();
  console.log("[cron daily]", result);
  return Response.json(result);
}
