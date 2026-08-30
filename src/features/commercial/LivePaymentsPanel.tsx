import { ActionButton } from "@hackathon-os/product-ui";
import { CircleDollarSign, ReceiptText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { localApi } from "../../adapters/local/api";
import { subscribeToLiveEvents } from "../../adapters/local/liveEvents";
import type { ScenarioViewModel } from "../../app/scenario";
import { money } from "../../shared/formatting";

interface CommercialRecord {
  readonly id: string;
  readonly kind: "rate_confirmation" | "invoice" | "payment" | "dispute";
  readonly shipmentId: string;
  readonly ownerId: string;
  readonly createdAt: string;
  readonly amount?: number;
  readonly invoiceNumber?: string;
  readonly invoiceId?: string;
  readonly status?: string;
}

export function LivePaymentsPanel({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const deliveredLoads = useMemo(
    () => scenario.loads.filter((load) => Boolean(load.backendId) && load.lifecycleStatus === "delivered"),
    [scenario.loads],
  );
  const [selectedLoadId, setSelectedLoadId] = useState<string>();
  const selectedLoad = deliveredLoads.find((load) => load.id === selectedLoadId) ?? deliveredLoads[0];
  const selectedShipmentId = selectedLoad?.backendId;
  const [records, setRecords] = useState<readonly CommercialRecord[]>([]);
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!selectedShipmentId) { if (active) setRecords([]); return Promise.resolve(); }
      return localApi<CommercialRecord[]>(`/shipments/${selectedShipmentId}/commercial`)
        .then((nextRecords) => { if (active) setRecords(nextRecords); })
        .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : "Unable to load invoice records."); });
    };
    void sync();
    const stop = subscribeToLiveEvents(["commercial_changed", "runs_changed"], () => void sync(), (error) => { if (active) setMessage(error.message); });
    return () => { active = false; stop(); };
  }, [selectedShipmentId]);

  const invoice = records.find((record) => record.kind === "invoice");
  const payment = records.find((record) => record.kind === "payment");
  const issueInvoice = async () => {
    if (!selectedLoad?.backendId) return;
    setBusy(true); setMessage(undefined);
    try {
      await localApi(`/shipments/${selectedLoad.backendId}/commercial`, {
        method: "POST",
        body: JSON.stringify({ kind: "invoice", data: { amount: Math.round(selectedLoad.referenceDedicatedPrice), status: "submitted", invoiceNumber: `LMS-${selectedLoad.awbNumber ?? selectedLoad.backendId.slice(-6)}` } }),
      });
      setRecords(await localApi<CommercialRecord[]>(`/shipments/${selectedLoad.backendId}/commercial`));
      setMessage("Invoice issued and available to the shipper.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to issue the invoice."); }
    finally { setBusy(false); }
  };
  const recordPayment = async () => {
    if (!selectedLoad?.backendId || !invoice) return;
    setBusy(true); setMessage(undefined);
    try {
      await localApi(`/shipments/${selectedLoad.backendId}/commercial`, {
        method: "POST",
        body: JSON.stringify({ kind: "payment", data: { invoiceId: invoice.id, amount: invoice.amount ?? selectedLoad.referenceDedicatedPrice, status: "settled" } }),
      });
      setRecords(await localApi<CommercialRecord[]>(`/shipments/${selectedLoad.backendId}/commercial`));
      setMessage("Payment recorded. The fleet can now see the settlement.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to record the payment."); }
    finally { setBusy(false); }
  };
  const raiseDispute = async () => {
    if (!selectedLoad?.backendId || !invoice || !disputeReason.trim()) { setMessage("Add a reason before opening a commercial review."); return; }
    setBusy(true); setMessage(undefined);
    try {
      await localApi(`/shipments/${selectedLoad.backendId}/commercial`, {
        method: "POST",
        body: JSON.stringify({ kind: "dispute", data: { invoiceId: invoice.id, amount: invoice.amount ?? selectedLoad.referenceDedicatedPrice, status: "open", reason: disputeReason.trim() } }),
      });
      setRecords(await localApi<CommercialRecord[]>(`/shipments/${selectedLoad.backendId}/commercial`));
      setDisputeReason(""); setMessage("Commercial review opened and shared with the fleet.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to open the commercial review."); }
    finally { setBusy(false); }
  };

  return <section className="panel payment-panel">
    <div className="section-heading"><div><span className="eyebrow">Live invoicing</span><h2>Delivery, invoice, and settlement</h2></div><ReceiptText size={18} /></div>
    {!deliveredLoads.length ? <div className="empty-state"><b>No delivered live shipments yet</b><span>Invoices become available after the driver confirms delivery for a PostgreSQL-backed shipment.</span></div> : <>
      <label className="form-label">Delivered shipment<select value={selectedLoad?.id ?? ""} onChange={(event) => setSelectedLoadId(event.target.value)}>{deliveredLoads.map((load) => <option key={load.id} value={load.id}>{load.awbNumber ?? load.id} · {load.pickup.name} → {load.delivery.name}</option>)}</select></label>
      <div className="invoice-card"><div><b>{money.format(invoice?.amount ?? selectedLoad.referenceDedicatedPrice)}</b><span>{payment ? "Payment settled" : invoice ? "Invoice submitted" : "Ready to invoice"}</span></div><span>{invoice?.invoiceNumber ?? `Freight for ${selectedLoad.awbNumber ?? "delivered shipment"}`}</span>
        {(scenario.role === "fleet" || scenario.role === "operations") && !invoice && <ActionButton disabled={busy} onPress={() => void issueInvoice}><ReceiptText size={16} />{busy ? "Issuing invoice…" : scenario.role === "operations" ? "Issue invoice for fleet" : "Issue invoice"}</ActionButton>}
        {scenario.role === "shipper" && invoice && !payment && <ActionButton disabled={busy} onPress={() => void recordPayment}><CircleDollarSign size={16} />{busy ? "Recording payment…" : "Record payment"}</ActionButton>}
      </div>
      {message && <p className="inline-note" role="status"><b>{message}</b></p>}
      {scenario.role === "shipper" && invoice && !payment && <div className="heading-actions"><label className="form-label">Need a review?<input value={disputeReason} maxLength={500} placeholder="Describe the invoice issue" onChange={(event) => setDisputeReason(event.target.value)} /></label><button type="button" disabled={busy} onClick={() => void raiseDispute()}>Raise invoice dispute</button></div>}
      {records.length > 0 && <div className="simple-request-list">{records.map((record) => <article key={record.id}><div><b>{record.kind === "rate_confirmation" ? "Carrier settlement prepared" : record.kind === "invoice" ? "Invoice issued" : record.kind === "payment" ? "Payment recorded" : "Commercial dispute"}</b><span>{new Date(record.createdAt).toLocaleString("en-IN")}</span></div><b>{record.amount ? money.format(record.amount) : record.status ?? "Recorded"}</b></article>)}</div>}
    </>}
  </section>;
}
