import { UploadCloud } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";

export function FileDrop({
  input,
  label,
  file,
  onFile,
  disabled,
  children,
}: {
  input: RefObject<HTMLInputElement | null>;
  label: string;
  file?: File;
  onFile: (file?: File) => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="sp-file-drop"
      data-drag-over={over}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) {
          event.dataTransfer.dropEffect = "copy";
          setOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!disabled && event.dataTransfer.files[0])
          onFile(event.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,.json"
        aria-label={label}
        hidden
        disabled={disabled}
        onChange={(event) => {
          if (event.currentTarget.files?.[0])
            onFile(event.currentTarget.files[0]);
          event.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <UploadCloud size={15} aria-hidden="true" /> Choose a file
      </button>
      <p>{file?.name ?? "or drop a spreadsheet here"}</p>
      {children}
    </div>
  );
}
