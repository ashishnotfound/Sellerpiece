import type { ListingData } from "../domain/listing-types";
import { fieldValue } from "../domain/mass-editor";
export const attributeFields = [
  ["brand", "Brand"],
  ["manufacturer", "Manufacturer"],
  ["manufacturer_contact_information", "Manufacturer address"],
  ["packer_contact_information", "Packer name and address"],
  ["country_of_origin", "Country of origin"],
  ["hsn_code", "HSN classification"],
  ["color", "Color"],
  ["size", "Size"],
  ["material", "Material"],
  ["externally_assigned_product_identifier", "Product ID"],
  ["supplier_declared_dg_hz_regulation", "Dangerous goods classification"],
] as const;
export function attributeText(data: ListingData, key: string) {
  const value = data.attributes[key];
  return Array.isArray(value)
    ? String((value[0] as { value?: unknown })?.value ?? "")
    : "";
}
export function textAttribute(text: string) {
  return text ? [{ value: text }] : [];
}
export function ListingFields({
  data,
  onChange,
  shared = false,
}: {
  data: ListingData;
  onChange: (field: string, value: unknown) => void;
  shared?: boolean;
}) {
  const attrs = (key: string, value: unknown) =>
    onChange("attributes." + key, value);
  const fulfillment = data.attributes.fulfillment_availability as
    { quantity?: number; fulfillment_channel_code?: string }[] | undefined;
  const offer = data.attributes.purchasable_offer as
    | {
        currency?: string;
        our_price?: { schedule: { value_with_tax: number }[] }[];
      }[]
    | undefined;
  return (
    <div className="listing-form-grid">
      {!shared && (
        <>
          <label>
            Listing title
            <input
              aria-label="Listing title"
              maxLength={500}
              value={attributeText(data, "item_name")}
              onChange={(e) =>
                attrs("item_name", textAttribute(e.target.value))
              }
            />
          </label>
          <label>
            Product description
            <textarea
              aria-label="Product description"
              rows={4}
              maxLength={5000}
              value={attributeText(data, "product_description")}
              onChange={(e) =>
                attrs("product_description", textAttribute(e.target.value))
              }
            />
          </label>
          <label>
            Bullet points — one per line
            <textarea
              aria-label="Product bullet points"
              rows={6}
              value={
                Array.isArray(data.attributes.bullet_point)
                  ? data.attributes.bullet_point
                      .map((v) =>
                        String((v as { value?: unknown }).value ?? ""),
                      )
                      .join("\n")
                  : ""
              }
              onChange={(e) =>
                attrs(
                  "bullet_point",
                  e.target.value.split("\n").map((value) => ({ value })),
                )
              }
            />
          </label>
          <label>
            Backend search terms
            <textarea
              aria-label="Backend search terms"
              maxLength={1000}
              value={attributeText(data, "generic_keyword")}
              onChange={(e) =>
                attrs("generic_keyword", textAttribute(e.target.value))
              }
            />
          </label>
          <label>
            Research keywords — one per line
            <textarea
              aria-label="Draft keyword phrases"
              value={data.keywords.join("\n")}
              onChange={(e) =>
                onChange("keywords", e.target.value.split("\n").filter(Boolean))
              }
            />
          </label>
        </>
      )}
      {attributeFields.map(([key, label]) => (
        <label key={key}>
          {shared ? "Shared " : ""}
          {label}
          <input
            aria-label={(shared ? "Shared " : "") + label}
            maxLength={300}
            value={attributeText(data, key)}
            onChange={(e) => attrs(key, textAttribute(e.target.value))}
          />
        </label>
      ))}
      <label>
        {shared ? "Default " : ""}Price
        <input
          aria-label={shared ? "Default price" : "Price"}
          type="number"
          min="0"
          step="0.01"
          value={
            offer?.[0]?.our_price?.[0]?.schedule?.[0]?.value_with_tax ?? ""
          }
          onChange={(e) =>
            attrs(
              "purchasable_offer",
              e.target.value === ""
                ? []
                : [
                    {
                      currency: data.marketplace === "IN" ? "INR" : "USD",
                      our_price: [
                        {
                          schedule: [
                            { value_with_tax: Number(e.target.value) },
                          ],
                        },
                      ],
                    },
                  ],
            )
          }
        />
      </label>
      <label>
        {shared ? "Default " : ""}Quantity
        <input
          aria-label={shared ? "Default quantity" : "Quantity"}
          type="number"
          min="0"
          step="1"
          value={fulfillment?.[0]?.quantity ?? ""}
          onChange={(e) =>
            attrs("fulfillment_availability", [
              {
                fulfillment_channel_code:
                  fulfillment?.[0]?.fulfillment_channel_code ?? "DEFAULT",
                ...(e.target.value === ""
                  ? {}
                  : { quantity: Number(e.target.value) }),
              },
            ])
          }
        />
      </label>
      <label>
        Fulfillment channel
        <input
          aria-label={
            shared ? "Shared fulfillment channel" : "Fulfillment channel"
          }
          value={fulfillment?.[0]?.fulfillment_channel_code ?? ""}
          placeholder="DEFAULT or schema-supported channel"
          onChange={(e) =>
            attrs("fulfillment_availability", [
              { ...fulfillment?.[0], fulfillment_channel_code: e.target.value },
            ])
          }
        />
      </label>
      <label>
        Product ID exemption
        <select
          aria-label={
            shared ? "Shared product ID exemption" : "Product ID exemption"
          }
          value={String(
            (
              data.attributes
                .supplier_declared_has_product_identifier_exemption as {
                value?: boolean;
              }[]
            )?.[0]?.value ?? "",
          )}
          onChange={(e) =>
            attrs(
              "supplier_declared_has_product_identifier_exemption",
              e.target.value === ""
                ? []
                : [{ value: e.target.value === "true" }],
            )
          }
        >
          <option value="">Not specified</option>
          <option value="true">Seller has applicable exemption</option>
          <option value="false">Product ID provided</option>
        </select>
      </label>
      <p className="listing-muted">
        These are editable draft values. The selected Amazon product-type schema
        controls accepted fields, selectors, units, exemptions, dimensions, tax
        and compliance requirements. Use Additional attributes for
        category-specific structures.
      </p>
      <AdditionalAttributes
        key={data.productType}
        data={data}
        onChange={onChange}
      />
    </div>
  );
}
import { useState } from "react";
function AdditionalAttributes({
  data,
  onChange,
}: {
  data: ListingData;
  onChange: (field: string, value: unknown) => void;
}) {
  const [key, setKey] = useState("item_dimensions"),
    [raw, setRaw] = useState(""),
    [error, setError] = useState("");
  return (
    <div>
      <label>
        Additional attribute name
        <input
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setRaw("");
          }}
        />
      </label>
      <label>
        Additional attribute JSON
        <textarea
          aria-label="Additional attribute JSON"
          rows={5}
          value={
            raw ||
            JSON.stringify(
              fieldValue(data, "attributes." + key) ?? null,
              null,
              2,
            )
          }
          onChange={(e) => setRaw(e.target.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          try {
            onChange("attributes." + key, JSON.parse(raw || "null"));
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Apply additional attribute
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
