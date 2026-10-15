import { parseLocalImport } from "./local-import";
self.onmessage = async (
  e: MessageEvent<{
    data: ArrayBuffer;
    filename: string;
    marketplace: "IN" | "US";
  }>,
) => {
  try {
    self.postMessage({
      result: await parseLocalImport(
        e.data.data,
        e.data.filename,
        e.data.marketplace,
      ),
    });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
