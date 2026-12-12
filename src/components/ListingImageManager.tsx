import { useEffect, useRef, useState } from "react";
import { MAX_IMAGES, validateLocalImage } from "../domain/listing-images";
export function ListingImageManager({
  ids,
  read,
  store,
  onChange,
  disabled = false,
}: {
  ids: string[];
  read: (id: string) => Promise<Blob | null>;
  store: (id: string, blob: Blob) => Promise<void>;
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [active, setActive] = useState(""),
    [preview, setPreview] = useState("");
  const replace = useRef<number | null>(null),
    input = useRef<HTMLInputElement>(null);
  const show = ids.includes(active) ? active : ids[0];
  useEffect(() => {
    let cancelled = false,
      url = "";
    setPreview("");
    if (show)
      void read(show)
        .then(async (blob) => {
          if (!blob) throw Error("Image missing from local storage");
          const image = await createImageBitmap(blob, {
            resizeWidth: 360,
            resizeQuality: "high",
          });
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          canvas.getContext("2d")!.drawImage(image, 0, 0);
          image.close();
          const thumb = await new Promise<Blob | null>((r) =>
            canvas.toBlob(r, "image/png"),
          );
          if (!thumb) throw new Error("Could not prepare the image preview");
          if (!cancelled) {
            url = URL.createObjectURL(thumb);
            setPreview(url);
          }
        })
        .catch((e) => {
          if (!cancelled) setError((e as Error).message);
        });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [show, read]);
  async function upload(files: FileList | null) {
    if (!files) return;
    setBusy(true);
    setError("");
    const next = [...ids];
    try {
      for (const file of Array.from(files)) {
        try {
          if (replace.current === null && next.length >= MAX_IMAGES)
            throw Error("At most 9 uploaded images per product");
          const meta = await validateLocalImage(file);
          await store(meta.id, file);
          if (replace.current !== null) {
            next[replace.current] = meta.id;
            replace.current = null;
          } else if (!next.includes(meta.id)) next.push(meta.id);
          onChange([...next]);
          setActive(meta.id);
        } catch (e) {
          throw Error(file.name + ": " + (e as Error).message, { cause: e });
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      replace.current = null;
      if (input.current) input.current.value = "";
    }
  }
  return (
    <section className="sp-listing-images" aria-label="Product image manager">
      <h3>Product images</h3>
      <p>
        PNG or JPEG, up to 5 MiB each, 100–10000 pixels per side, at most 40
        megapixels. First image is primary. Amazon category image rules still
        need review.
      </p>
      <label className="sp-image-intake">
        <span aria-hidden="true">Choose photos</span>
        <small aria-hidden="true">
          {ids.length ? `${ids.length} in this draft` : "PNG or JPEG"}
        </small>
        <input
          ref={input}
          aria-label="Upload product images"
          type="file"
          accept="image/png,image/jpeg"
          multiple
          disabled={disabled || busy}
          onChange={(e) => void upload(e.target.files)}
        />
      </label>
      {busy && <p role="status">Checking and storing image…</p>}
      {error && <p role="alert">{error}</p>}
      {ids.length > 0 && (
        <figure className="sp-image-preview" aria-busy={!preview && !error}>
          {preview && (
            <img
              src={preview}
              alt={"Product image " + (ids.indexOf(show) + 1)}
              width={360}
              height={270}
            />
          )}
          <figcaption>
            {preview
              ? show === ids[0]
                ? "Primary image preview"
                : "Selected image preview"
              : error
                ? "Preview unavailable"
                : "Preparing preview…"}
          </figcaption>
        </figure>
      )}
      <ol className="sp-image-controls">
        {ids.map((id, i) => (
          <li key={id + ":" + i}>
            <button
              type="button"
              aria-pressed={show === id}
              onClick={() => setActive(id)}
            >
              {i === 0 ? "Primary image" : "Image " + (i + 1)}
            </button>
            <button
              type="button"
              disabled={disabled || busy || i === 0}
              onClick={() => onChange([id, ...ids.filter((_, n) => n !== i)])}
            >
              Make primary
            </button>
            <button
              type="button"
              disabled={disabled || busy || i === 0}
              onClick={() => {
                const next = [...ids];
                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                onChange(next);
              }}
            >
              Move image up
            </button>
            <button
              type="button"
              disabled={disabled || busy || i === ids.length - 1}
              onClick={() => {
                const next = [...ids];
                [next[i + 1], next[i]] = [next[i], next[i + 1]];
                onChange(next);
              }}
            >
              Move image down
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => {
                replace.current = i;
                input.current?.click();
              }}
            >
              Replace image
            </button>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => onChange(ids.filter((_, n) => n !== i))}
            >
              Remove image
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
