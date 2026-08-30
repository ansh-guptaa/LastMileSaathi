import { describe, expect, it } from "vitest";
import { extractStructuredDocument, gstinIsValid, validateDocumentFile } from "./documentExtraction";

describe("local document extraction", () => {
  const text = "SYNTHETIC DEMO DOCUMENT Invoice No: INV-2048 Invoice Date: 15/08/2026 GSTIN: 22AAAAA0000A1Z5 HSN: 7307 Commodity: Machined steel flanges Net Weight: 1250 kg Packages: 12 Total Invoice Value: ₹ 56800 Vehicle: CG 04 LM 2207";
  it("extracts deterministic invoice fields without inventing missing values", () => {
    const result = extractStructuredDocument("invoice.pdf", text, "NATIVE_PDF_TEXT");
    expect(result.fields.find((item) => item.key === "gstin")?.value).toBe("22AAAAA0000A1Z5");
    expect(result.fields.find((item) => item.key === "weightT")?.value).toBe("1250 kg");
    expect(result.fields.find((item) => item.key === "vehicleNumber")?.value).toBe("CG 04 LM 2207");
    expect(result.fields.find((item) => item.key === "invoiceNumber")?.value).toBe("INV-2048");
    expect(result.fields.find((item) => item.key === "declaredValue")?.value).toBe("56800");
  });
  it("validates GSTIN shape and upload limits", () => {
    expect(gstinIsValid("22AAAAA0000A1Z5")).toBe(true);
    expect(gstinIsValid("bad")).toBe(false);
    expect(validateDocumentFile(new File(["x"], "bad.txt", { type: "text/plain" }))).toContain("Only PDF");
  });
});
