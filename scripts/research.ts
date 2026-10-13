import { mkdir, writeFile } from "node:fs/promises";
const root = "https://help.sellerboard.com/";
const html = await (await fetch(root)).text();
const links = [...html.matchAll(/href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/g)]
  .filter(
    (m) =>
      m[1].startsWith(root) && !["Contact us", "Demo account"].includes(m[2]),
  )
  .map((m) => ({ url: m[1], label: m[2].trim() }));
const unique = [...new Map(links.map((l) => [l.url, l])).values()];
const inventory = [];
for (const link of unique) {
  try {
    const response = await fetch(link.url);
    const page = await response.text();
    const headings = [
      ...page.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/g),
    ].map((m) =>
      m[1]
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .trim(),
    );
    const images = [
      ...page.matchAll(
        /(?:src|data-src)=["']([^"']+\.(?:png|jpg|webp)[^"']*)["']/g,
      ),
    ]
      .map((m) => m[1])
      .filter((u) => u.includes("/uploads/"));
    inventory.push({
      ...link,
      status: response.status,
      headings,
      images: [...new Set(images)],
    });
    console.log(
      JSON.stringify({
        label: link.label,
        url: link.url,
        status: response.status,
        headings,
      }),
    );
  } catch (error) {
    inventory.push({ ...link, error: (error as Error).message });
  }
}
await mkdir("docs/reference", { recursive: true });
await writeFile(
  "docs/reference/public-inventory.json",
  JSON.stringify(
    {
      inspectedAt: "2026-10-13",
      method:
        "Public HTTP retrieval of article titles, headings and screenshot URLs. This is not private-interface inspection.",
      articles: inventory,
    },
    null,
    2,
  ),
);
