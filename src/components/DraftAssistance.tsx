import { useEffect, useRef, useState } from "react";
import { request } from "../api";
import type { ListingData } from "../domain/listing-types";
import { attributeText, textAttribute } from "./ListingFields";
import { backendTerms } from "../domain/research";
type Suggestion = {
  title?: string;
  bullets?: string[];
  description?: string;
  keywords?: string[];
  aplusText?: string;
  observations?: {
    type: string;
    value: string;
    confidence: string;
    uncertainty: string;
  }[];
  uncertainties?: string[];
};
export function DraftAssistance({
  data,
  disabled,
  readImage,
  onApply,
}: {
  data: ListingData;
  disabled: boolean;
  readImage?: () => Promise<Blob | null>;
  onApply: (changes: Record<string, unknown>) => void;
}) {
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [suggestion, setSuggestion] = useState<Suggestion | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [extraFacts, setExtraFacts] = useState(""),
    [source, setSource] = useState(""),
    [snapshot, setSnapshot] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const dataKey = JSON.stringify(data);
  useEffect(() => {
    requestId.current = crypto.randomUUID();
  }, [dataKey]);
  async function generate(task: "listing_copy" | "vision") {
    const inputSnapshot = JSON.stringify(data);
    setBusy(true);
    setError("");
    try {
      const attributes = Object.fromEntries(
        Object.entries(data.attributes)
          .slice(0, 25)
          .map(([k, v]) => [k.slice(0, 80), JSON.stringify(v).slice(0, 300)]),
      );
      const images: string[] = [];
      if (task === "vision") {
        const blob = await readImage?.();
        if (!blob) throw Error("Select an actual product image first");
        const image = await createImageBitmap(blob, {
            resizeWidth: 512,
            resizeQuality: "high",
          }),
          canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext("2d")!.drawImage(image, 0, 0);
        image.close();
        const encoded = canvas.toDataURL("image/png");
        if (encoded.length > 175000)
          throw Error(
            "Choose a less complex image for the bounded AI analysis",
          );
        images.push(encoded);
      }
      const r = await request<{
        result: Suggestion;
        provider: string;
        model: string;
      }>(
        "/api/listings/draft-assist",
        {
          requestId: requestId.current,
          task,
          consent: true,
          facts: {
            title: attributeText(data, "item_name") || data.name,
            description: (
              attributeText(data, "product_description") +
              "\n" +
              extraFacts
            ).slice(0, 5000),
            bullets: Array.isArray(data.attributes.bullet_point)
              ? data.attributes.bullet_point
                  .slice(0, 10)
                  .map((v) =>
                    String((v as { value?: unknown }).value ?? "").slice(
                      0,
                      500,
                    ),
                  )
              : [],
            attributes,
            category: data.productType,
            marketplace: data.marketplace,
            competitorInfo: "",
          },
          images,
        },
        "POST",
      );
      setSuggestion(r.result);
      setSnapshot(inputSnapshot);
      setSelected([]);
      setSource(r.provider + " · " + r.model);
      requestId.current = crypto.randomUUID();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel bulk-section">
      <summary>Optional AI assistance</summary>
      <p>
        Manual editing always works. Only an explicit request sends these facts
        or a chosen image to a configured provider and uses the owner's approved
        allowance. Unsubmitted draft facts and results are not saved to Research
        or the server result cache. Provider retention terms still apply.
      </p>
      <label>
        Additional verified product facts
        <textarea
          value={extraFacts}
          maxLength={2000}
          onChange={(e) => {
            setExtraFacts(e.target.value);
            requestId.current = crypto.randomUUID();
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        I approve sending supplied facts or the selected image for this budgeted
        assistance request
      </label>
      <button
        type="button"
        disabled={disabled || busy || !consent || !data.name}
        onClick={() => void generate("listing_copy")}
      >
        Generate with AI
      </button>
      <button
        type="button"
        disabled={disabled || busy || !consent || !readImage}
        onClick={() => void generate("vision")}
      >
        Suggest visible image attributes
      </button>
      {busy && (
        <p role="status">
          Waiting for provider response; your manual values are preserved…
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {suggestion && (
        <>
          <p>
            Suggestions only · {source}. Check every claim before applying.
            Nothing has changed yet.
          </p>
          {snapshot !== JSON.stringify(data) && (
            <p role="alert">
              The product changed after this request. Generate fresh suggestions
              before applying replacements.
            </p>
          )}
          {(
            [
              "title",
              "bullets",
              "description",
              "keywords",
              "aplusText",
            ] as const
          )
            .filter((k) => suggestion[k] !== undefined)
            .map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, key]
                        : selected.filter((k) => k !== key),
                    )
                  }
                />
                Replace {key}
                <pre style={{ whiteSpace: "pre-wrap" }}>
                  {Array.isArray(suggestion[key])
                    ? (suggestion[key] as string[]).join("\n")
                    : String(suggestion[key])}
                </pre>
              </label>
            ))}
          {suggestion.observations?.map((o, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={selected.includes("observation:" + i)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, "observation:" + i]
                      : selected.filter((k) => k !== "observation:" + i),
                  )
                }
              />
              {o.type}: {o.value} · {o.confidence}. {o.uncertainty}
            </label>
          ))}
          {suggestion.uncertainties?.map((u, i) => (
            <p key={i}>{u}</p>
          ))}
          <button
            type="button"
            disabled={
              disabled ||
              busy ||
              !selected.length ||
              snapshot !== JSON.stringify(data)
            }
            onClick={() => {
              const changes: Record<string, unknown> = {};
              if (selected.includes("title"))
                changes["attributes.item_name"] = textAttribute(
                  suggestion.title!,
                );
              if (selected.includes("bullets"))
                changes["attributes.bullet_point"] = suggestion.bullets!.map(
                  (value) => ({ value }),
                );
              if (selected.includes("description"))
                changes["attributes.product_description"] = textAttribute(
                  suggestion.description!,
                );
              if (selected.includes("keywords")) {
                changes.keywords = [
                  ...new Set([...data.keywords, ...suggestion.keywords!]),
                ];
                changes["attributes.generic_keyword"] = textAttribute(
                  backendTerms(suggestion.keywords!),
                );
              }
              const notes = suggestion.observations
                ?.filter((_, i) => selected.includes("observation:" + i))
                .map(
                  (o) =>
                    o.type +
                    ": " +
                    o.value +
                    " (seller reviewed; " +
                    o.uncertainty +
                    ")",
                );
              if (notes?.length || selected.includes("aplusText"))
                changes.notes = [
                  data.notes,
                  ...(notes ?? []),
                  ...(selected.includes("aplusText")
                    ? ["A+ text draft (not published): " + suggestion.aplusText]
                    : []),
                ]
                  .filter(Boolean)
                  .join("\n");
              onApply(changes);
              setSuggestion(null);
              setSelected([]);
            }}
          >
            Apply only approved suggestions
          </button>
          <button
            type="button"
            onClick={() => {
              setSuggestion(null);
              setSelected([]);
            }}
          >
            Reject all suggestions
          </button>
        </>
      )}
    </details>
  );
}
