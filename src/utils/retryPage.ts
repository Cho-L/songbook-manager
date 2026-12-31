type Chunk = { file: string; imports?: string[]; css?: string[]; isDynamicEntry?: boolean };
type Manifest = Record<string, Chunk>;

// Only retry files from this document's build. Mixing two React bundles
// after a deployment can split authentication and the live chat session.
export function retryAssets(manifest: Manifest, entry: string, name: string) {
  const route = manifest["src/pages/" + name + ".tsx"];
  if (manifest["index.html"]?.file !== entry || !route?.isDynamicEntry ||
      !/^assets\/[\w-]+\.js$/.test(route.file)) throw new Error("Unknown page build");
  const seen = new Set<Chunk>();
  const styles = new Set<string>();
  function visit(chunk: Chunk) {
    if (seen.has(chunk)) return;
    seen.add(chunk);
    for (const key of chunk.imports ?? []) visit(manifest[key]);
    for (const file of chunk.css ?? []) {
      if (!/^assets\/[\w-]+\.css$/.test(file)) throw new Error("Unknown stylesheet");
      styles.add(file);
    }
  }
  visit(route);
  return { file: route.file, styles: [...styles] };
}

async function ensureStyle(file: string) {
  const href = new URL("/" + file, location.origin);
  // Failed links may still have a CSSStyleSheet with inaccessible rules.
  const applied = Array.from(document.styleSheets).some(sheet => {
    if (sheet.href?.split("?")[0] !== href.href) return false;
    try { return sheet.cssRules.length > 0; } catch { return false; }
  });
  if (applied) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href.href + "?retry=" + Date.now();
  await new Promise<void>((resolve, reject) => {
    link.onload = () => resolve();
    link.onerror = () => { link.remove(); reject(new Error("Stylesheet unavailable")); };
    document.head.appendChild(link);
  });
}

export async function retryPage(name: string) {
  let path = "/src/pages/" + name + ".tsx";
  if (import.meta.env.PROD) {
    const response = await fetch("/assets/routes.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Page list unavailable");
    const entry = new URL(import.meta.url).pathname.slice(1);
    const assets = retryAssets(await response.json(), entry, name);
    await Promise.all(assets.styles.map(ensureStyle));
    path = "/" + assets.file;
  }
  // Chromium caches failed module fetches for the lifetime of the document.
  const url = path + "?retry=" + Date.now();
  const page = (await import(/* @vite-ignore */ url))[name];
  if (typeof page !== "function") throw new Error("Page unavailable");
  return page;
}
