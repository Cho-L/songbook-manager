import { isUuid, makeRequesterKey } from "../utils/songRequest";
import { json, readSubmitBody, rpc, type SongRequestEnv } from "./songRequestHandler";

export async function handleLivePoll(request: Request, env: SongRequestEnv, fetcher = fetch) {
  const url = new URL(request.url);
  const book = url.searchParams.get("book")?.toLowerCase();
  if (!isUuid(book)) return json(400,{error:"book"});
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json(503,{error:"unavailable"});
  const args: Record<string, unknown> = {p_book:book,p_id:null,p_choice:null,p_voter:null,p_network:null};
  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json(403,{error:"origin"});
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return json(415,{error:"type"});
    const input = await readSubmitBody(request);
    if ("code" in input) return json(400,{error:"body"});
    try {
      const {id,choice,token} = JSON.parse(input.text);
      if (!isUuid(id) || !isUuid(token) || !Number.isInteger(choice) || choice<1 || choice>5) return json(400,{error:"input"});
      const scope = book + ":" + id.toLowerCase();
      const salt = env.REQUEST_HASH_SALT || env.SUPABASE_SERVICE_ROLE_KEY;
      args.p_id = id;
      args.p_choice = choice;
      args.p_voter = await makeRequesterKey(token.toLowerCase(),"vote:"+scope,salt);
      args.p_network = await makeRequesterKey(request.headers.get("CF-Connecting-IP") ?? "unknown","rate:"+scope,salt);
    } catch { return json(400,{error:"input"}); }
  } else if (request.method !== "GET") return json(405,{error:"method"},{Allow:"GET, POST"});
  try {
    return json(200, await rpc(env,fetcher,"live_poll",args));
  } catch { return json(503,{error:"unavailable"}); }
}
