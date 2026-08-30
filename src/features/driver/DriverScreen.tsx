import { BadgeCheck, MapPin, Navigation, PackageCheck, Radio, ScanLine, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer } from "react-leaflet";
import type { ScenarioViewModel } from "../../app/scenario";
import { requestLivePodOtp, saveLivePodEvidence, verifyLivePodOtp } from "../../adapters/firebase/podEvidence";
import type { ShipmentLifecycle, ShipmentRecord } from "../../adapters/firebase/logisticsTypes";
import { subscribeToLiveShipments } from "../../adapters/firebase/shipments";
import { appendLiveTrackingEvent } from "../../adapters/firebase/tracking";
import { completeLiveTruckRun, subscribeToLiveTruckRuns, updateRunGps } from "../../adapters/firebase/truckRuns";
import type { LiveTruckRun } from "../../adapters/firebase/realtimeLogisticsTypes";
import { Pill } from "../../shared/components/Pill";
import { BaseMap } from "../../shared/components/BaseMap";

const actionsFor = (status: ShipmentLifecycle): readonly [ShipmentLifecycle, string, string][] =>
  status === "pickup_scheduled" ? [["pickup_confirmed", "Reached pickup", "Reached pickup location"]]
    : status === "pickup_confirmed" ? [["picked_up", "Mark loaded", "Cargo loaded and pickup complete"]]
      : status === "picked_up" ? [["in_transit", "Start transit", "Shipment departed pickup"]]
        : status === "in_transit" || status === "at_hub" ? [["out_for_delivery", "Reached delivery", "Shipment reached delivery location"]]
          : status === "out_for_delivery" ? [["delivered", "Confirm delivery", "Shipment delivered"]]
            : status === "exception" ? [["in_transit", "Resume transit", "Exception resolved; shipment resumed"]]
              : [];

const browserLocation = (fallback: { lat: number; lng: number; formattedAddress: string }) => new Promise<typeof fallback>((resolve) => {
  if (!navigator.geolocation) { resolve(fallback); return; }
  navigator.geolocation.getCurrentPosition(
    (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude, formattedAddress: "Driver GPS location" }),
    () => resolve(fallback),
    { enableHighAccuracy: true, timeout: 8_000, maximumAge: 30_000 },
  );
});

const readImage = (file: File, maxBytes: number) => new Promise<string>((resolve, reject) => {
  if (!file.type.startsWith("image/")) { reject(new Error("Choose an image file.")); return; }
  if (file.size > maxBytes) { reject(new Error(`Image must be smaller than ${Math.round(maxBytes / 1_000)} KB.`)); return; }
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("The image could not be read.")); reader.readAsDataURL(file);
});

function RunMap({ run, shipments }: { readonly run: LiveTruckRun; readonly shipments: readonly ShipmentRecord[] }) {
  const statusById = new Map(shipments.map((shipment) => [shipment.id, shipment.status]));
  const completedPickup = new Set<ShipmentLifecycle>(["picked_up", "in_transit", "at_hub", "out_for_delivery", "delivered"]);
  const stops = run.stops.filter((stop) => {
    if (!stop.shipmentId) return true;
    const status = statusById.get(stop.shipmentId);
    if (status === "delivered") return false;
    if (stop.type === "PICKUP" && status && completedPickup.has(status)) return false;
    return true;
  });
  const route = stops.map((stop) => [stop.address.lat, stop.address.lng] as [number, number]);
  if (!route.length) return <BaseMap message="Every shipment on this run is delivered. Close the run to free the truck." />;
  const truckPosition: [number, number] = run.currentGps ? [run.currentGps.lat, run.currentGps.lng] : route[0];
  return <div className="interactive-map"><MapContainer key={`${run.id}-${route.length}`} center={truckPosition} zoom={6} scrollWheelZoom className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><Polyline positions={route} pathOptions={{ color: "#A27B5C", weight: 5 }} />{stops.map((stop, index) => <CircleMarker key={stop.stopId} center={[stop.address.lat, stop.address.lng]} radius={8} pathOptions={{ color: stop.type === "PICKUP" ? "#A27B5C" : "#2C3639", fillColor: stop.type === "PICKUP" ? "#A27B5C" : "#2C3639", fillOpacity: .9 }}><Popup><b>{index + 1}. {stop.type === "PICKUP" ? "Pickup" : "Delivery"}</b><br />{stop.address.formattedAddress}</Popup></CircleMarker>)}<Marker position={truckPosition}><Popup><b>Current truck position</b><br />{run.currentGps ? `${run.currentGps.speedKmh} km/h` : "Awaiting first GPS update"}</Popup></Marker></MapContainer></div>;
}

export function DriverScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const [runs, setRuns] = useState<readonly LiveTruckRun[]>([]);
  const [shipments, setShipments] = useState<readonly ShipmentRecord[]>([]);
  const [runId, setRunId] = useState("");
  const [tab, setTab] = useState<"overview" | "shipments">("overview");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [recipient, setRecipient] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [podShipmentId, setPodShipmentId] = useState("");
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>();
  const [photoDataUrl, setPhotoDataUrl] = useState<string>();
  const [otpCode, setOtpCode] = useState("");
  const [otpState, setOtpState] = useState<"idle" | "sent" | "verified">("idle");

  useEffect(() => subscribeToLiveTruckRuns(
    (items) => { setRuns(items); setRunId((current) => current || items.find((item) => item.status === "EN_ROUTE")?.id || items[0]?.id || ""); },
    (reason) => setError(reason.message),
  ), []);
  useEffect(() => subscribeToLiveShipments(setShipments, (reason) => setError(reason.message)), []);

  const run = runs.find((item) => item.id === runId) ?? runs[0];
  const runShipments = run ? shipments.filter((shipment) => run.shipmentIds.includes(shipment.id)) : [];
  const allDelivered = runShipments.length > 0 && runShipments.every((shipment) => shipment.status === "delivered");
  const deliveredShipments = runShipments.filter((shipment) => shipment.status === "delivered");
  const podShipment = deliveredShipments.find((shipment) => shipment.id === podShipmentId) ?? deliveredShipments[0];
  const highValuePod = Number(podShipment?.package.declaredValue ?? 0) >= 100_000;

  const updateShipment = async (shipment: ShipmentRecord, status: ShipmentLifecycle, description: string) => {
    if (!run) return;
    setBusy(shipment.id); setError(undefined); setNotice(undefined);
    const fallback = status === "delivered" || status === "out_for_delivery" ? shipment.delivery : shipment.pickup;
    try {
      const location = await browserLocation({ lat: fallback.lat, lng: fallback.lng, formattedAddress: fallback.formattedAddress });
      await appendLiveTrackingEvent(shipment.id, { status, description, location });
      await updateRunGps(run.id, { lat: location.lat, lng: location.lng, speedKmh: status === "delivered" ? 0 : 35, heading: 0 });
      setNotice(`${shipment.awbNumber}: ${description} saved and shared live.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Shipment update failed."); }
    finally { setBusy(undefined); }
  };

  const closeRun = async () => {
    if (!run) return;
    setBusy(run.id); setError(undefined); setNotice(undefined);
    try { await completeLiveTruckRun(run.id); setNotice("Run closed. The truck is available for its next route."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Run could not be closed."); }
    finally { setBusy(undefined); }
  };

  const capturePod = async (event: React.FormEvent) => {
    event.preventDefault();
    const shipment = podShipment;
    if (!shipment || !recipient.trim()) { setError("Deliver a shipment and enter the recipient name before saving POD."); return; }
    if (!signatureDataUrl && !photoDataUrl) { setError("Attach a recipient signature or delivery photo."); return; }
    if (highValuePod && otpState !== "verified") { setError("Verify the recipient OTP before saving this high-value POD."); return; }
    setBusy(`pod-${shipment.id}`); setError(undefined);
    try {
      const location = await browserLocation({ lat: shipment.delivery.lat, lng: shipment.delivery.lng, formattedAddress: shipment.delivery.formattedAddress });
      const evidence = await saveLivePodEvidence(shipment.id, { recipientName: recipient.trim(), deliveryNote: deliveryNote.trim() || undefined, signatureDataUrl, photoDataUrl, location });
      setRecipient(""); setDeliveryNote(""); setSignatureDataUrl(undefined); setPhotoDataUrl(undefined); setOtpCode(""); setOtpState("idle"); setNotice(`Cryptographic POD saved for ${shipment.awbNumber} · ${evidence.evidenceHash.slice(0, 12)}…`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Proof of delivery was not saved."); }
    finally { setBusy(undefined); }
  };

  const requestOtp = async () => { if (!podShipment) return; setBusy(`otp-${podShipment.id}`); setError(undefined); try { const result = await requestLivePodOtp(podShipment.id); setOtpState(result.required ? "sent" : "verified"); setNotice(result.required ? "OTP sent securely to the Shipper's notifications." : "OTP is not required for this shipment."); } catch (reason) { setError(reason instanceof Error ? reason.message : "OTP could not be requested."); } finally { setBusy(undefined); } };
  const verifyOtp = async () => { if (!podShipment) return; setBusy(`otp-${podShipment.id}`); setError(undefined); try { await verifyLivePodOtp(podShipment.id, otpCode); setOtpState("verified"); setNotice("Recipient OTP verified."); } catch (reason) { setError(reason instanceof Error ? reason.message : "OTP could not be verified."); } finally { setBusy(undefined); } };

  if (!run) return <><section className="panel empty-state"><Truck size={24} /><b>No backend truck run is assigned</b><span>The Fleet Operator must confirm a Smart Dispatch plan with this driver assigned.</span></section><section className="panel gps-card gps-card--empty"><BaseMap message="An assigned run will add the truck and its remaining stops to this map." /></section></>;
  return <>
    <div className="page-heading"><div><span className="eyebrow">Live driver operations</span><h1>Trip manifest</h1><p>Every action updates PostgreSQL immediately. The map contains only remaining pickup and delivery points for this run.</p></div><Pill tone={run.status === "COMPLETED" ? "positive" : "warning"}>{run.status.replaceAll("_", " ")}</Pill></div>
    {error && <div className="notice"><span>{error}</span><b>Action not saved</b></div>}
    {notice && <div className="notice"><span>{notice}</span><b>Live backend</b></div>}
    <section className="panel opportunity-controls"><label>Assigned run<select value={run.id} onChange={(event) => { setRunId(event.target.value); setPodShipmentId(""); setOtpState("idle"); setOtpCode(""); }}>{runs.map((item) => <option key={item.id} value={item.id}>{item.id.slice(0, 8)} · {item.shipmentIds.length} shipments · {item.status}</option>)}</select></label><span>Truck {run.vehicleId}</span><span>{runShipments.length} shipments</span></section>
    <div role="tablist" aria-label="Driver trip sections"><button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>Run overview</button><button className={tab === "shipments" ? "active" : ""} onClick={() => setTab("shipments")}>Shipments ({runShipments.length})</button></div>
    {tab === "overview" ? <div className="driver-layout"><section className="panel driver-manifest"><div className="section-heading"><div><span className="eyebrow">Remaining route</span><h2>{runShipments.filter((item) => item.status !== "delivered").length} deliveries open</h2></div><Navigation size={18} /></div><div className="gps-details"><span><Radio size={15} />{run.currentGps ? "GPS live" : "Awaiting GPS"}</span><span><MapPin size={15} />{run.totalDistanceKm || 0} km plan</span><span><PackageCheck size={15} />{runShipments.filter((item) => item.status === "delivered").length} delivered</span></div><button onClick={() => scenario.setSurface("facilities")}>Open warehouse scheduling</button></section><section className="gps-card"><RunMap run={run} shipments={runShipments} /></section></div> : <section className="panel driver-shipment-tab"><div className="section-heading"><div><span className="eyebrow">Truck run manifest</span><h2>Every shipment on this truck</h2></div><Pill tone={allDelivered ? "positive" : "warning"}>{allDelivered ? "Ready to close" : "In progress"}</Pill></div>{runShipments.map((shipment) => <article className="document-row driver-shipment-row" key={shipment.id}><div><b>{shipment.awbNumber}</b><span>{shipment.pickup.formattedAddress} → {shipment.delivery.formattedAddress}</span><small>{shipment.package.description} · {shipment.package.weightKg / 1000} t · {shipment.status.replaceAll("_", " ")}</small></div><div className="heading-actions">{actionsFor(shipment.status).map(([status, label, description]) => <button key={status} disabled={Boolean(busy)} onClick={() => void updateShipment(shipment, status, description)}>{busy === shipment.id ? "Saving…" : label}</button>)}{["pickup_confirmed", "picked_up", "in_transit", "at_hub", "out_for_delivery"].includes(shipment.status) && <button disabled={Boolean(busy)} onClick={() => void updateShipment(shipment, "exception", "Operational exception reported by driver")}>Report exception</button>}{shipment.status === "delivered" && <Pill tone="positive">Delivered</Pill>}</div></article>)}{!runShipments.length && <div className="empty-state"><b>No shipment rows are linked to this run</b><span>Ask Fleet Operations to repair the manifest assignment.</span></div>}<div className="heading-actions"><button className="action-button action-button--primary" disabled={!allDelivered || Boolean(busy) || run.status !== "EN_ROUTE"} onClick={() => void closeRun()}><BadgeCheck size={16} />{busy === run.id ? "Closing…" : "All shipments delivered — free truck"}</button>{!allDelivered && <span className="inline-note">Deliver each shipment before releasing the truck.</span>}</div></section>}
    <form className="panel pod-form" onSubmit={(event) => void capturePod(event)}><div><ScanLine size={16} /><b>Cryptographic proof of delivery</b></div><p className="inline-note">Choose a delivered shipment. Evidence is sealed with a server-generated SHA-256 hash.</p><label>Delivered shipment<select value={podShipment?.id ?? ""} onChange={(event) => { setPodShipmentId(event.target.value); setOtpState("idle"); setOtpCode(""); }}>{deliveredShipments.length ? deliveredShipments.map((item) => <option key={item.id} value={item.id}>{item.awbNumber} · {item.package.description}</option>) : <option value="">No delivered shipment</option>}</select></label><label>Recipient name<input value={recipient} onChange={(event) => setRecipient(event.target.value)} /></label><label>Delivery note<input value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} /></label><div className="pod-evidence-grid"><label>Recipient signature image<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readImage(file, 500_000).then(setSignatureDataUrl).catch((reason: Error) => setError(reason.message)); }} /><span>{signatureDataUrl ? "Signature attached" : "PNG/JPEG up to 500 KB"}</span></label><label>Delivery photo<input type="file" accept="image/*" capture="environment" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readImage(file, 900_000).then(setPhotoDataUrl).catch((reason: Error) => setError(reason.message)); }} /><span>{photoDataUrl ? "Photo attached" : "Image up to 900 KB"}</span></label></div>{highValuePod && <div className="pod-otp"><b>High-value consignment verification</b>{otpState === "idle" ? <button type="button" disabled={Boolean(busy)} onClick={() => void requestOtp()}>Send OTP to Shipper</button> : otpState === "sent" ? <><input inputMode="numeric" maxLength={6} placeholder="6-digit OTP" value={otpCode} onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, ""))} /><button type="button" disabled={otpCode.length !== 6 || Boolean(busy)} onClick={() => void verifyOtp()}>Verify OTP</button></> : <Pill tone="positive">OTP verified</Pill>}</div>}<button type="submit" disabled={Boolean(busy) || !podShipment || (!signatureDataUrl && !photoDataUrl) || (highValuePod && otpState !== "verified")}>Save proof of delivery</button></form>
  </>;
}
