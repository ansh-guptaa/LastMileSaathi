export type ExtractedFieldKey = "invoiceNumber" | "invoiceDate" | "gstin" | "hsn" | "declaredValue" | "weightT" | "packageCount" | "vehicleNumber" | "commodity";
export interface ExtractedField { readonly key: ExtractedFieldKey; readonly label: string; readonly value?: string; readonly confidence: "HIGH" | "MEDIUM" | "MISSING"; readonly source: "OCR" | "NATIVE_PDF_TEXT" | "PARSER"; readonly rawSpan?: string; }
export interface DocumentExtractionResult { readonly fileName: string; readonly source: "OCR" | "NATIVE_PDF_TEXT"; readonly rawText: string; readonly fields: readonly ExtractedField[]; }

const field = (key: ExtractedFieldKey, label: string, value: string | undefined, source: ExtractedField["source"], rawSpan?: string): ExtractedField => ({ key, label, value, confidence: value ? (key === "commodity" ? "MEDIUM" : "HIGH") : "MISSING", source, rawSpan });
const one = (pattern: RegExp, text: string) => text.match(pattern)?.[1]?.trim();

export function validateDocumentFile(file: File): string | undefined {
  const allowed = new Map([["application/pdf", ".pdf"], ["image/png", ".png"], ["image/jpeg", ".jpg,.jpeg"]]);
  const name = file.name.toLowerCase();
  const extensions = allowed.get(file.type);
  if (!extensions || !extensions.split(",").some((extension) => name.endsWith(extension))) return "Only PDF, PNG, and JPG/JPEG files are supported.";
  if (file.size < 1) return "The selected file is empty.";
  if (file.size > 8 * 1024 * 1024) return "Files must be 8 MB or smaller for local extraction.";
  return undefined;
}

export function gstinIsValid(value: string): boolean { return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z\d]$/.test(value); }

export function extractStructuredDocument(fileName: string, text: string, source: DocumentExtractionResult["source"]): DocumentExtractionResult {
  const normalized = text.replace(/\s+/g, " ").trim();
  const gstin = one(/\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z\d])\b/i, normalized)?.toUpperCase();
  const invoiceNumber = one(/(?:invoice\s*(?:no|number)\s*[:#-]\s*)([A-Z0-9/-]{3,})/i, normalized);
  const invoiceDate = one(/(?:invoice\s*date|date)\s*[:#-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/i, normalized);
  const hsn = one(/\bHSN\s*[:#-]?\s*(\d{4,8})\b/i, normalized);
  const declaredValue = one(/(?:total(?:\s+invoice)?\s+value|grand\s+total|taxable\s+value)\s*:\s*(?:INR|RS\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i, normalized)?.replace(/,/g, "");
  const weight = one(/(?:net\s+)?weight\s*[:#-]?\s*([\d.]+\s*(?:kg|kgs|tonne|t))\b/i, normalized);
  const packages = one(/(?:package(?:s)?|cartons?)\s*(?:count)?\s*[:#-]?\s*(\d+)/i, normalized);
  const vehicle = one(/\b([A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{4})\b/i, normalized)?.replace(/\s+/g, " ");
  const commodity = one(/(?:commodity|goods|description)\s*[:#-]\s*([A-Za-z][A-Za-z ,/-]{3,80}?)(?=\s+(?:net\s+weight|weight|packages|total|vehicle|origin|destination)\s*:|$)/i, normalized);
  return { fileName, source, rawText: text.slice(0, 50_000), fields: [field("invoiceNumber", "Invoice number", invoiceNumber, "PARSER", invoiceNumber), field("invoiceDate", "Invoice date", invoiceDate, "PARSER", invoiceDate), field("gstin", "GSTIN", gstin && gstinIsValid(gstin) ? gstin : undefined, "PARSER", gstin), field("hsn", "HSN", hsn, "PARSER", hsn), field("declaredValue", "Declared goods value", declaredValue, "PARSER", declaredValue), field("weightT", "Weight", weight, "PARSER", weight), field("packageCount", "Package count", packages, "PARSER", packages), field("vehicleNumber", "Vehicle number", vehicle, "PARSER", vehicle), field("commodity", "Commodity", commodity, "PARSER", commodity)] };
}

export function extractionToDraftPatch(result: DocumentExtractionResult): { readonly commodity?: string; readonly weightT?: number } {
  const value = (key: ExtractedFieldKey) => result.fields.find((field) => field.key === key)?.value;
  const weight = value("weightT");
  const number = weight ? Number(weight.replace(/[^\d.]/g, "")) : undefined;
  return { ...(value("commodity") ? { commodity: value("commodity") } : {}), ...(number && Number.isFinite(number) ? { weightT: /(?:tonne|\bt\b)/i.test(weight ?? "") ? number : number / 1000 } : {}) };
}
