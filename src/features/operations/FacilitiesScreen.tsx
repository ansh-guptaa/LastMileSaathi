import { CheckCircle2, Clock3, RefreshCw, Truck, Warehouse } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import {
  createLiveFacilityAppointment,
  subscribeToDockDoors,
  subscribeToFacilities,
  subscribeToFacilityAppointments,
  updateLiveFacilityAppointment,
} from "../../adapters/firebase/facilities";
import type {
  LiveDockDoor,
  LiveFacility,
  LiveFacilityAppointment,
} from "../../adapters/firebase/realtimeLogisticsTypes";
import { Pill } from "../../shared/components/Pill";

const activeStatuses = new Set(["ARRIVED", "WAITING", "AT_DOCK", "LOADING", "UNLOADING"]);
const displayTime = (value: { toDate(): Date } | undefined) =>
  value?.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) ?? "—";
const title = (value: string) =>
  value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const defaultSlot = () => {
  const start = new Date();
  start.setHours(start.getHours() + 1);
  return { start, end: new Date(start.getTime() + 2 * 60 * 60_000) };
};

export function FacilitiesScreen({ scenario }: { readonly scenario: ScenarioViewModel }) {
  const [facilities, setFacilities] = useState<readonly LiveFacility[]>([]);
  const [facilityId, setFacilityId] = useState("");
  const [docks, setDocks] = useState<readonly LiveDockDoor[]>([]);
  const [appointments, setAppointments] = useState<readonly LiveFacilityAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [action, setAction] = useState<string>();

  useEffect(
    () =>
      subscribeToFacilities(
        (items) => {
          setFacilities(items);
          setFacilityId((current) => current || items[0]?.id || "");
          setLoading(false);
          setError(undefined);
        },
        (reason) => {
          setError(reason.message);
          setLoading(false);
        },
      ),
    [],
  );

  useEffect(() => {
    if (!facilityId) return;
    const stopDocks = subscribeToDockDoors(
      facilityId,
      (items) => {
        setDocks(items);
        setLoading(false);
      },
      (reason) => {
        setError(reason.message);
        setLoading(false);
      },
    );
    const stopAppointments = subscribeToFacilityAppointments(
      facilityId,
      setAppointments,
      (reason) => setError(reason.message),
    );
    return () => {
      stopDocks();
      stopAppointments();
    };
  }, [facilityId]);

  const facility = facilities.find((item) => item.id === facilityId);
  const matchingLoads = useMemo(
    () =>
      facility
        ? scenario.loads.filter(
            (load) =>
              Boolean(load.backendId) &&
              load.status !== "cancelled" &&
              [load.pickup.name, load.delivery.name, load.pickup.id, load.delivery.id].some((value) =>
                value.toLowerCase().includes(facility.address.city.toLowerCase()),
              ),
          )
        : [],
    [facility, scenario.loads],
  );
  const waiting = appointments.filter((item) => item.status === "WAITING").length;
  const risk = appointments.filter((item) => ["MISSED", "RESCHEDULE_REQUIRED"].includes(item.status)).length;
  const canRequest = ["shipper", "operations"].includes(scenario.role);
  const canOperate = ["fleet", "driver", "operations"].includes(scenario.role);

  const run = async (key: string, work: () => Promise<unknown>) => {
    setAction(key);
    setError(undefined);
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Warehouse update failed.");
    } finally {
      setAction(undefined);
    }
  };

  const requestSlot = (shipmentId: string, type: "PICKUP" | "DELIVERY") => {
    if (!facility) return;
    const slot = defaultSlot();
    void run(`request-${shipmentId}`, () =>
      createLiveFacilityAppointment(facility.id, {
        shipmentIds: [shipmentId],
        type,
        requestedWindow: slot,
        expectedArrival: slot.start,
      }),
    );
  };

  const progress = (appointment: LiveFacilityAppointment) => {
    const transitions: Partial<Record<LiveFacilityAppointment["status"], LiveFacilityAppointment["status"]>> = {
      REQUESTED: "CONFIRMED",
      CONFIRMED: "ARRIVED",
      ARRIVED: "WAITING",
      WAITING: "AT_DOCK",
      AT_DOCK: appointment.type === "PICKUP" ? "LOADING" : "UNLOADING",
      LOADING: "COMPLETED",
      UNLOADING: "COMPLETED",
      RESCHEDULE_REQUIRED: "CONFIRMED",
    };
    const status = transitions[appointment.status];
    if (!status) return;
    const patch: Record<string, unknown> = {
      status,
      dockDoorId: appointment.dockDoorId ?? docks.find((item) => item.status === "AVAILABLE")?.id,
    };
    const at = new Date().toISOString();
    if (status === "CONFIRMED") {
      patch.confirmedWindow = {
        start: appointment.requestedWindow.start.toDate().toISOString(),
        end: appointment.requestedWindow.end.toDate().toISOString(),
      };
    }
    if (status === "ARRIVED") patch.actualArrival = at;
    if (status === "WAITING") patch.checkInAt = at;
    if (["LOADING", "UNLOADING"].includes(status)) patch.serviceStartedAt = at;
    if (status === "COMPLETED") patch.serviceCompletedAt = at;
    void run(appointment.id, () => updateLiveFacilityAppointment(appointment.facilityId, appointment.id, patch));
  };

  if (loading && !facility) {
    return <section className="panel empty-state large"><RefreshCw className="auth-spinner" /><b>Connecting to live warehouses</b><span>Loading facility, dock, and appointment records from PostgreSQL.</span></section>;
  }
  if (error && !facility) {
    return <section className="panel empty-state large"><b>Live warehouse data is unavailable</b><span>{error}</span><span>No fixture schedule has been substituted.</span></section>;
  }
  if (!facility) {
    return <section className="panel empty-state large"><b>No active facilities</b><span>Run the production seed or create a facility in Operations.</span></section>;
  }

  return <>
    <div className="page-heading"><div><span className="eyebrow">Live warehouse scheduling</span><h1>{scenario.role === "fleet" ? "Confirm docks and manage arrivals" : scenario.role === "driver" ? "Execute warehouse handoffs" : "Book a live loading or delivery slot"}</h1><p>Facility capacity, bay status, and truck progress come directly from PostgreSQL and update through the live event stream.</p></div><Pill tone="positive">Live</Pill></div>
    {error && <div className="notice"><span>{error}</span><b>Live backend</b></div>}
    <section className="panel warehouse-controls"><label><Warehouse size={16} />Facility<select value={facility.id} onChange={(event) => setFacilityId(event.target.value)}>{facilities.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.address.city}</option>)}</select></label><span>{facility.code} · {title(facility.type)} · {facility.operatingHours.openHour}:00–{facility.operatingHours.closeHour}:00</span></section>
    <section className="panel warehouse-summary"><div><span>Bookings</span><b>{appointments.length}</b></div><div><span>Trucks waiting</span><b>{waiting}</b></div><div><span>Needs attention</span><b>{risk}</b></div><div><span>Available bays</span><b>{docks.filter((dock) => dock.status === "AVAILABLE").length} / {docks.length}</b></div></section>
    <section className="panel bay-timeline-panel"><div className="section-heading"><div><span className="eyebrow">Live dock registry</span><h2>Loading and unloading bays</h2></div><Clock3 size={18} /></div><div className="dock-grid">{docks.map((dock) => <article className={`dock-card dock-card--${dock.status.toLowerCase()}`} key={dock.id}><Warehouse size={17} /><b>{dock.doorNumber}</b><span>{title(dock.type)}</span><Pill tone={dock.status === "AVAILABLE" ? "positive" : dock.status === "MAINTENANCE" ? "warning" : "info"}>{title(dock.status)}</Pill></article>)}</div></section>
    <section className="panel booking-list"><div className="section-heading"><div><span className="eyebrow">Truck activity</span><h2>Live appointments</h2></div><Truck size={18} /></div>{appointments.length ? appointments.map((appointment) => {
      const nextLabel: Partial<Record<LiveFacilityAppointment["status"], string>> = { REQUESTED: "Confirm dock slot", CONFIRMED: "Mark arrived at gate", ARRIVED: "Check in", WAITING: "Move to dock", AT_DOCK: appointment.type === "PICKUP" ? "Start loading" : "Start unloading", LOADING: "Complete loading", UNLOADING: "Complete unloading", RESCHEDULE_REQUIRED: "Confirm new slot" };
      return <article key={appointment.id}><div><b>{appointment.shipmentIds.length} shipment{appointment.shipmentIds.length === 1 ? "" : "s"} · {appointment.type === "PICKUP" ? "Loading" : "Unloading"}</b><span>{appointment.vehicleId ?? "Vehicle pending"} · expected {displayTime(appointment.expectedArrival)}</span></div><div><Pill tone={appointment.status === "COMPLETED" ? "positive" : activeStatuses.has(appointment.status) ? "warning" : "info"}>{title(appointment.status)}</Pill><small>{appointment.dockDoorId ? docks.find((dock) => dock.id === appointment.dockDoorId)?.doorNumber ?? "Assigned bay" : "Bay pending"}{appointment.detentionMinutes ? ` · detention ${appointment.detentionMinutes} min` : ""}</small></div>{canOperate && nextLabel[appointment.status] && <button disabled={action === appointment.id} onClick={() => progress(appointment)}>{action === appointment.id ? "Saving…" : nextLabel[appointment.status]}</button>}</article>;
    }) : <div className="empty-state"><b>No live bookings at this facility</b><span>Request a slot for a backend shipment below.</span></div>}</section>
    {canRequest && <section className="panel"><div className="section-heading"><div><span className="eyebrow">Request a dock slot</span><h2>Backend shipments at {facility.address.city}</h2></div><CheckCircle2 size={18} /></div>{matchingLoads.length ? <div className="simple-request-list">{matchingLoads.map((load) => {
      const pickup = load.pickup.name.toLowerCase().includes(facility.address.city.toLowerCase()) || load.pickup.id.toLowerCase().includes(facility.address.city.toLowerCase());
      const backendId = load.backendId!;
      return <article key={load.id}><div><b>{load.pickup.name} → {load.delivery.name}</b><span>{load.commodity} · {load.weightT} t</span></div><button disabled={action === `request-${backendId}`} onClick={() => requestSlot(backendId, pickup ? "PICKUP" : "DELIVERY")}>{action === `request-${backendId}` ? "Requesting…" : `Request ${pickup ? "loading" : "unloading"} slot`}</button></article>;
    })}</div> : <div className="empty-state"><b>No live shipment uses this city</b><span>Create a shipment for {facility.address.city} or select another facility.</span></div>}</section>}
  </>;
}
