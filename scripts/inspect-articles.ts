import { readFile } from "node:fs/promises";
const inventory = JSON.parse(
  await readFile("docs/reference/public-inventory.json", "utf8"),
) as { articles: { label: string; url: string; images: string[] }[] };
for (const label of [
  "Products",
  "PPC Dashboard",
  "Inventory planner",
  "General settings",
]) {
  const article = inventory.articles.find((a) => a.label === label);
  if (!article) continue;
  const page = await (await fetch(article.url)).text();
  const main = page.match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? page;
  const text = main
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/&#8217;/g, "'")
    .replace(/&amp;/g, "&");
  console.log(
    JSON.stringify({
      label,
      url: article.url,
      text: text.slice(0, 15000),
      images: article.images,
    }),
  );
}
