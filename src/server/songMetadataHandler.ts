import { isUuid } from "../utils/songRequest";
import { lookupPair, matchesRecording, type Recording } from "../utils/songMetadata";

type Env = { GETSONGBPM_API_KEY?: string; SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string };
const text = (v: unknown) => typeof v === "string" && v.length <= 150 && !/\p{Cc}/u.test(v) ? v.trim() : "";
const reply = (status: number, records: Recording[] = []) =>
  Response.json({ records }, { status, headers: { "Cache-Control": "no-store" } });

export async function handleSongMetadata(request: Request, env: Env, send = fetch) {
  const enabled = !!(env.GETSONGBPM_API_KEY && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  if (request.method === "GET") return Response.json({ enabled }, { headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST" || request.headers.get("origin") !== new URL(request.url).origin) return reply(403);
  if (!env.GETSONGBPM_API_KEY || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503);
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ")) return reply(401);
  if (Number(request.headers.get("content-length") ?? Infinity) > 2048) return reply(413);
  const body = await request.json().catch(() => null);
  const song = { title: text(body?.title), artist: text(body?.artist) };
  if (!isUuid(body?.bookId) || !song.title || !song.artist) return reply(400);
  try {
    const auth = await send(new URL("/auth/v1/user", env.SUPABASE_URL), {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: token },
      signal: AbortSignal.timeout(6000), redirect: "manual",
    });
    if (!auth.ok || (await auth.json()).id !== body.bookId) return reply(403);
    const pair = lookupPair(song);
    const url = new URL("https://api.getsong.co/search/");
    url.searchParams.set("type", "both");
    url.searchParams.set("lookup", "song:" + pair.title + " artist:" + pair.artist);
    const response = await send(url, {
      headers: { "X-API-KEY": env.GETSONGBPM_API_KEY }, signal: AbortSignal.timeout(8000), redirect: "manual",
    });
    if (!response.ok) return reply(response.status === 429 ? 429 : 502);
    const data = await response.json();
    if (!Array.isArray(data?.search)) return reply(502);
    const records: Recording[] = [];
    for (const item of data.search) {
      const title = text(item?.title);
      const artist = text(item?.artist?.name);
      const bpm = typeof item?.tempo === "number" || /^\d{1,3}$/.test(text(item?.tempo)) ? Number(item.tempo) : NaN;
      if (!title || !artist || !matchesRecording(song, { title, artist }) ||
          !Number.isInteger(bpm) || bpm < 1 || bpm > 400) continue;
      const genres = Array.isArray(item.artist.genres) ? item.artist.genres.map(text).filter(Boolean).slice(0,5) : [];
      records.push({ title, artist, bpm, album: text(item.album?.title), genres });
      if (records.length === 6) break;
    }
    return reply(200, records);
  } catch {
    return reply(502);
  }
}
