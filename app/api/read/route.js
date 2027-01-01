import { NextResponse } from "next/server";
import { buildPrompt } from "../../../lib/prompt";

export const runtime = "nodejs";

// --- simple in-memory rate limit -------------------------------------------
// Per-IP cap so an open link can't run up a bill. In-memory resets on cold
// start, fine for this. For heavier needs, swap in Upstash/Redis.
const REQS = 6;
const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const rec = hits.get(ip) || { count: 0, start: now };
  if (now - rec.start > WINDOW_MS) {
    hits.set(ip, { count: 1, start: now });
    return false;
  }
  rec.count += 1;
  hits.set(ip, rec);
  return rec.count > REQS;
}

// Only this tool's own pages may call this endpoint. A script can fake the header,
// so this stops other websites, not a determined person. The limits below cap the cost.
// benkite.co serves this tool under /tinkering by proxying to this deployment,
// so pages there count as this tool's own pages too.
const HOME_HOSTS = ["benkite.co", "www.benkite.co"];
function sameSite(req) {
  try {
    const from = new URL(req.headers.get("origin")).host;
    return from === req.headers.get("host") || HOME_HOSTS.includes(from);
  } catch { return false; }
}

export async function POST(req) {
  if (!sameSite(req)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "You've run a few reads in a short window. Give it an hour and try again." },
      { status: 429 }
    );
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "Server isn't configured with an API key yet." },
      { status: 500 }
    );
  }

  // The browser sends answers only. The instructions to the model are written here.
  let system, user;
  try {
    const raw = await req.text();
    if (raw.length > 20000) {
      return NextResponse.json({ error: "That's a lot of text. Trim it and try again." }, { status: 413 });
    }
    const { answers, stories, extraContext, otherText, orgName, candid } = JSON.parse(raw);
    ({ system, user } = buildPrompt({ answers, stories, extraContext, otherText, orgName, candid }));
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        // Lets Anthropic retry a declined request on an earlier Sonnet in the same call.
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5-6",
        // The read is under 280 words. Sonnet 5.6 always thinks first and that
        // thinking counts here, so this leaves room for both. Worst case 4000 tokens.
        max_tokens: 4000,
        // Medium is Sonnet 5.6's default; set it so a change in defaults can't move it.
        output_config: { effort: "medium" },
        fallbacks: "default",
        system,
        messages: [{ role: "user", content: user }],
      }),
    });

    if (!r.ok) {
      console.error("read_failed", r.status, (await r.text()).slice(0, 300));
      return NextResponse.json(
        { error: "The model call failed." },
        { status: 502 }
      );
    }

    const data = await r.json();
    if (data.stop_reason === "refusal") {
      return NextResponse.json(
        { error: "The model declined this one. Try rewording your answers." },
        { status: 502 }
      );
    }
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();

    if (!text) return NextResponse.json({ error: "Empty read." }, { status: 502 });

    return NextResponse.json({ read: text });
  } catch (e) {
    return NextResponse.json({ error: "Something went wrong reaching the model." }, { status: 500 });
  }
}
