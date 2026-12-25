// One-time: step photos. Saves as it goes and stops itself in time to commit.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const KINDS = [
  ["jpg", (b) => b[0] === 0xff && b[1] === 0xd8],
  ["png", (b) => b.subarray(1, 4).toString() === "PNG"],
  ["webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
];
const END = Date.now() + 4 * 60_000;
const OUT = "rehost/result.json";
const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).filter((d) => d.ok) : [];
const have = new Set(done.map((d) => d.url));
let todo = JSON.parse(readFileSync("rehost/list.json", "utf8")).filter((t) => !have.has(t.url));
const why = {};
async function one({ slug, url, name }) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return void (why[url] = `the site answered ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    const ext = KINDS.find(([, is]) => is(bytes))?.[0];
    if (!ext) return void (why[url] = "not a picture");
    mkdirSync(`photos/${slug}`, { recursive: true });
    const path = `photos/${slug}/${name}.${ext}`;
    writeFileSync(path, bytes);
    done.push({ slug, url, ok: true, path });
    console.log(`${name} ${slug} ${bytes.length} in ${Date.now() - t0} ms`);
  } catch (e) {
    why[url] = e.name === "TimeoutError" ? "no answer in 25 s" : `${e.message} ${e.cause?.code ?? ""}`;
    console.log(`${name} ${slug} FAILED ${why[url]}`);
  }
}
while (todo.length && Date.now() < END) {
  const q = [...todo];
  await Promise.all(Array.from({ length: 1 }, async () => { for (let t; Date.now() < END && (t = q.shift()); ) await one(t); }));
  const ok = new Set(done.map((d) => d.url));
  todo = todo.filter((t) => !ok.has(t.url));
  if (todo.length) await new Promise((r) => setTimeout(r, 5000));
}
writeFileSync(OUT, JSON.stringify([...done, ...todo.map((t) => ({ ...t, ok: false, why: why[t.url] ?? "not reached" }))], null, 1) + "\n");
console.log(`${done.length} saved, ${todo.length} not.`);
// second pass
// third pass
