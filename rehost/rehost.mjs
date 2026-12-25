// rehost/list.json:   [{ "slug": "white-chicken-chili", "url": "https://…" }]
// rehost/result.json: [{ slug, url, ok, path | why }]
// Nothing is ever overwritten, and a page that isn't really a picture (an error
// page, an expired link, a phone's edit file) is reported, not saved.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const KINDS = [
  ["jpg", (b) => b[0] === 0xff && b[1] === 0xd8],
  ["png", (b) => b.subarray(1, 4).toString() === "PNG"],
  ["webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
];
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

async function one({ slug, url, name = "food" }) {
  let why = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "image/jpeg,image/png,image/webp" }, signal: AbortSignal.timeout(40_000) });
      if (!res.ok) why = `the site answered ${res.status}`;
      else {
        const bytes = Buffer.from(await res.arrayBuffer());
        const ext = KINDS.find(([, is]) => is(bytes))?.[0];
        if (!ext) return { slug, url, ok: false, why: "not a picture" };
        if (bytes.length < 8_000) return { slug, url, ok: false, why: `too small (${bytes.length} bytes)` };
        const dir = `photos/${slug}`;
        mkdirSync(dir, { recursive: true });
        let path = `${dir}/${name}.${ext}`;
        for (let i = 2; existsSync(path) && !readFileSync(path).equals(bytes); i++) path = `${dir}/${name}-${i}.${ext}`;
        writeFileSync(path, bytes);
        return { slug, url, ok: true, path };
      }
    } catch (e) {
      why = e.name === "TimeoutError" ? "the site didn't answer" : e.message;
    }
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  return { slug, url, ok: false, why };
}

const todo = JSON.parse(readFileSync("rehost/list.json", "utf8"));
const done = [];
// A few at a time: these are other people's servers.
await Promise.all(Array.from({ length: 4 }, async () => { for (let t; (t = todo.shift()); ) done.push(await one(t)); }));
done.sort((a, b) => a.slug.localeCompare(b.slug));
writeFileSync("rehost/result.json", JSON.stringify(done, null, 1) + "\n");
console.log(`${done.filter((d) => d.ok).length} saved, ${done.filter((d) => !d.ok).length} not.`);
for (const d of done) if (!d.ok) console.log(`- ${d.slug}: ${d.why} (${d.url})`);
