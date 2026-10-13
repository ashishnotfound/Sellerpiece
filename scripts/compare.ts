import { readFile, writeFile, mkdir } from "node:fs/promises";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
const [reference, implementation, output = "artifacts/visual-diff"] =
  process.argv.slice(2);
if (!reference || !implementation)
  throw new Error(
    "Usage: npm run visual:compare -- reference.png implementation.png [output-folder]",
  );
const a = PNG.sync.read(await readFile(reference)),
  b = PNG.sync.read(await readFile(implementation));
await mkdir(output, { recursive: true });
if (a.width !== b.width || a.height !== b.height) {
  await writeFile(
    output + "/report.json",
    JSON.stringify(
      {
        status: "dimensions-differ",
        reference: { width: a.width, height: a.height },
        implementation: { width: b.width, height: b.height },
        note: "No automatic resizing: unequal viewports are not a valid pixel comparison.",
      },
      null,
      2,
    ),
  );
  console.log("Dimensions differ; see " + output + "/report.json");
  process.exitCode = 1;
} else {
  const diff = new PNG({ width: a.width, height: a.height });
  const pixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: 0.1,
    includeAA: false,
  });
  const ratio = pixels / (a.width * a.height);
  await writeFile(output + "/diff.png", PNG.sync.write(diff));
  await writeFile(
    output + "/report.json",
    JSON.stringify(
      {
        status: "compared",
        width: a.width,
        height: a.height,
        differentPixels: pixels,
        differencePercent: ratio * 100,
        reference,
        implementation,
        note: "Differences include independent fixture content, original identity and accessibility contrast changes. This report does not certify visual parity.",
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      differentPixels: pixels,
      differencePercent: ratio * 100,
      output,
    }),
  );
}
