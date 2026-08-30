import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { locationChoices, shipmentDraftDefaults, type ShipmentDraft } from "../../app/product";
import type { ScenarioViewModel } from "../../app/scenario";
import type { Address, CargoUnit, LoadRequest } from "../../domain/types";
import { extractionToDraftPatch, extractStructuredDocument, validateDocumentFile, type DocumentExtractionResult } from "../../domain/documentExtraction";
import { noScrollWheel } from "../../shared/noScrollWheel";
import { AddressPicker } from "../../shared/components/AddressPicker";
import { ShipmentMap } from "../../shared/components/ShipmentMap";
import { TrackingTimeline } from "../../shared/components/TrackingTimeline";
import { firebaseInitialization } from "../../adapters/firebase/firebaseApp";
import { subscribeToTracking } from "../../adapters/firebase/tracking";
import type { TrackingEvent } from "../../adapters/firebase/logisticsTypes";


const toInput = (time: number) =>
  new Date(time - new Date().getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
const fromInput = (value: string) => new Date(value).getTime();
const blankAddress = (): Address => ({ line1: "", city: "", state: "", pincode: "", country: "IN", lat: 20.5937, lng: 78.9629, formattedAddress: "" });
const addressForLocation = (location: LoadRequest["pickup"] | undefined): Address => location?.address ?? ({ line1: location?.name ?? "", city: location?.name ?? "", state: "", pincode: "", country: "IN", lat: location?.lat ?? 20.5937, lng: location?.lng ?? 78.9629, formattedAddress: location?.name ?? "" });
const straightLineKm = (from: Address, to: Address) => Math.round(Math.hypot((to.lat - from.lat) * 111, (to.lng - from.lng) * 103));
const loadDraft = (load: LoadRequest): ShipmentDraft => ({
  shipper: load.shipper,
  commodity: load.commodity,
  cargoClass: load.cargoClass,
  pickupId: load.pickup.id,
  deliveryId: load.delivery.id,
  pickupAddress: load.pickup.address,
  deliveryAddress: load.delivery.address,
  weightT: load.weightT,
  volumeM3: load.volumeM3,
  requiresVehicle: load.requiresVehicle,
  pickupStart: load.pickupWindow.start,
  pickupEnd: load.pickupWindow.end,
  deliveryStart: load.deliveryWindow.start,
  deliveryEnd: load.deliveryWindow.end,
  priority: load.priority,
  referenceDedicatedPrice: load.referenceDedicatedPrice,
  contactName: load.contactName,
  contactPhone: load.contactPhone,
  deliveryRemark: load.deliveryRemark,
  cargoUnits: load.cargoUnits?.map((unit) => ({ ...unit })) ?? [],
  documentExtraction: load.documentExtraction,
});

async function textFromDocument(file: File): Promise<{ readonly text: string; readonly source: DocumentExtractionResult["source"] }> {
  if (file.type === "application/pdf") {
    const [pdfjs, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.mjs?url")]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    return { text: content.items.map((item) => "str" in item ? item.str : "").join(" "), source: "NATIVE_PDF_TEXT" };
  }
  const [{ createWorker }, workerModule, coreModule, languageModule] = await Promise.all([
    import("tesseract.js"),
    import("tesseract.js/dist/worker.min.js?url"),
    import("tesseract.js-core/tesseract-core-lstm.wasm.js?url"),
    import("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url"),
  ]);
  const worker = await createWorker("eng", undefined, {
    workerPath: workerModule.default,
    corePath: coreModule.default,
    langPath: languageModule.default.slice(0, languageModule.default.lastIndexOf("/")),
  });
  try { const output = await worker.recognize(file); return { text: output.data.text, source: "OCR" }; }
  finally { await worker.terminate(); }
}

export function ShipmentDrawer({
  scenario,
  load,
  onClose,
  startEditing = false,
}: {
  readonly scenario: ScenarioViewModel;
  readonly load?: LoadRequest;
  onClose(): void;
  readonly startEditing?: boolean;
}) {
  const [draft, setDraft] = useState<ShipmentDraft>(() =>
    load ? loadDraft(load) : shipmentDraftDefaults(scenario.scenarioTime),
  );
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [documentError, setDocumentError] = useState<string>();
  const [extracting, setExtracting] = useState(false);
  const [postStep, setPostStep] = useState<1 | 2 | 3>(1);
  const [isEditing, setIsEditing] = useState(!load || startEditing);
  const [addressMode, setAddressMode] = useState(Boolean(load?.pickup.address || load?.delivery.address));
  const [liveTracking, setLiveTracking] = useState<readonly TrackingEvent[]>([]);
  const priceLocked = Boolean(load && ["quoted", "accepted", "planned", "picked_up", "delivered", "cancelled"].includes(load.status));
  const editable =
    scenario.role === "shipper" &&
    (!load || (!priceLocked && isEditing));
  const packageDetailsEditable = Boolean(load) &&
    !priceLocked &&
    (editable || scenario.role === "fleet");
  const packageDetailsOnly = packageDetailsEditable && !editable;
  const isNewShipment = !load;
  const canModifyCore = Boolean(load && scenario.role === "shipper" && !priceLocked);
  const canUpdateContact = Boolean(load && scenario.role === "shipper" && load.status !== "cancelled");
  const suggestedCommodity = draft.cargoClass === "food" ? "Fresh produce" : draft.cargoClass === "fragile" ? "Packaged goods" : draft.cargoClass === "hazmat" ? "Industrial chemicals" : "General goods";
  const pickup = locationChoices.find((location) => location.id === draft.pickupId);
  const delivery = locationChoices.find((location) => location.id === draft.deliveryId);
  const routeDistance = draft.pickupAddress && draft.deliveryAddress ? straightLineKm(draft.pickupAddress, draft.deliveryAddress) : Math.abs((delivery?.km ?? 0) - (pickup?.km ?? 0));
  const suggestedPrice = Math.round(6_000 + routeDistance * 90 + draft.weightT * 1_100 + draft.volumeM3 * 120);
  const pod = load
    ? scenario.podRecords.find((item) => item.shipmentId === load.id)
    : undefined;
  const timeline = load
    ? scenario.activity
        .filter(
          (item) => item.detail === load.id || item.detail === load.shipper,
        )
        .slice(0, 6)
    : [];
  useEffect(() => {
    if (!load?.backendId) return;
    const initialization = firebaseInitialization();
    if (initialization.kind !== "ready") return;
    return subscribeToTracking(
      initialization.services.db,
      load.backendId,
      setLiveTracking,
      () => setLiveTracking([]),
    );
  }, [load?.backendId]);
  const update = <K extends keyof ShipmentDraft>(
    key: K,
    value: ShipmentDraft[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const packageVolume = (unit: CargoUnit) => unit.quantity * unit.lengthCm * unit.widthCm * unit.heightCm / 1_000_000;
  const packageWeight = (unit: CargoUnit) => unit.quantity * unit.weightKg;
  const updatePackage = (id: string, patch: Partial<CargoUnit>) => update("cargoUnits", (draft.cargoUnits ?? []).map((unit) => unit.id === id ? { ...unit, ...patch } : unit));
  const addPackage = () => update("cargoUnits", [...(draft.cargoUnits ?? []), { id: `package-${Date.now()}`, packageType: "PALLET", quantity: 1, lengthCm: 120, widthCm: 100, heightCm: 100, weightKg: 300, stackable: true, maxStackWeightKg: 600, orientationPolicy: "UPRIGHT_ONLY" }]);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editable && !packageDetailsEditable) return;
    const next = packageDetailsOnly && load
      ? scenario.updateShipmentPackageDetails(load.id, draft.cargoUnits ?? [])
      : load
        ? scenario.updateShipment(load.id, draft)
        : scenario.createShipment(draft);
    setErrors(next);
    if (!next.length) onClose();
  };
  const saveContactDetails = (event: React.FormEvent) => {
    event.preventDefault();
    if (!load) return;
    const next = scenario.updateShipmentContactDetails(load.id, {
      contactName: draft.contactName,
      contactPhone: draft.contactPhone,
      deliveryRemark: draft.deliveryRemark,
    });
    setErrors(next);
  };
  const advanceWizard = () => {
    const nextErrors = postStep === 1
      ? [
          ...(draft.pickupId === draft.deliveryId ? ["Choose different pickup and delivery locations."] : []),
          ...(draft.pickupStart >= draft.pickupEnd || draft.deliveryStart >= draft.deliveryEnd ? ["Check the pickup and delivery timings."] : []),
        ]
      : postStep === 2
        ? [
            ...(!draft.shipper.trim() ? ["Enter your business name."] : []),
            ...(!draft.commodity.trim() ? ["Enter what needs moving."] : []),
            ...(!Number.isFinite(draft.weightT) || draft.weightT <= 0 || !Number.isFinite(draft.volumeM3) || draft.volumeM3 <= 0 ? ["Enter a positive weight and space requirement."] : []),
          ]
        : [];
    setErrors(nextErrors);
    if (!nextErrors.length) setPostStep((step) => Math.min(3, step + 1) as 1 | 2 | 3);
  };
  const extract = async (file: File | undefined) => {
    if (!file) return;
    const problem = validateDocumentFile(file); if (problem) { setDocumentError(problem); return; }
    setExtracting(true); setDocumentError(undefined);
    try { const extracted = await textFromDocument(file); if (!extracted.text.trim()) throw new Error("No readable text was detected in this document."); setDraft((current) => ({ ...current, documentExtraction: extractStructuredDocument(file.name, extracted.text, extracted.source) })); }
    catch (error) { setDocumentError(error instanceof Error ? error.message : "Local extraction was unavailable."); }
    finally { setExtracting(false); }
  };
  const applyExtraction = () => {
    const extraction = draft.documentExtraction;
    if (!extraction) return;
    setDraft((current) => ({ ...current, ...extractionToDraftPatch(extraction) }));
  };
  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside
        className="shipment-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shipment-drawer-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="drawer-header">
          <div>
            <span className="eyebrow">
              {load ? "Shipment details" : "New shipment"}
            </span>
            <h2 id="shipment-drawer-title">
              {load?.shipper || "Create shipment"}
            </h2>
          </div>
          <div className="drawer-header-actions">
            {canModifyCore && !isEditing && (
              <button className="action-button action-button--primary" type="button" onClick={() => setIsEditing(true)}>
                Modify details
              </button>
            )}
            {load && isEditing && (
              <button className="text-button" type="button" onClick={() => { setErrors([]); setIsEditing(false); }}>
                Back to details
              </button>
            )}
            {load && priceLocked && <span className="price-locked-badge">Price locked</span>}
          <button
            className="icon-button"
            aria-label="Close shipment drawer"
            onClick={onClose}
          >
            <X size={18} />
          </button>
          </div>
        </header>
        {isNewShipment && (
          <div className="shipment-wizard" aria-label={`Step ${postStep} of 3`}>
            {["Where & when?", "What is the cargo?", "Post for quotes"].map((label, index) => <span className={index + 1 <= postStep ? "active" : ""} key={label}><i>{index + 1}</i>{label}</span>)}
          </div>
        )}
        {load && (
          <div className="detail-status">
            <span>Status</span>
            <b>{load.status.replace("_", " ")}</b>
          </div>
        )}
        {load && !isEditing && !packageDetailsOnly && (
          <section className="shipment-overview" aria-label="Shipment information">
            <div className="shipment-section-heading">
              <span className="eyebrow">Shipment summary</span>
              <h3>Current request</h3>
            </div>
            <div className="shipment-overview-grid">
              <div><span>Pickup</span><b>{load.pickup.name}</b><small>{new Date(load.pickupWindow.start).toLocaleString()} – {new Date(load.pickupWindow.end).toLocaleString()}</small></div>
              <div><span>Drop</span><b>{load.delivery.name}</b><small>{new Date(load.deliveryWindow.start).toLocaleString()} – {new Date(load.deliveryWindow.end).toLocaleString()}</small></div>
              <div><span>Cargo</span><b>{load.commodity}</b><small>{load.cargoClass} · Priority {load.priority}</small></div>
              <div><span>Load size</span><b>{load.weightT} t · {load.volumeM3} m³</b><small>{load.requiresVehicle ? `Needs ${load.requiresVehicle}` : "Suitable vehicle required"}</small></div>
              <div><span>Expected price</span><b>₹{load.referenceDedicatedPrice.toLocaleString("en-IN")}</b><small>{priceLocked ? "Commercial details are locked" : "Can be changed until a quote is sent"}</small></div>
              <div><span>Package details</span><b>{load.cargoUnits?.length ?? 0} package type{(load.cargoUnits?.length ?? 0) === 1 ? "" : "s"}</b><small>{load.cargoUnits?.length ? "Physical loading details available" : "No package dimensions added"}</small></div>
            </div>
          </section>
        )}
        {load && (
          <section className="shipment-timeline">
            <span className="eyebrow">Shipment timeline</span>
            {liveTracking.length ? (
              <TrackingTimeline
                events={liveTracking}
                upcoming={["picked_up", "in_transit", "out_for_delivery", "delivered"].filter((status) => status !== liveTracking.at(-1)?.status) as TrackingEvent["status"][]}
              />
            ) : timeline.length ? (
              timeline.map((item) => (
                <div key={item.id}>
                  <b>{item.action}</b>
                  <span>{new Date(item.at).toLocaleString()}</span>
                </div>
              ))
            ) : (
              <p>Posted state is available; no further recorded events.</p>
            )}
          </section>
        )}
        {pod && (
          <section className="pod-viewer">
            <span className="eyebrow">Proof of delivery</span>
            <b>{pod.recipientName}</b>
            <span>
              Delivered {new Date(pod.deliveredAt).toLocaleString()} ·{" "}
              {pod.locationName}
            </span>
            <span>
              {pod.photoName
                ? `Evidence: ${pod.photoName}`
                : "No photo attached"}{" "}
              · {pod.syncStatus}
            </span>
            {(pod.photoUrl || pod.photoDataUrl) && (
              <img
                src={pod.photoUrl ?? pod.photoDataUrl}
                alt={`Proof of delivery for ${load?.shipper}`}
              />
            )}
          </section>
        )}
        {(isNewShipment || isEditing || packageDetailsOnly) && <form className="shipment-form" onSubmit={submit}>
          {(!isNewShipment || postStep === 2) && <section className="shipment-form-section" aria-labelledby="shipment-basics-heading">
            <div className="shipment-section-heading">
              <span className="eyebrow">Request details</span>
              <h3 id="shipment-basics-heading">What needs moving</h3>
            </div>
          <label>
            Business name
            <input
              value={draft.shipper}
              disabled={!editable}
              onChange={(event) => update("shipper", event.target.value)}
              required
            />
          </label>
          <label>
            Commodity
            <input
              value={draft.commodity}
              disabled={!editable}
              onChange={(event) => update("commodity", event.target.value)}
              required
            />
            {isNewShipment && <span className="field-suggestion">Suggested from cargo type: {suggestedCommodity} <button type="button" onClick={() => update("commodity", suggestedCommodity)}>Use this</button></span>}
          </label>
          </section>
          }
          {(!isNewShipment || postStep === 3) && <section className="shipment-form-section document-extraction" aria-label="Document upload and local extraction">
            <div className="section-heading"><div><span className="eyebrow">Invoice / packing list</span><h3>Local document extraction</h3></div></div>
            <p className="inline-note">Processed locally in this demo. PDF native text is extracted directly; PNG/JPG uses bundled local OCR. Source files are never persisted or exported.</p>
            <label>Upload PDF, PNG, or JPG<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={!editable || extracting} onChange={(event) => void extract(event.target.files?.[0])} /></label>
            {extracting && <p className="inline-note">Extracting text locally…</p>}{documentError && <p className="form-error">{documentError}</p>}
            {draft.documentExtraction && <div className="extraction-review"><b>DOCUMENT EXTRACTED · {draft.documentExtraction.source === "OCR" ? "OCR" : "NATIVE PDF TEXT"}</b><span>{draft.documentExtraction.fileName} · review before applying</span><div className="extraction-fields">{draft.documentExtraction.fields.map((item) => <div key={item.key}><b>{item.label}</b><span>{item.value ?? "MISSING"}</span><small>{item.confidence} · {item.source}</small></div>)}</div><button type="button" onClick={applyExtraction} disabled={!editable}>Apply extracted shipment fields</button></div>}
          </section>
          }
          {(!isNewShipment || postStep === 2) && <section className="shipment-form-section" aria-labelledby="shipment-classification-heading">
            <div className="shipment-section-heading">
              <span className="eyebrow">Shipment classification</span>
              <h3 id="shipment-classification-heading">Cargo and service priority</h3>
            </div>
          <div className="form-grid">
            <label>
              Cargo class
              <select
                value={draft.cargoClass}
                disabled={!editable}
                onChange={(event) =>
                  update(
                    "cargoClass",
                    event.target.value as ShipmentDraft["cargoClass"],
                  )
                }
              >
                <option value="general">General</option>
                <option value="food">Food</option>
                <option value="fragile">Fragile</option>
                <option value="hazmat">Hazmat</option>
              </select>
            </label>
            <label>
              Priority
              <select
                value={draft.priority}
                disabled={!editable}
                onChange={(event) =>
                  update("priority", Number(event.target.value))
                }
              >
                <option value={1}>Low</option>
                <option value={2}>Standard</option>
                <option value={3}>High</option>
              </select>
            </label>
          </div>
          </section>}
          {(!isNewShipment || postStep === 2) && <section className="shipment-form-section package-details" aria-label="Package and loading details">
            <div className="section-heading"><div><span className="eyebrow">Package / loading details</span><h3>Optional detailed load planning</h3></div>{packageDetailsEditable && <button type="button" onClick={addPackage}>Add package type</button>}</div>
            <p className="inline-note">{(draft.cargoUnits?.length ?? 0) ? "Detailed package geometry is used for physical planning. Shipment totals remain the commercial summary." : "Aggregate capacity only is selected. Add package types to request detailed physical validation."}</p>
            {packageDetailsOnly && <p className="inline-note"><b>Fleet package-detail mode:</b> update only the physical cargo details below. Shipment pricing, route, dates, and commercial fields remain locked.</p>}
            {(draft.cargoUnits ?? []).map((unit) => <div className="prepared-opportunity" key={unit.id}>
              <div className="heading-actions"><b>{unit.quantity} × {unit.packageType.toLowerCase()}</b>{packageDetailsEditable && <><button type="button" onClick={() => update("cargoUnits", [...(draft.cargoUnits ?? []), { ...unit, id: `package-${Date.now()}` }])}>Duplicate</button><button type="button" className="danger-button" onClick={() => update("cargoUnits", (draft.cargoUnits ?? []).filter((item) => item.id !== unit.id))}>Remove</button></>}</div>
              <div className="form-grid">
                <label>Type<select disabled={!packageDetailsEditable} value={unit.packageType} onChange={(event) => updatePackage(unit.id, { packageType: event.target.value as CargoUnit["packageType"] })}>{["BOX","CRATE","PALLET","BAG","DRUM","OTHER"].map((value) => <option key={value}>{value}</option>)}</select></label>
                <label>Quantity<input disabled={!packageDetailsEditable} type="number" min="1" step="1" value={unit.quantity} onChange={(event) => updatePackage(unit.id, { quantity: Number(event.target.value) })} {...noScrollWheel} /></label>
                <label>Length (cm)<input disabled={!packageDetailsEditable} type="number" min="1" value={unit.lengthCm} onChange={(event) => updatePackage(unit.id, { lengthCm: Number(event.target.value) })} {...noScrollWheel} /></label>
                <label>Width (cm)<input disabled={!packageDetailsEditable} type="number" min="1" value={unit.widthCm} onChange={(event) => updatePackage(unit.id, { widthCm: Number(event.target.value) })} {...noScrollWheel} /></label>
                <label>Height (cm)<input disabled={!packageDetailsEditable} type="number" min="1" value={unit.heightCm} onChange={(event) => updatePackage(unit.id, { heightCm: Number(event.target.value) })} {...noScrollWheel} /></label>
                <label>Unit weight (kg)<input disabled={!packageDetailsEditable} type="number" min="1" value={unit.weightKg} onChange={(event) => updatePackage(unit.id, { weightKg: Number(event.target.value) })} {...noScrollWheel} /></label>
                <label>Orientation<select disabled={!packageDetailsEditable} value={unit.orientationPolicy} onChange={(event) => updatePackage(unit.id, { orientationPolicy: event.target.value as CargoUnit["orientationPolicy"] })}><option value="FREE_ROTATION">Free rotation</option><option value="UPRIGHT_ONLY">Upright only</option><option value="FIXED">Fixed</option><option value="NO_SIDE_ROTATION">No side rotation</option></select></label>
                <label>Maximum stack weight (kg)<input disabled={!packageDetailsEditable || !unit.stackable} type="number" min="1" value={unit.maxStackWeightKg ?? ""} onChange={(event) => updatePackage(unit.id, { maxStackWeightKg: Number(event.target.value) || undefined })} /></label>
              </div>
              <div className="heading-actions"><label><input disabled={!packageDetailsEditable} type="checkbox" checked={unit.stackable} onChange={(event) => updatePackage(unit.id, { stackable: event.target.checked })} /> Stackable</label><label><input disabled={!packageDetailsEditable} type="checkbox" checked={Boolean(unit.fragile)} onChange={(event) => updatePackage(unit.id, { fragile: event.target.checked })} /> Fragile</label><span>{unit.quantity} × {unit.lengthCm} × {unit.widthCm} × {unit.heightCm} cm · {packageWeight(unit).toLocaleString()} kg · {packageVolume(unit).toFixed(2)} m³</span></div>
              <label>Handling note<input disabled={!packageDetailsEditable} value={unit.handlingNote ?? ""} onChange={(event) => updatePackage(unit.id, { handlingNote: event.target.value })} placeholder="Optional handling instruction" /></label>
            </div>)}
            {(draft.cargoUnits?.length ?? 0) > 0 && <p><b>Package derived total:</b> {((draft.cargoUnits ?? []).reduce((sum, unit) => sum + packageWeight(unit), 0) / 1000).toFixed(2)} t · {(draft.cargoUnits ?? []).reduce((sum, unit) => sum + packageVolume(unit), 0).toFixed(2)} m³. {Math.abs((draft.cargoUnits ?? []).reduce((sum, unit) => sum + packageVolume(unit), 0) - draft.volumeM3) > Math.max(.5, draft.volumeM3 * .15) && <span className="form-error">Differs materially from the declared volume.</span>}</p>}
          </section>
          }
          <section className="shipment-form-section" aria-labelledby="shipment-route-heading">
            <div className="shipment-section-heading">
              <span className="eyebrow">Route & commitment</span>
              <h3 id="shipment-route-heading">Lane, capacity and timing</h3>
            </div>
          {(!isNewShipment || postStep === 1) && <>
          <div className="address-mode-switch">
            <div><b>Pickup and delivery locations</b><span>{addressMode ? "India-wide address entry" : "Demo corridor presets"}</span></div>
            <button type="button" disabled={!editable} onClick={() => {
              if (addressMode) {
                update("pickupAddress", undefined);
                update("deliveryAddress", undefined);
              } else {
                update("pickupAddress", blankAddress());
                update("deliveryAddress", blankAddress());
              }
              setAddressMode(!addressMode);
            }}>{addressMode ? "Use corridor presets" : "Enter an India-wide address"}</button>
          </div>
          {addressMode ? <>
            <AddressPicker label="Pickup address" value={draft.pickupAddress ?? blankAddress()} disabled={!editable} onChange={(address) => update("pickupAddress", address)} />
            <AddressPicker label="Delivery address" value={draft.deliveryAddress ?? blankAddress()} disabled={!editable} onChange={(address) => update("deliveryAddress", address)} />
            <ShipmentMap pickup={draft.pickupAddress ?? blankAddress()} delivery={draft.deliveryAddress ?? blankAddress()} />
          </> : <div className="form-grid">
            <label>
              Pickup
              <select
                value={draft.pickupId}
                disabled={!editable}
                onChange={(event) => update("pickupId", event.target.value)}
              >
                {locationChoices.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Delivery
              <select
                value={draft.deliveryId}
                disabled={!editable}
                onChange={(event) => update("deliveryId", event.target.value)}
              >
                {locationChoices.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
          </div>}
          {!addressMode && <ShipmentMap pickup={addressForLocation(pickup)} delivery={addressForLocation(delivery)} />}
          <div className="form-grid">
          <label>
            Pickup opens
            <input
              type="datetime-local"
              value={toInput(draft.pickupStart)}
              disabled={!editable}
              onChange={(event) => update("pickupStart", fromInput(event.target.value))}
            />
          </label>
          <label>
            Pickup closes
            <input
              type="datetime-local"
              value={toInput(draft.pickupEnd)}
              disabled={!editable}
              onChange={(event) => update("pickupEnd", fromInput(event.target.value))}
            />
          </label>
          </div>
          <div className="form-grid">
          <label>
            Delivery opens
            <input
              type="datetime-local"
              value={toInput(draft.deliveryStart)}
              disabled={!editable}
              onChange={(event) => update("deliveryStart", fromInput(event.target.value))}
            />
          </label>
          <label>
            Delivery closes
            <input
              type="datetime-local"
              value={toInput(draft.deliveryEnd)}
              disabled={!editable}
              onChange={(event) => update("deliveryEnd", fromInput(event.target.value))}
            />
          </label>
          </div>
          </>}
          {(!isNewShipment || postStep === 2) && <>
          <div className="form-grid">
            <label>
              Weight (t)
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={draft.weightT}
                disabled={!editable}
                onChange={(event) =>
                  update("weightT", Number(event.target.value))
                }
                {...noScrollWheel}
              />
            </label>
            <label>
              Volume (m³)
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={draft.volumeM3}
                disabled={!editable}
                onChange={(event) =>
                  update("volumeM3", Number(event.target.value))
                }
                {...noScrollWheel}
              />
            </label>
          </div>
          </>}
          {(!isNewShipment || postStep === 3) && <>
          {isNewShipment && <div className="ai-price-suggestion"><span><b>Route-based expected price</b> ₹{suggestedPrice.toLocaleString("en-IN")}<small>Calculated from the route, weight, and space you entered. You can change it.</small></span><button type="button" onClick={() => update("referenceDedicatedPrice", suggestedPrice)}>Use suggested price</button></div>}
          <label>
            Expected price (₹)
            <input
              type="number"
              min="1"
              value={draft.referenceDedicatedPrice}
              disabled={!editable}
              onChange={(event) =>
                update("referenceDedicatedPrice", Number(event.target.value))
              }
              {...noScrollWheel}
            />
          </label>
          <div className="shipment-post-summary"><b>Ready to ask for quotes?</b><span>Fleet operators will see this shipment and can send you their own prices. You keep control of which offer to accept.</span></div>
          </>}
          </section>
          {errors.length > 0 && (
            <div className="form-errors" role="alert">
              {errors.map((error) => (
                <span key={error}>{error}</span>
              ))}
            </div>
          )}
          <footer className="drawer-actions">
            {isNewShipment && postStep > 1 && (
              <button type="button" className="action-button action-button--secondary" onClick={() => { setErrors([]); setPostStep((step) => (step - 1) as 1 | 2 | 3); }}>
                Back
              </button>
            )}
            {isNewShipment && postStep < 3 && editable && (
              <button type="button" className="action-button action-button--primary" onClick={advanceWizard}>
                Next step
              </button>
            )}
            {(!isNewShipment && (editable || packageDetailsEditable) || isNewShipment && postStep === 3 && editable) && (
              <button
                type="submit"
                className="action-button action-button--primary"
              >
                {packageDetailsOnly ? "Save package details" : load ? "Save changes" : "Post for quotes"}
              </button>
            )}
            {load && editable && (
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  scenario.cancelShipment(load.id);
                  onClose();
                }}
              >
                Cancel shipment
              </button>
            )}
            <button type="button" className="text-button" onClick={onClose}>
              Close
            </button>
          </footer>
        </form>}
        {load && !isEditing && canUpdateContact && (
          <form className="shipment-contact-form" onSubmit={saveContactDetails}>
            <div className="shipment-section-heading">
              <span className="eyebrow">Operations contact</span>
              <h3>Phone and delivery note</h3>
            </div>
            <p className="inline-note">These operational details can be updated after the price is locked. The route, cargo, dates, and price remain unchanged.</p>
            <div className="form-grid">
              <label>Contact person<input value={draft.contactName ?? ""} onChange={(event) => update("contactName", event.target.value)} placeholder="Name at pickup or delivery" /></label>
              <label>Phone number<input inputMode="tel" value={draft.contactPhone ?? ""} onChange={(event) => update("contactPhone", event.target.value)} placeholder="e.g. +91 98765 43210" /></label>
            </div>
            <label>Delivery remark<textarea value={draft.deliveryRemark ?? ""} maxLength={500} onChange={(event) => update("deliveryRemark", event.target.value)} placeholder="Gate number, receiving hours, handling instruction, or a note for the driver" /></label>
            {errors.length > 0 && <div className="form-errors" role="alert">{errors.map((error) => <span key={error}>{error}</span>)}</div>}
            <footer className="drawer-actions"><button type="submit" className="action-button action-button--primary">Save contact details</button></footer>
          </form>
        )}
      </aside>
    </div>
  );
}
