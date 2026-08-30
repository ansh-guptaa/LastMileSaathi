import { useEffect, useMemo, useRef, useState } from "react";
import {
  DemoAuditPort,
  DeterministicTelemetryPort,
  OfflineQueuePort,
} from "../adapters/hackos";
import {
  OrToolsFleetSelectionGateway,
  OrToolsSelectionGateway,
} from "../adapters/optimizerGateway";
import { can } from "../domain/auth";
import { demoLoads, plannedReturnTruck, facilitySeed, detentionPolicySeed } from "../domain/fixtures";
import {
  optimizeBackhaulWithGateway,
  reoptimizeWithGateway,
} from "../domain/optimizer";
import { createFlexibilityOffer, findMinimumFlexibility, type FlexibilityAnalysis, type FlexibilityOffer } from "../domain/flexToFill";
import type {
  CargoUnit,
  Location,
  LoadExplanation,
  LoadRequest,
  Bundle,
  FleetQuote,
  OptimizationResult,
  TripStop,
  Vehicle,
} from "../domain/types";
import { transitionLoad } from "../domain/workflow";
import { applyFleetPlanRecommendations, fleetPlan, type FleetPlan, type OperationalTrip } from "../domain/fleetPlanning";
import {
  createBenchmarkScenario,
  createOpportunityBenchmarkScenario,
  runOpportunityBatch,
  runOpportunityComparison,
  runBenchmark as runFleetBenchmark,
  type OpportunityBatchResult,
  type OpportunityComparison,
  type BenchmarkResult,
  type Liquidity,
  runPhysicalLoadabilityBenchmark,
  type PhysicalBenchmarkResult,
  type PhysicalBenchmarkScenarioType,
  runAppointmentBatch,
  runAppointmentComparison,
  type AppointmentBatch,
  type AppointmentComparison,
  type FacilityCongestion,
} from "../domain/benchmark";
import {
  etaSla,
  exceptionFor,
  reconcileOperationalExceptions,
  requiredDocumentsReady,
  upsertException,
  type ComplianceDocument,
  type PodEvidence,
  type TripException,
} from "../domain/operations";
import {
  demoRoles,
  complianceSeed,
  draftToLoad,
  documentReadinessForNewShipment,
  fleetSeed,
  historyEntry,
  type ActivityItem,
  type DemoRole,
  type OptimizationHistoryEntry,
  type RouteIntent,
  type ShipmentDraft,
  type ShipmentDocumentReadiness,
  validateShipmentDraft,
} from "./product";
import { formatImportError, parseScenarioImport, serializeScenario } from "./scenarioPersistence";
import type { Surface } from "./navigation";
import {
  prepareOpportunity,
  corridorOutcomeHistory,
  isOpportunityReady,
  outcomeFromLifecycle,
  recommendationFingerprint,
  vehicleOpportunityHistory,
  type DepartureOption,
  type CorridorOpportunity,
  type OpportunityOutcome,
  type PreparedOpportunity,
  type ScenarioEvent,
} from "../domain/opportunity";
import {
  awardOffer,
  changeOfferStatus,
  confirmRate,
  createInvoice,
  createRateConfirmation,
  createTender,
  expireCommercial,
  reconcileBundleRates,
  submitOffer,
  transitionInvoice,
  updateInvoiceAdjustment,
  type CarrierOffer,
  type CommercialDispute,
  type FreightTender,
  type InvoiceAdjustment,
  type InvoiceRecord,
  type RateConfirmation,
  type TenderType,
} from "../domain/commercial";
import { planLoadability, type CommittedCargoPlacement, type LoadPlanResult, type LoadPlanVersion, type RehandlingPolicy } from "../domain/loadability";
import { appointmentConstraints, appointmentRisk, dwell, findSlots, serviceDuration, transitionAppointment, type DetentionPolicy, type Facility, type FacilityAppointment } from "../domain/facility";
import { applyPreparedDryRun, authorizeComplianceMutation, carrierTransporterId, draftFromGoods, ewayComplianceProfile, makeGoodsDocuments, movementDepartureDecision, movementReadiness, prepareDryRun, syncOperationalEway, validateConsolidated, validateEwayDraft, type ConsolidatedEwayDraft, type DryRunOperation, type EwayBillDraft, type EwayLifecycleRecord, type EwayOperation, type GoodsDocument } from "../domain/eway";
import { firebaseInitialization } from "../adapters/firebase/firebaseApp";
import { localApi } from "../adapters/local/api";
import { createShipment as createApiShipment, setShipmentStatus as setApiShipmentStatus, subscribeToAllShipments, subscribeToDriverShipments, subscribeToFleetShipments, subscribeToMarketplaceShipments, subscribeToPendingFleetShipments, subscribeToShipperShipments, updateShipment as updateApiShipment } from "../adapters/firebase/shipments";
import { lifecycleToLegacyLoadStatus, loadToShipmentInput, shipmentToLoad } from "../adapters/firebase/shipmentMapper";
import { appendTrackingEvent } from "../adapters/firebase/tracking";
import { createNotification } from "../adapters/firebase/notifications";
import { createNegotiation, respondToNegotiation, subscribeToNegotiations } from "../adapters/firebase/negotiations";
import { createVehicle as createApiVehicle, deleteVehicle as deleteApiVehicle, subscribeToVehicles, updateVehicle as updateApiVehicle } from "../adapters/firebase/vehicles";
import { vehicleRecordToVehicle, vehicleToRecordInput } from "../adapters/firebase/vehicleMapper";
import { createWarehouseAppointment, subscribeToWarehouseAppointments, updateWarehouseAppointment } from "../adapters/firebase/appointments";
import { warehouseAppointmentToFacilityAppointment } from "../adapters/firebase/appointmentMapper";
import type { ShipmentLifecycle, ShipmentRecord, TrackingEvent } from "../adapters/firebase/logisticsTypes";

export type DisruptionKind =
  "cancellation" | "pickup_delay" | "vehicle_unavailable";
const baseStorageKey = "last-mile-saathi-session-v2";
const scenarioStorageKey = (firebaseUid?: string) => firebaseUid ? `${baseStorageKey}:${firebaseUid}` : baseStorageKey;
const profileStorageKey = (firebaseUid?: string) => `last-mile-saathi-profiles-v1:${firebaseUid ?? "demo"}`;
const scenarioStart = plannedReturnTruck.departAt;
const emptyLocation = { id: "unassigned-location", name: "No backend location", km: 0, lat: 20.5937, lng: 78.9629 };
const emptyVehicle: Vehicle = { id: "unassigned-vehicle", registration: "No backend vehicle", type: "closed-container", carrier: "Unassigned", weightCapacityT: 0, volumeCapacityM3: 0, maxDetourKm: 0, start: emptyLocation, end: emptyLocation, departAt: 0, finishBy: 0, baseRouteKm: 0, available: false };
const futureEvents: readonly ScenarioEvent[] = [
  {
    id: "future-load-1",
    at: scenarioStart + 40 * 60 * 1000,
    type: "LOAD_POSTED",
    sourceForecastId: "flagship-opportunity",
    load: {
      ...demoLoads[0],
      id: "actual-nagpur-201",
      shipper: "Actual posting · Vidarbha Chemicals",
      status: "open" as const,
    },
  },
  {
    id: "future-load-2",
    at: scenarioStart + 58 * 60 * 1000,
    type: "LOAD_POSTED",
    sourceForecastId: "flagship-opportunity",
    load: {
      ...demoLoads[2],
      id: "actual-nagpur-202",
      shipper: "Actual posting · Dongargarh Agro",
      status: "open" as const,
    },
  },
] as const;
const emptyProfiles = (): ProfileState => ({ shipper: {}, fleet: {}, driver: {}, operations: {} });
const normalizeProfiles = (value: unknown): ProfileState => {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const cleanRole = (role: keyof ProfileState) => Object.fromEntries(Object.entries(source[role] && typeof source[role] === "object" && !Array.isArray(source[role]) ? source[role] as Record<string, unknown> : {}).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return { shipper: cleanRole("shipper"), fleet: cleanRole("fleet"), driver: cleanRole("driver"), operations: cleanRole("operations") };
};
const mergeProfiles = (first: ProfileState, second: ProfileState): ProfileState => ({ shipper: { ...first.shipper, ...second.shipper }, fleet: { ...first.fleet, ...second.fleet }, driver: { ...first.driver, ...second.driver }, operations: { ...first.operations, ...second.operations } });
const readStoredProfiles = (key: string, fallback: unknown): ProfileState => {
  try { const raw = localStorage.getItem(key); return raw ? normalizeProfiles(JSON.parse(raw) as unknown) : normalizeProfiles(fallback); }
  catch { return normalizeProfiles(fallback); }
};
const readSession = (storageKey: string): { readonly state: Record<string, unknown>; readonly recoveryNotice?: string } => {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return { state: {} };
  const parsed = parseScenarioImport(raw);
  if (parsed.candidate) return { state: parsed.candidate };
  // Secondary defence for sessions written by older broken builds. The invalid
  // value is never hydrated; a normal baseline remains recoverable.
  // Recover independently valid profile fields before replacing a broken
  // operational snapshot. A stale quote or live record must never erase them.
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return { state: { profiles: normalizeProfiles(value.profiles) }, recoveryNotice: `Saved operational data was refreshed safely: ${formatImportError(parsed.errors[0])}` };
  } catch {
    return { state: {}, recoveryNotice: `Saved operational data was refreshed safely: ${formatImportError(parsed.errors[0])}` };
  }
};

export interface ProfileState {
  shipper: Record<string, string>;
  fleet: Record<string, string>;
  driver: Record<string, string>;
  operations: Record<string, string>;
}

export interface ScenarioViewModel {
  readonly surface: Surface;
  readonly marketplaceFocusLoadId?: string;
  readonly profiles: ProfileState;
  updateProfile(role: keyof ProfileState, data: Record<string, string>): void;
  readonly loads: readonly LoadRequest[];
  readonly result?: OptimizationResult;
  readonly optimizing: boolean;
  readonly accepted: boolean;
  readonly acceptedLoadIds: readonly string[];
  readonly telemetryProgress: number;
  readonly telemetryCount: number;
  readonly offlineCount: number;
  readonly notice: string;
  readonly decisions: ReadonlyMap<string, LoadExplanation>;
  readonly role: DemoRole;
  readonly fleet: readonly Vehicle[];
  readonly selectedVehicle: Vehicle;
  readonly routeIntents: readonly RouteIntent[];
  readonly history: readonly OptimizationHistoryEntry[];
  readonly activity: readonly ActivityItem[];
  readonly exceptions: readonly TripException[];
  readonly podRecords: readonly PodEvidence[];
  readonly documentReadiness: readonly ShipmentDocumentReadiness[];
  readonly documents: readonly ComplianceDocument[];
  readonly sla: ReturnType<typeof etaSla>;
  readonly fleetPlans: readonly FleetPlan[];
  readonly proposedFleetPlan?: FleetPlan;
  readonly operationalTrips: readonly OperationalTrip[];
  readonly benchmark?: BenchmarkResult;
  readonly physicalBenchmark?: PhysicalBenchmarkResult;
  readonly appointmentComparison?: AppointmentComparison;
  readonly appointmentBatch?: AppointmentBatch;
  readonly opportunityComparison?: OpportunityComparison;
  readonly opportunityBatch?: OpportunityBatchResult;
  readonly preparedOpportunities: readonly PreparedOpportunity[];
  readonly opportunityOutcomes: readonly OpportunityOutcome[];
  readonly corridorHistory: ReturnType<typeof corridorOutcomeHistory>;
  readonly vehicleOpportunity: ReturnType<typeof vehicleOpportunityHistory>;
  readonly tenders: readonly FreightTender[];
  readonly offers: readonly CarrierOffer[];
  /** Manual Fleet Operator price proposals. Optimizer results remain separate. */
  readonly fleetQuotes: readonly FleetQuote[];
  readonly rateConfirmations: readonly RateConfirmation[];
  readonly invoices: readonly InvoiceRecord[];
  readonly commercialBundleRevenue: ReturnType<typeof reconcileBundleRates>;
  readonly loadPlan: LoadPlanResult;
  readonly loadPlanVersions: readonly LoadPlanVersion[];
  readonly committedPlacements: readonly CommittedCargoPlacement[];
  readonly physicalPolicy: RehandlingPolicy;
  readonly facilities: readonly Facility[];
  readonly appointments: readonly FacilityAppointment[];
  readonly detentionPolicy: DetentionPolicy;
  readonly goodsDocuments: readonly GoodsDocument[];
  readonly ewayDrafts: readonly EwayBillDraft[];
  readonly ewayHistory: readonly EwayLifecycleRecord[];
  readonly dryRunOperations: readonly DryRunOperation[];
  readonly consolidatedEway?: ConsolidatedEwayDraft;
  readonly flexOffers: readonly FlexibilityOffer[];
  readonly flexAnalysis?: FlexibilityAnalysis;
  readonly movementDocumentation: ReturnType<typeof movementReadiness>;
  readonly scenarioTime: number;
  readonly nextScenarioEventAt?: number;
  setSurface(surface: Surface): void;
  openMarketplaceShipment(id: string): void;
  clearMarketplaceFocus(): void;
  setRole(role: DemoRole): void;
  reset(): void;
  loadFlagship(): void;
  exportScenario(): void;
  importScenario(raw: string): string | undefined;
  selectVehicle(id: string): void;
  setVehicleAvailability(id: string, available: boolean): void;
  addVehicle(vehicle: Vehicle): string | undefined;
  deleteVehicle(id: string): string | undefined;
  saveRouteIntent(
    intent: Omit<RouteIntent, "id"> & {
      readonly id?: string;
      readonly origin?: Location;
      readonly destination?: Location;
    },
  ): string | undefined;
  createShipment(draft: ShipmentDraft): readonly string[];
  updateShipment(id: string, draft: ShipmentDraft): readonly string[];
  updateShipmentContactDetails(
    id: string,
    details: Pick<ShipmentDraft, "contactName" | "contactPhone" | "deliveryRemark">,
  ): readonly string[];
  updateShipmentPackageDetails(
    id: string,
    cargoUnits: readonly CargoUnit[],
  ): readonly string[];
  cancelShipment(id: string): void;
  acknowledgeException(id: string): void;
  resolveException(id: string, note?: string): void;
  actOnException(id: string): Promise<void>;
  capturePod(input: {
    readonly recipientName: string;
    readonly deliveryNote: string;
    readonly photo?: File;
    readonly acknowledgement?: string;
  }): Promise<readonly string[]>;
  updateLiveShipmentStatus(
    shipmentId: string,
    status: ShipmentLifecycle,
    description: string,
    location?: TrackingEvent["location"],
  ): Promise<boolean>;
  runFleetPlanning(trigger?: string, vehicleOverride?: Vehicle): Promise<FleetPlan | undefined>;
  applyFleetPlan(): void;
  submitFleetQuote(input: { readonly shipmentId: string; readonly vehicleId: string; readonly quotedPrice: number }): readonly string[];
  submitFleetQuotes(inputs: readonly { readonly shipmentId: string; readonly vehicleId: string; readonly quotedPrice: number }[]): readonly string[];
  withdrawFleetQuote(quoteId: string): readonly string[];
  respondToFleetQuote(quoteId: string, decision: "accepted" | "rejected"): readonly string[];
  planAcceptedFleetQuotes(vehicleId: string, shipmentIds: readonly string[], driverId?: string): Promise<readonly string[]>;
  completeTruckRun(runId: string): Promise<string | undefined>;
  completeLegacyTruckRun(vehicleId: string, shipmentIds: readonly string[]): Promise<string | undefined>;
  runBenchmark(seed: number, liquidity: Liquidity): Promise<void>;
  runPhysicalBenchmark(seed: number, scenario: PhysicalBenchmarkScenarioType): void;
  runAppointmentComparison(seed: number, congestion: FacilityCongestion): void;
  runAppointmentBatch(seed: number): void;
  runOpportunityComparison(seed: number, liquidity: Liquidity): Promise<void>;
  runOpportunityBatch(seed: number): Promise<void>;
  prepareBackhaul(
    vehicleId: string,
    opportunity: CorridorOpportunity,
    option: DepartureOption,
  ): void;
  createReturnPlan(preparedId: string): void;
  cancelPreparedOpportunity(preparedId: string): void;
  createTender(shipmentId: string, type: TenderType): void;
  submitCommercialOffer(tenderId: string, vehicleId: string, amount: number, note?: string, supersedesOfferId?: string): void;
  withdrawCommercialOffer(offerId: string): void;
  rejectCommercialOffer(offerId: string): void;
  awardCommercialOffer(tenderId: string, offerId: string): void;
  confirmCommercialRate(confirmationId: string): void;
  createCommercialInvoice(confirmationId: string): void;
  updateInvoiceAdjustment(invoiceId: string, adjustment: InvoiceAdjustment): void;
  reopenTender(tenderId: string): void;
  submitCommercialInvoice(invoiceId: string): void;
  approveCommercialInvoice(invoiceId: string): void;
  settleCommercialInvoice(invoiceId: string): void;
  raiseInvoiceDispute(invoiceId: string, reason: CommercialDispute["reason"], note: string): void;
  resolveInvoiceDispute(invoiceId: string, note: string): void;
  advanceScenario(minutes: number): void;
  advanceToNextScenarioEvent(): void;
  runOptimization(): Promise<boolean>;
  acceptBundle(): Promise<void>;
  advanceTelemetry(): Promise<void>;
  queueProof(kind: "pickup" | "delivery" | "pod"): Promise<void>;
  reportLoadPlanMismatch(note: string): void;
  requestAppointment(shipmentId: string, facilityId: string, type: "PICKUP" | "DELIVERY"): void;
  confirmAppointment(appointmentId: string, dockDoorId: string, start: number, end: number): void;
  findAppointmentSlots(appointmentId: string): void;
  progressAppointment(appointmentId: string, action: "ARRIVE" | "CHECK_IN" | "START_SERVICE" | "COMPLETE_SERVICE" | "DEPART", reason?: string): void;
  markCargoNotReady(appointmentId: string): void;
  runEwayPreflight(draftId: string): void;
  runEwayOperation(draftId: string, operation: EwayOperation): void;
  applyDryRunOperation(operationId: string): void;
  prepareConsolidatedEway(): void;
  syncOffline(): void;
  disrupt(kind: DisruptionKind): Promise<void>;
  findMinimumFlexibility(shipmentId: string): Promise<void>;
  createFlexibilityOffer(): void;
  acceptFlexibilityOffer(offerId: string): void;
  declineFlexibilityOffer(offerId: string): void;
}

export function useScenario(options: { readonly authenticatedRole?: DemoRole; readonly demoRoleSwitching?: boolean; readonly firebaseUid?: string } = {}): ScenarioViewModel {
  const liveMode = Boolean(options.firebaseUid);
  // Browser safety snapshots are scoped to the authenticated account. A driver
  // signing in after a shipper on the same browser must never inherit or
  // overwrite that shipper's local workspace envelope.
  const storageKey = useMemo(() => scenarioStorageKey(options.firebaseUid), [options.firebaseUid]);
  const initialSession = useMemo(() => readSession(storageKey), [storageKey]);
  const initial = initialSession.state;
  const initialRole = options.authenticatedRole ?? (initial.role as DemoRole | undefined) ?? "operations";
  const telemetry = useRef(new DeterministicTelemetryPort()).current;
  const offlineQueue = useRef(new OfflineQueuePort((initial.offlineQueueEntries as readonly import("../adapters/hackos").OfflineMutation[] | undefined) ?? [])).current;
  const audit = useRef(new DemoAuditPort()).current;
  const optimizerGateway = useRef(new OrToolsSelectionGateway()).current;
  const fleetOptimizerGateway = useRef(
    new OrToolsFleetSelectionGateway(),
  ).current;
  const [surface, setSurface] = useState<Surface>(
    initialRole === "shipper"
      ? "marketplace"
      : initialRole === "fleet"
        ? "fleet"
        : initialRole === "driver"
          ? "driver"
          : "dispatch",
  );
  const [workspaceReady, setWorkspaceReady] = useState(!options.firebaseUid);
  const [marketplaceFocusLoadId, setMarketplaceFocusLoadId] = useState<string>();
  const profilesKey = useMemo(() => profileStorageKey(options.firebaseUid), [options.firebaseUid]);
  const [profiles, setProfiles] = useState<ProfileState>(() => readStoredProfiles(profilesKey, initial.profiles ?? emptyProfiles()));
  const updateProfile = (profileRole: keyof ProfileState, data: Record<string, string>) => {
    setProfiles((prev) => {
      const next = { ...prev, [profileRole]: { ...prev[profileRole], ...data } };
      localStorage.setItem(profilesKey, JSON.stringify(next));
      if (options.firebaseUid) void localApi("/me/workspace-profile", { method: "PUT", body: JSON.stringify({ data: next }) }).catch(() => setNotice("Profile saved on this device. The backend will be retried when it reconnects."));
      return next;
    });
    setNotice(`${demoRoles[profileRole].label} profile updated.`);
  };
  useEffect(() => {
    if (!options.firebaseUid) return;
    let active = true;
    void localApi<{ readonly data: ProfileState }>("/me/workspace-profile").then(({ data }) => {
      if (!active) return;
      setProfiles((current) => {
        const merged = mergeProfiles(current, normalizeProfiles(data));
        localStorage.setItem(profilesKey, JSON.stringify(merged));
        if (JSON.stringify(merged) !== JSON.stringify(data)) void localApi("/me/workspace-profile", { method: "PUT", body: JSON.stringify({ data: merged }) }).catch(() => undefined);
        return merged;
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [options.firebaseUid, profilesKey]);
  const [loads, setLoads] = useState<readonly LoadRequest[]>(
    liveMode ? [] : (initial.loads as readonly LoadRequest[] | undefined) ?? demoLoads,
  );
  const [result, setResult] = useState<OptimizationResult | undefined>(
    initial.result as OptimizationResult | undefined,
  );
  const [optimizing, setOptimizing] = useState(false);
  const [accepted, setAccepted] = useState(Boolean(initial.accepted));
  const [acceptedLoadIds, setAcceptedLoadIds] = useState<readonly string[]>(
    (initial.acceptedLoadIds as readonly string[] | undefined) ?? [],
  );
  const [telemetryProgress, setTelemetryProgress] = useState(
    Number(initial.telemetryProgress ?? 0),
  );
  const [telemetryCount, setTelemetryCount] = useState(
    Number(initial.telemetryCount ?? 0),
  );
  const [offlineQueueEntries, setOfflineQueueEntries] = useState(
    () => (initial.offlineQueueEntries as readonly import("../adapters/hackos").OfflineMutation[] | undefined) ?? [],
  );
  const offlineCount = offlineQueueEntries.length;
  const [notice, setNotice] = useState(initialSession.recoveryNotice ?? (liveMode ? "Connecting to the local operations backend." : "Flagship scenario loaded."));
  const [role, setRole] = useState<DemoRole>(initialRole);
  const [fleet, setFleet] = useState<readonly Vehicle[]>(
    (liveMode ? [] : ((initial.fleet as readonly Vehicle[] | undefined) ?? fleetSeed)).map((vehicle) => ({
      ...vehicle,
      cargoBay: vehicle.cargoBay ?? fleetSeed.find((seed) => seed.id === vehicle.id)?.cargoBay,
    })),
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    liveMode ? "" : ((initial.selectedVehicleId as string | undefined) ?? plannedReturnTruck.id),
  );
  const [fleetQuotes, setFleetQuotes] = useState<readonly FleetQuote[]>(
    (initial.fleetQuotes as readonly FleetQuote[] | undefined) ?? [],
  );
  const remoteVehicleIds = useRef<ReadonlySet<string>>(new Set());
  const remoteShipmentIds = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const initialization = firebaseInitialization();
    if (initialization.kind !== "ready" || !options.firebaseUid) return;
    const latest = new Map<string, ShipmentRecord>();
    const remoteQuotes = new Map<string, FleetQuote>();
    const negotiationUnsubscribes = new Map<string, () => void>();
    const publishQuotes = () => {
      setFleetQuotes((items) => {
        const localOnly = items.filter((item) => !item.id.startsWith("firestore-negotiation-") && !item.backendNegotiationId);
        const synced = [...remoteQuotes.values()].map((incoming) => {
          const localMatch = items.find((item) => item.backendNegotiationId === incoming.backendNegotiationId);
          return localMatch ? { ...incoming, id: localMatch.id } : incoming;
        });
        return [...localOnly, ...synced];
      });
    };
    const syncNegotiations = (records: readonly ShipmentRecord[]) => {
      const activeIds = new Set(records.map((record) => record.id));
      negotiationUnsubscribes.forEach((unsubscribe, shipmentId) => {
        if (!activeIds.has(shipmentId)) {
          unsubscribe();
          negotiationUnsubscribes.delete(shipmentId);
          [...remoteQuotes.keys()].filter((key) => key.startsWith(`${shipmentId}:`)).forEach((key) => remoteQuotes.delete(key));
        }
      });
      records.forEach((record) => {
        if (negotiationUnsubscribes.has(record.id)) return;
        const unsubscribe = subscribeToNegotiations(initialization.services.db, record.id, (negotiations) => {
          [...remoteQuotes.keys()].filter((key) => key.startsWith(`${record.id}:`)).forEach((key) => remoteQuotes.delete(key));
          negotiations.filter((item) => item.type === "price" && item.initiatedByRole === "fleet" && (role !== "fleet" || item.initiatedBy === options.firebaseUid)).forEach((item) => {
            const createdAt = item.createdAt?.toMillis?.() ?? Date.now();
            remoteQuotes.set(`${record.id}:${item.id}`, {
              id: `firestore-negotiation-${item.id}`,
              backendNegotiationId: item.id,
              shipmentId: record.id,
              vehicleId: item.vehicleId ?? "remote-vehicle",
              fleetOperatorId: item.initiatedBy,
              quotedPrice: Number(item.proposedValue),
              suggestedPrice: record.pricing.estimatedCost,
              status: item.status === "accepted" ? "ACCEPTED" : item.status === "rejected" ? "REJECTED" : "PENDING",
              createdAt,
              updatedAt: item.respondedAt?.toMillis?.() ?? createdAt,
            });
          });
          publishQuotes();
        }, unavailable);
        negotiationUnsubscribes.set(record.id, unsubscribe);
      });
    };
    const publish = (records: readonly ShipmentRecord[]) => {
      records.forEach((record) => latest.set(record.id, record));
      const incoming = [...latest.values()].map(shipmentToLoad);
      setLoads((current) => {
        const previous = remoteShipmentIds.current;
        const nextIds = new Set(incoming.map((item) => item.id));
        remoteShipmentIds.current = nextIds;
        return [...current.filter((item) => !previous.has(item.id) && !nextIds.has(item.id)), ...incoming];
      });
      syncNegotiations([...latest.values()]);
      setNotice((current) => current.startsWith("The local operations API is unavailable") || current.startsWith("Connecting to the local operations backend") ? "Live operations data connected." : current);
      if (role === "driver" && incoming.length) {
        const assignedVehicleId = records.find((record) => record.assignment.vehicleId)?.assignment.vehicleId;
        const driverVehicle = fleet.find((vehicle) => vehicle.id === assignedVehicleId) ?? fleet[0] ?? emptyVehicle;
        const stops: TripStop[] = [{
          id: "driver-manifest-start",
          kind: "start",
          location: driverVehicle.start,
          plannedAt: Date.now(),
          weightAfterT: 0,
          volumeAfterM3: 0,
          legKm: 0,
        }];
        let previousLocation = driverVehicle.start;
        let weight = 0;
        let volume = 0;
        const addStop = (kind: TripStop["kind"], load: LoadRequest, location: LoadRequest["pickup"], sign: 1 | -1) => {
          const legKm = Math.round(Math.hypot((location.lat - previousLocation.lat) * 111, (location.lng - previousLocation.lng) * 103));
          weight += sign * load.weightT;
          volume += sign * load.volumeM3;
          stops.push({ id: `driver-${kind}-${load.id}`, kind, location, loadId: load.id, plannedAt: Date.now() + stops.length * 60 * 60_000, weightAfterT: Math.max(0, weight), volumeAfterM3: Math.max(0, volume), legKm });
          previousLocation = location;
        };
        incoming.forEach((load) => { addStop("pickup", load, load.pickup, 1); addStop("delivery", load, load.delivery, -1); });
        const finalLegKm = Math.round(Math.hypot((driverVehicle.end.lat - previousLocation.lat) * 111, (driverVehicle.end.lng - previousLocation.lng) * 103));
        stops.push({ id: "driver-manifest-end", kind: "end", location: driverVehicle.end, plannedAt: Date.now() + stops.length * 60 * 60_000, weightAfterT: 0, volumeAfterM3: 0, legKm: finalLegKm });
        const totalKm = stops.reduce((sum, stop) => sum + stop.legKm, 0);
        const bundle: Bundle = {
          id: `driver-manifest-${incoming.map((load) => load.id).join("-")}`,
          loadIds: incoming.map((load) => load.id), stops, totalKm,
          detourKm: Math.max(0, totalKm - driverVehicle.baseRouteKm),
          revenue: incoming.reduce((sum, load) => sum + load.referenceDedicatedPrice, 0),
          carrierCost: 0, contribution: 0, recoveredCapacityKm: 0, serviceSlackMinutes: 0, objectiveValue: 0,
          explanations: incoming.map((load) => ({ loadId: load.id, accepted: true, reasons: ["Assigned in the live fleet workspace."] })),
        };
        setSelectedVehicleId(driverVehicle.id);
        setResult({ bundles: [bundle], selected: bundle, rejected: [], objectivePolicy: "Live assigned-driver manifest", runId: `driver-live-${Date.now()}` });
        setAccepted(true);
        setAcceptedLoadIds(bundle.loadIds);
      }
    };
    const unavailable = () => setNotice("The local operations API is unavailable. Reconnect to continue working with shared shipments.");
    const withNegotiationCleanup = (unsubscribe: () => void) => () => {
      unsubscribe();
      negotiationUnsubscribes.forEach((stop) => stop());
    };
    if (role === "shipper") return withNegotiationCleanup(subscribeToShipperShipments(initialization.services.db, options.firebaseUid, publish, unavailable));
    if (role === "operations") return withNegotiationCleanup(subscribeToAllShipments(initialization.services.db, publish, unavailable));
    if (role === "driver") return withNegotiationCleanup(subscribeToDriverShipments(initialization.services.db, options.firebaseUid, publish, unavailable));
    const fleetRecords = new Map<string, ShipmentRecord>();
    const mergeFleetRecords = (records: readonly ShipmentRecord[]) => { records.forEach((record) => fleetRecords.set(record.id, record)); publish([...fleetRecords.values()]); };
    const marketplace = subscribeToMarketplaceShipments(initialization.services.db, mergeFleetRecords, unavailable);
    const pending = subscribeToPendingFleetShipments(initialization.services.db, mergeFleetRecords, unavailable);
    const assigned = subscribeToFleetShipments(initialization.services.db, options.firebaseUid, mergeFleetRecords, unavailable);
    return () => { marketplace(); pending(); assigned(); negotiationUnsubscribes.forEach((stop) => stop()); };
  }, [options.firebaseUid, role, fleet]);
  useEffect(() => {
    const initialization = firebaseInitialization();
    if (!["fleet", "operations", "driver"].includes(role) || initialization.kind !== "ready" || !options.firebaseUid) return;
    return subscribeToVehicles(initialization.services.db, options.firebaseUid, (records) => {
      const incoming = records.map(vehicleRecordToVehicle);
      setFleet((current) => {
        const previous = remoteVehicleIds.current;
        const nextIds = new Set(incoming.map((vehicle) => vehicle.id));
        remoteVehicleIds.current = nextIds;
        return [...current.filter((vehicle) => !previous.has(vehicle.id) && !nextIds.has(vehicle.id)), ...incoming];
      });
      setNotice((current) => current.startsWith("Live fleet inventory is unavailable") ? "Live fleet inventory reconnected." : current);
    }, () => setNotice("Live fleet inventory is unavailable. No fixture vehicles were substituted."));
  }, [options.firebaseUid, role]);
  const [routeIntents, setRouteIntents] = useState<readonly RouteIntent[]>(
    liveMode ? [] : (initial.routeIntents as readonly RouteIntent[] | undefined) ?? [
      {
        id: "route-flagship",
        vehicleId: plannedReturnTruck.id,
        originId: plannedReturnTruck.start.id,
        destinationId: plannedReturnTruck.end.id,
        departAt: plannedReturnTruck.departAt,
        finishBy: plannedReturnTruck.finishBy,
        maxDetourKm: plannedReturnTruck.maxDetourKm,
        status: "selected",
      },
    ],
  );
  const [history, setHistory] = useState<readonly OptimizationHistoryEntry[]>(
    (initial.history as readonly OptimizationHistoryEntry[] | undefined) ?? [],
  );
  const [activity, setActivity] = useState<readonly ActivityItem[]>(
    (initial.activity as readonly ActivityItem[] | undefined) ?? [],
  );
  const [exceptions, setExceptions] = useState<readonly TripException[]>(
    (initial.exceptions as readonly TripException[] | undefined) ?? [],
  );
  const [podRecords, setPodRecords] = useState<readonly PodEvidence[]>(
    (initial.podRecords as readonly PodEvidence[] | undefined) ?? [],
  );
  const [documents] = useState<readonly ComplianceDocument[]>(
    liveMode ? [] : (initial.documents as readonly ComplianceDocument[] | undefined) ??
      complianceSeed,
  );
  const [fleetPlans, setFleetPlans] = useState<readonly FleetPlan[]>(
    (initial.fleetPlans as readonly FleetPlan[] | undefined) ?? [],
  );
  const [proposedFleetPlan, setProposedFleetPlan] = useState<
    FleetPlan | undefined
  >(initial.proposedFleetPlan as FleetPlan | undefined);
  const [operationalTrips, setOperationalTrips] = useState<readonly OperationalTrip[]>(
    (initial.operationalTrips as readonly OperationalTrip[] | undefined) ?? [],
  );
  const [benchmark, setBenchmark] = useState<BenchmarkResult | undefined>(
    initial.benchmark as BenchmarkResult | undefined,
  );
  const [physicalBenchmark, setPhysicalBenchmark] = useState<PhysicalBenchmarkResult | undefined>(
    initial.physicalBenchmark as PhysicalBenchmarkResult | undefined,
  );
  const [appointmentComparison, setAppointmentComparison] = useState<AppointmentComparison | undefined>(initial.appointmentComparison as AppointmentComparison | undefined);
  const [appointmentBatch, setAppointmentBatch] = useState<AppointmentBatch | undefined>(initial.appointmentBatch as AppointmentBatch | undefined);
  const [opportunityComparison, setOpportunityComparison] = useState<
    OpportunityComparison | undefined
  >(initial.opportunityComparison as OpportunityComparison | undefined);
  const [opportunityBatch, setOpportunityBatch] = useState<
    OpportunityBatchResult | undefined
  >(initial.opportunityBatch as OpportunityBatchResult | undefined);
  const [preparedOpportunities, setPreparedOpportunities] = useState<
    readonly PreparedOpportunity[]
  >(
    (initial.preparedOpportunities as
      readonly PreparedOpportunity[] | undefined) ?? [],
  );
  const [scenarioTime, setScenarioTime] = useState(
    Number(initial.scenarioTime ?? scenarioStart),
  );
  const [processedEventIds, setProcessedEventIds] = useState<readonly string[]>(
    (initial.processedEventIds as readonly string[] | undefined) ?? [],
  );
  const [opportunityOutcomes, setOpportunityOutcomes] = useState<
    readonly OpportunityOutcome[]
  >(
    (initial.opportunityOutcomes as readonly OpportunityOutcome[] | undefined) ?? [],
  );
  const [tenders, setTenders] = useState<readonly FreightTender[]>(
    (initial.tenders as readonly FreightTender[] | undefined) ?? [],
  );
  const [offers, setOffers] = useState<readonly CarrierOffer[]>(
    (initial.offers as readonly CarrierOffer[] | undefined) ?? [],
  );
  const [rateConfirmations, setRateConfirmations] = useState<
    readonly RateConfirmation[]
  >(
    (initial.rateConfirmations as readonly RateConfirmation[] | undefined) ?? [],
  );
  const [invoices, setInvoices] = useState<readonly InvoiceRecord[]>(
    (initial.invoices as readonly InvoiceRecord[] | undefined) ?? [],
  );
  const [committedPlacements, setCommittedPlacements] = useState<readonly CommittedCargoPlacement[]>(
    (initial.committedPlacements as readonly CommittedCargoPlacement[] | undefined) ?? [],
  );
  const [loadPlanVersions, setLoadPlanVersions] = useState<readonly LoadPlanVersion[]>(
    (initial.loadPlanVersions as readonly LoadPlanVersion[] | undefined) ?? [],
  );
  const [physicalPolicy] = useState<RehandlingPolicy>((initial.physicalPolicy as RehandlingPolicy | undefined) ?? "NO_REHANDLING");
  const [facilities] = useState<readonly Facility[]>(liveMode ? [] : (initial.facilities as readonly Facility[] | undefined) ?? facilitySeed);
  const [appointments, setAppointments] = useState<readonly FacilityAppointment[]>((initial.appointments as readonly FacilityAppointment[] | undefined) ?? []);
  const remoteAppointmentIds = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const initialization = firebaseInitialization();
    const liveShipments = loads.filter((load) => Boolean(load.backendId));
    if (initialization.kind !== "ready" || !options.firebaseUid || !liveShipments.length) return;
    const latest = new Map<string, FacilityAppointment>();
    const publish = () => {
      const incoming = [...latest.values()];
      setAppointments((current) => {
        const previous = remoteAppointmentIds.current;
        const nextIds = new Set(incoming.map((item) => item.id));
        remoteAppointmentIds.current = nextIds;
        return [...current.filter((item) => !previous.has(item.id) && !nextIds.has(item.id)), ...incoming];
      });
    };
    const unsubscribes = liveShipments.map((load) => subscribeToWarehouseAppointments(initialization.services.db, load.backendId!, (records) => {
      [...latest.keys()].filter((key) => key.startsWith(`${load.backendId}:`)).forEach((key) => latest.delete(key));
      records.forEach((record) => latest.set(`${load.backendId}:${record.id}`, warehouseAppointmentToFacilityAppointment(record)));
      publish();
    }, () => setNotice("Live warehouse bookings are unavailable. No fixture schedule was substituted.")));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [loads, options.firebaseUid]);
  const [detentionPolicy] = useState<DetentionPolicy>((initial.detentionPolicy as DetentionPolicy | undefined) ?? detentionPolicySeed);
  const [goodsDocuments, setGoodsDocuments] = useState<readonly GoodsDocument[]>(liveMode ? [] : (initial.goodsDocuments as readonly GoodsDocument[] | undefined) ?? makeGoodsDocuments(demoLoads));
  const [documentReadiness, setDocumentReadiness] = useState<readonly ShipmentDocumentReadiness[]>((initial.documentReadiness as readonly ShipmentDocumentReadiness[] | undefined) ?? []);
  const [ewayDrafts, setEwayDrafts] = useState<readonly EwayBillDraft[]>(
    liveMode
      ? []
      : ((initial.ewayDrafts as readonly EwayBillDraft[] | undefined) ??
          makeGoodsDocuments(demoLoads)
            .slice(0, 3)
            .map((goods) =>
              draftFromGoods(
                goods,
                demoLoads.find((load) => load.id === goods.shipmentId)!,
                plannedReturnTruck,
                scenarioStart,
              ),
            )),
  );
  const [ewayHistory, setEwayHistory] = useState<readonly EwayLifecycleRecord[]>((initial.ewayHistory as readonly EwayLifecycleRecord[] | undefined) ?? []);
  const [dryRunOperations, setDryRunOperations] = useState<readonly DryRunOperation[]>((initial.dryRunOperations as readonly DryRunOperation[] | undefined) ?? []);
  const [consolidatedEway, setConsolidatedEway] = useState<ConsolidatedEwayDraft | undefined>(initial.consolidatedEway as ConsolidatedEwayDraft | undefined);
  const [flexOffers, setFlexOffers] = useState<readonly FlexibilityOffer[]>((initial.flexOffers as readonly FlexibilityOffer[] | undefined) ?? []);
  const [flexAnalysis, setFlexAnalysis] = useState<FlexibilityAnalysis | undefined>(initial.flexAnalysis as FlexibilityAnalysis | undefined);
  const selectedVehicle =
    fleet.find((item) => item.id === selectedVehicleId) ??
    fleet[0] ??
    (liveMode ? emptyVehicle : plannedReturnTruck);
  const selected = result?.selected;
  const bundleForOperationalTrip = (trip: OperationalTrip): Bundle => {
    const tripLoads = loads.filter((load) => trip.loadIds.includes(load.id));
    const revenue = tripLoads.reduce((sum, load) => sum + load.referenceDedicatedPrice, 0);
    const totalKm = trip.stops.reduce((sum, stop) => sum + stop.legKm, 0);
    return { id: `bundle-${trip.id}`, loadIds: trip.loadIds, stops: trip.stops, totalKm, detourKm: Math.max(0, totalKm - (fleet.find((vehicle) => vehicle.id === trip.vehicleId)?.baseRouteKm ?? 0)), revenue, carrierCost: revenue, contribution: 0, recoveredCapacityKm: 0, serviceSlackMinutes: 0, objectiveValue: 0, explanations: trip.loadIds.map((loadId) => ({ loadId, accepted: true, reasons: ["Applied FleetPlan operational commitment."] })) };
  };
  const operationalTripForBundle = (bundle: Bundle, vehicle: Vehicle, fleetPlanId: string, status: OperationalTrip["status"]): OperationalTrip => ({
    id: `RT-${vehicle.id.replace("truck-", "20")}`,
    fleetPlanId,
    vehicleId: vehicle.id,
    loadIds: bundle.loadIds,
    stops: bundle.stops,
    status,
    physicalState: "RECOMPUTE_REQUIRED",
    createdAt: scenarioTime,
  });
  const sla = useMemo(() => etaSla(selected, loads), [loads, selected]);
  const record = (action: string, detail: string) => {
    const item = {
      id: `${Date.now()}-${action}`,
      at: Date.now(),
      action,
      detail,
    };
    setActivity((items) => items.some((entry) => entry.action === action && entry.detail === detail) ? items : [item, ...items].slice(0, 30));
    audit.record(action, detail);
  };
  // Authenticated workspaces are restored from PostgreSQL before their first
  // save. This prevents an empty browser or stale local fixture state from
  // overwriting the durable backend snapshot.
  useEffect(() => {
    if (!options.firebaseUid) return;
    let active = true;
    void localApi<{ readonly data: Record<string, unknown> }>("/workspace")
      .then(({ data }) => {
        if (!active) return;
        const snapshot = serializeScenario(data);
        const parsed = parseScenarioImport(snapshot);
        if (parsed.candidate && snapshot !== localStorage.getItem(storageKey)) {
          localStorage.setItem(storageKey, snapshot);
          window.location.reload();
          return;
        }
        if (!parsed.candidate) {
          // Older workspace envelopes can contain useful profile fields even
          // when live operational references have gone stale. Migrate those
          // fields into their independent durable record before refreshing the
          // operational snapshot.
          const recovered = normalizeProfiles(data.profiles);
          setProfiles((current) => {
            const merged = mergeProfiles(current, recovered);
            localStorage.setItem(profilesKey, JSON.stringify(merged));
            void localApi("/me/workspace-profile", { method: "PUT", body: JSON.stringify({ data: merged }) }).catch(() => undefined);
            return merged;
          });
        }
        setWorkspaceReady(true);
      })
      .catch(() => { if (active) setWorkspaceReady(true); });
    return () => { active = false; };
  }, [options.firebaseUid, profilesKey, storageKey]);
  useEffect(() => {
    if (!workspaceReady) return;
    const snapshot = serializeScenario({
        profiles,
        loads,
        result,
        accepted,
        acceptedLoadIds,
        telemetryProgress,
        telemetryCount,
        offlineQueueEntries,
        fleet,
        selectedVehicleId,
        routeIntents,
        history,
        activity,
        exceptions,
        // A no-billing build must never attempt to retain image bytes in the
        // scenario envelope. The evidence details persist, while the preview
        // remains only in the active browser session.
        podRecords: podRecords.map((pod) => ({ ...pod, photoDataUrl: undefined })),
        documents,
        fleetPlans,
        proposedFleetPlan,
        operationalTrips,
        benchmark,
        physicalBenchmark,
        appointmentComparison,
        appointmentBatch,
        opportunityComparison,
        opportunityBatch,
        preparedOpportunities,
        opportunityOutcomes,
        tenders,
        offers,
        fleetQuotes,
        rateConfirmations,
        invoices,
        committedPlacements,
        loadPlanVersions,
        physicalPolicy,
        facilities,
        appointments,
        detentionPolicy,
        goodsDocuments,
        documentReadiness,
        ewayDrafts,
        ewayHistory,
        dryRunOperations,
        consolidatedEway,
        flexOffers,
        flexAnalysis,
        scenarioTime,
        processedEventIds,
      });
    localStorage.setItem(storageKey, snapshot);
    // The snapshot is a safety net for the remaining local workflow modules
    // while their normalized PostgreSQL records are migrated feature by feature.
    if (options.firebaseUid) void localApi("/workspace", { method: "PUT", body: JSON.stringify({ data: JSON.parse(snapshot) }) }).catch(() => undefined);
  }, [
    accepted,
    acceptedLoadIds,
    activity,
    documents,
    fleetPlans,
    exceptions,
    fleet,
    history,
    loads,
    offlineQueueEntries,
    routeIntents,
    selectedVehicleId,
    telemetryCount,
    telemetryProgress,
    result,
    podRecords,
    profiles,
    proposedFleetPlan,
    operationalTrips,
    options.firebaseUid,
    storageKey,
    workspaceReady,
    benchmark,
    physicalBenchmark,
    appointmentComparison,
    appointmentBatch,
    opportunityComparison,
    opportunityBatch,
    preparedOpportunities,
    opportunityOutcomes,
    tenders,
    offers,
    fleetQuotes,
    rateConfirmations,
    invoices,
    committedPlacements,
    loadPlanVersions,
    physicalPolicy,
    facilities,
    appointments,
    detentionPolicy,
    goodsDocuments,
    documentReadiness,
    ewayDrafts,
    ewayHistory,
    dryRunOperations,
    consolidatedEway,
    flexOffers,
    flexAnalysis,
    scenarioTime,
    processedEventIds,
  ]);
  // Shared operational records synchronize through PostgreSQL subscriptions.
  // Never reload in response to another tab's localStorage write: two tabs can
  // otherwise continuously reload one another before either workspace opens.
  // Operational assignment is authoritative. A vehicle/carrier change never silently rewrites Part B.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- persisted domain projection from assignment change
    setEwayDrafts((items) => {
      const next = items.map((draft) => {
        const load = loads.find((item) => item.id === draft.shipmentId) ?? loads[0];
        return syncOperationalEway(draft, load, selectedVehicle, scenarioTime);
      });
      return JSON.stringify(next) === JSON.stringify(items) ? items : next;
    });
  }, [loads, scenarioTime, selectedVehicle]);
  useEffect(() => {
    const readiness = movementReadiness(ewayDrafts, consolidatedEway, selectedVehicle, loads, scenarioTime);
    const complianceTypes = new Set(["EWAY_PREFLIGHT_FAILED", "EWAY_PART_B_STALE", "EWAY_VEHICLE_MISMATCH", "EWAY_TRANSPORTER_MISMATCH", "EWAY_EXPIRING", "EWAY_EXPIRED", "CONSOLIDATED_EWAY_NOT_READY"]);
    const desired = new Set<string>();
    if (readiness.issues.some((item) => item.ruleId === "EWB-VALIDITY-EXPIRED")) desired.add("EWAY_EXPIRED");
    else if (ewayDrafts.some((draft) => draft.validUntil && draft.validUntil - scenarioTime <= 8 * 3_600_000)) desired.add("EWAY_EXPIRING");
    if (readiness.issues.some((item) => item.ruleId === "EWB-VEHICLE-MISMATCH")) desired.add("EWAY_VEHICLE_MISMATCH");
    if (readiness.issues.some((item) => item.ruleId === "EWB-TRANSPORTER-MISMATCH")) desired.add("EWAY_TRANSPORTER_MISMATCH");
    if (readiness.issues.some((item) => item.ruleId === "EWB-PARTB-003")) desired.add("EWAY_PART_B_STALE");
    if (readiness.issues.some((item) => item.severity === "INVALID" && item.ruleId.startsWith("EWB-"))) desired.add("EWAY_PREFLIGHT_FAILED");
    if (consolidatedEway && consolidatedEway.validation.status === "INVALID") desired.add("CONSOLIDATED_EWAY_NOT_READY");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the existing exception store idempotently synchronized
    setExceptions((items) => {
      const next = reconcileOperationalExceptions(items, [...complianceTypes] as Parameters<typeof reconcileOperationalExceptions>[1], [...desired] as Parameters<typeof reconcileOperationalExceptions>[2], scenarioTime, selectedVehicle);
      return JSON.stringify(next) === JSON.stringify(items) ? items : next;
    });
  }, [consolidatedEway, ewayDrafts, loads, scenarioTime, selectedVehicle]);
  const authorize = async (action: string, resourceType: string) => {
    const principal = demoRoles[role].principalId;
    const decision = await can({
      action,
      principal: { kind: "human", id: principal, tenantId: "lms-demo" },
      resource: {
        id: selectedVehicle.id,
        type: resourceType,
        tenantId: "lms-demo",
      },
    });
    if (!decision.allowed) setNotice(`Permission required: ${action}`);
    return decision.allowed;
  };
  const run = async (trigger = "Manual rerun"): Promise<boolean> => {
    if (!(await authorize("ops.manage", "trip"))) return false;
    setOptimizing(true);
    try {
      const activeLoads = loads.filter((load) => load.status !== "cancelled");
      const next = await optimizeBackhaulWithGateway(
        activeLoads,
        selectedVehicle,
        optimizerGateway,
        undefined,
        { committedPlacements, loadabilityPolicy: physicalPolicy, appointmentConstraints: appointmentConstraints(appointments, facilities, activeLoads, loadPlanVersions.at(-1)?.result) },
      );
      setResult(next);
      if (next.selected) {
        const physical = planLoadability(selectedVehicle, activeLoads.filter((load) => next.selected?.loadIds.includes(load.id)), { stops: next.selected.stops, committedPlacements, policy: physicalPolicy });
        const planReason: LoadPlanVersion["reason"] = committedPlacements.length ? "REOPTIMIZATION" : "INITIAL_PLAN";
        setLoadPlanVersions((items) => [...items, { id: `load-plan-${Date.now()}`, tripId: `RT-${selectedVehicle.id.replace("truck-", "20")}`, vehicleId: selectedVehicle.id, optimizationRunId: next.runId, generatedAt: Date.now(), reason: planReason, policy: physicalPolicy, result: physical, fingerprint: physical.fingerprint }].slice(-20));
        record("Load plan generated", physical.status);
      }
      setLoads((current) =>
        current.map((load) =>
          next.selected?.loadIds.includes(load.id) && load.status === "open"
            ? { ...load, status: transitionLoad(load.status, "proposed") }
            : load,
        ),
      );
      setAccepted(false);
      setAcceptedLoadIds([]);
      const entry = historyEntry(next, trigger, Date.now());
      setHistory((items) => [...items, entry]);
      const risks = etaSla(next.selected, loads).filter(
        (item) => item.status !== "ON_TRACK",
      );
      setExceptions((items) =>
        risks.reduce(
          (current, risk) =>
            upsertException(
              current,
              exceptionFor(
                risk.status === "LATE" ? "DELIVERY_LATE" : "DELIVERY_RISK",
                Date.now(),
                selectedVehicle,
                loads.find((load) => load.id === risk.shipmentId),
                `Estimated delivery ${risk.status === "LATE" ? "misses" : "has limited slack against"} the promised window.`,
              ),
            ),
          items,
        ),
      );
      setNotice(
        `Optimization completed: ${next.selected?.loadIds.length ?? 0} shipments selected.`,
      );
      record("Optimization run", trigger);
      return true;
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Optimizer unavailable",
      );
      return false;
    } finally {
      setOptimizing(false);
    }
  };
  const actualLoadsFor = (
    prepared: PreparedOpportunity,
    candidates: readonly LoadRequest[],
  ) => {
    const eventLoadIds = new Set<string>(futureEvents.map((event) => event.load.id));
    const vehicle = fleet.find((item) => item.id === prepared.vehicleId);
    return candidates.filter(
      (load) => eventLoadIds.has(load.id) && load.status !== "cancelled" &&
        // Forecasts never enter this list: these are event-materialized LoadRequests only.
        Boolean(vehicle) && load.cargoClass !== "hazmat" &&
        (!load.requiresVehicle || load.requiresVehicle === vehicle?.type) &&
        load.weightT <= (vehicle?.weightCapacityT ?? 0) &&
        load.volumeM3 <= (vehicle?.volumeCapacityM3 ?? 0),
    );
  };
  const persistTerminalOutcome = (
    prepared: PreparedOpportunity,
    actualLoads: readonly LoadRequest[],
    category: OpportunityOutcome["category"],
    now: number,
    optimization?: OptimizationResult,
    acceptedIds?: readonly string[],
  ) => {
    setOpportunityOutcomes((items) => {
      if (items.some((item) => item.preparedOpportunityId === prepared.id)) return items;
      const outcome = outcomeFromLifecycle({ prepared, actualLoads, result: optimization, acceptedLoadIds: acceptedIds, category, now });
      setPreparedOpportunities((opportunities) => opportunities.map((item) => item.id === prepared.id ? { ...item, status: "OUTCOME_RECORDED", outcomeId: outcome.id, outcomeNote: category.replaceAll("_", " ") } : item));
      record("Opportunity outcome recorded", `${prepared.id} · ${category}`);
      return [...items, outcome];
    });
  };
  const evaluateAutomaticOpportunity = async (
    prepared: PreparedOpportunity,
    candidates: readonly LoadRequest[],
    currentFleet: readonly Vehicle[],
    now: number,
  ) => {
    if (prepared.outcomeId || opportunityOutcomes.some((item) => item.preparedOpportunityId === prepared.id)) return;
    const vehicle = currentFleet.find((item) => item.id === prepared.vehicleId);
    const actualLoads = actualLoadsFor(prepared, candidates);
    const fingerprint = recommendationFingerprint(prepared, actualLoads, Boolean(vehicle?.available));
    if (fingerprint === prepared.lastProcessedFingerprint) return;
    setPreparedOpportunities((items) => items.map((item) => item.id === prepared.id ? { ...item, lastProcessedFingerprint: fingerprint, actualCompatibleLoads: actualLoads.length, status: item.status === "PREPARED" ? "WATCHING" : item.status } : item));
    if (!vehicle?.available) {
      persistTerminalOutcome(prepared, actualLoads, "VEHICLE_BECAME_UNAVAILABLE", now);
      setNotice("Prepared opportunity closed: vehicle became unavailable.");
      return;
    }
    if (now > prepared.expiresAt) {
      persistTerminalOutcome(prepared, actualLoads, actualLoads.length ? "OPPORTUNITY_EXPIRED" : "NO_COMPATIBLE_LOAD_MATERIALIZED", now);
      setNotice("Prepared opportunity expired before a feasible load was available.");
      return;
    }
    if (!isOpportunityReady(prepared, actualLoads, now)) return;
    setOptimizing(true);
    try {
      const next = await optimizeBackhaulWithGateway(actualLoads, vehicle, optimizerGateway);
      setResult(next);
      setHistory((items) => [...items, historyEntry(next, `Automatic opportunity: ${prepared.id}`, now)]);
      setPreparedOpportunities((items) => items.map((item) => item.id === prepared.id ? { ...item, recommendationRunId: next.runId, lastProcessedFingerprint: fingerprint, actualCompatibleLoads: actualLoads.length, status: "WATCHING", outcomeNote: next.selected ? "Recommendation ready for manual acceptance" : "Compatible shipments are available, but no feasible bundle satisfies current delivery windows." } : item));
      if (next.selected) {
        setLoads((items) => items.map((load) => next.selected?.loadIds.includes(load.id) && load.status === "open" ? { ...load, status: transitionLoad(load.status, "proposed") } : load));
        setNotice(`Automatic recommendation ready: ${next.selected.loadIds.length} real shipment${next.selected.loadIds.length === 1 ? "" : "s"}. Manual carrier acceptance is required.`);
        record("Opportunity recommendation generated", `${prepared.id} · ${next.runId}`);
      } else {
        setNotice("Compatible shipments are available, but no feasible bundle satisfies the current delivery windows.");
        record("Opportunity recommendation unavailable", prepared.id);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Optimizer unavailable";
      setPreparedOpportunities((items) => items.map((item) => item.id === prepared.id ? { ...item, outcomeNote: `Automatic recommendation failed: ${detail}` } : item));
      setNotice(`Automatic recommendation unavailable: ${detail}`);
      record("Opportunity optimizer unavailable", prepared.id);
    } finally {
      setOptimizing(false);
    }
  };
  const decisions = useMemo(
    () =>
      new Map(
        [...(selected?.explanations ?? []), ...(result?.rejected ?? [])].map(
          (item) => [item.loadId, item],
        ),
      ),
    [selected, result?.rejected],
  );
  const createShipment = (draft: ShipmentDraft) => {
    if (role !== "shipper")
      return ["Switch to the Shipper role to post a shipment"];
    const errors = validateShipmentDraft(draft);
    if (errors.length) return errors;
    const id = `load-user-${Date.now()}`;
    const localLoad = draftToLoad(draft, id);
    setLoads((items) => [...items, localLoad]);
    setDocumentReadiness((items) => [...items, documentReadinessForNewShipment(id, draft.documentExtraction)]);
    const initialization = firebaseInitialization();
    if (initialization.kind === "ready" && options.firebaseUid) {
      void createApiShipment(initialization.services.db, loadToShipmentInput(localLoad, options.firebaseUid)).then((shipmentRecord) => {
        setLoads((items) => items.map((item) => item.id === id ? shipmentToLoad(shipmentRecord) : item));
        setDocumentReadiness((items) => items.map((item) => item.shipmentId === id ? { ...item, shipmentId: shipmentRecord.id } : item));
        setNotice(`Shipment posted to the live marketplace · AWB ${shipmentRecord.awbNumber}.`);
        record("Shipment saved to the operations database", shipmentRecord.awbNumber);
      }).catch(() => {
        setNotice("The shipment could not be saved to the operations database. Check the local API connection and try again.");
      });
    }
    setNotice(
      "Shipment created with document data incomplete. Add GSTIN, invoice and item data before local EWB preflight.",
    );
    record("Shipment posted", draft.shipper);
    return [];
  };
  const syncLiveShipmentDetails = (load: LoadRequest) => {
    const initialization = firebaseInitialization();
    if (initialization.kind !== "ready" || !options.firebaseUid || !load.backendId) return;
    const input = loadToShipmentInput(load, load.shipperId ?? options.firebaseUid);
    void updateApiShipment(initialization.services.db, load.backendId, {
      pickup: input.pickup,
      delivery: input.delivery,
      package: input.package,
      pricing: input.pricing,
      timing: input.timing,
    }).catch(() => setNotice("This shipment change could not be saved to the operations database."));
  };
  const updateShipment = (id: string, draft: ShipmentDraft) => {
    if (role !== "shipper")
      return ["Switch to the Shipper role to edit a shipment"];
    const current = loads.find((item) => item.id === id);
    if (!current) return ["This shipment is no longer available"];
    if (["quoted", "accepted", "planned", "picked_up", "delivered", "cancelled"].includes(current.status))
      return [current.status === "cancelled" ? "Cancelled shipments cannot be edited" : "Shipment details and expected price are locked once a quote has been sent"];
    const errors = validateShipmentDraft(draft);
    if (errors.length) return errors;
    if (current && !["quoted", "accepted", "planned", "picked_up", "delivered", "cancelled"].includes(current.status)) {
      // A changed request is no longer the exact input to the latest optimizer run.
      // Clear its derived outcomes instead of presenting them as current decisions.
      setResult(undefined);
      setAccepted(false);
      setAcceptedLoadIds([]);
      setFlexOffers((items) => items.map((offer) => offer.shipmentId === id && offer.status === "OPEN" ? { ...offer, status: "STALE" } : offer));
    }
    const nextLoad: LoadRequest = { ...draftToLoad(draft, id), status: current.status, backendId: current.backendId, shipperId: current.shipperId, awbNumber: current.awbNumber };
    setLoads((items) =>
      items.map((item) =>
        item.id === id &&
        !["quoted", "accepted", "planned", "picked_up", "delivered", "cancelled"].includes(item.status)
          ? { ...nextLoad, status: item.status }
          : item,
      ),
    );
    syncLiveShipmentDetails(nextLoad);
    setLoadPlanVersions((items) => items.filter((item) => !item.result.placements.some((placement) => placement.loadId === id) || committedPlacements.some((placement) => placement.shipmentId === id)));
    setNotice("Shipment updated; any uncommitted physical plan was invalidated.");
    record("Cargo details added", id);
    return [];
  };
  const updateShipmentContactDetails = (
    id: string,
    details: Pick<ShipmentDraft, "contactName" | "contactPhone" | "deliveryRemark">,
  ) => {
    if (role !== "shipper") return ["Switch to the Shipper role to update shipment contacts"];
    const current = loads.find((item) => item.id === id);
    if (!current) return ["This shipment is no longer available"];
    if (current.status === "cancelled") return ["Cancelled shipments cannot be updated"];
    const contactPhone = details.contactPhone?.trim();
    const deliveryRemark = details.deliveryRemark?.trim();
    if (contactPhone && !/^[+]?[-\d\s]{8,16}$/.test(contactPhone)) return ["Enter a valid contact phone number"];
    if ((deliveryRemark?.length ?? 0) > 500) return ["Delivery remark must be 500 characters or fewer"];
    const nextLoad: LoadRequest = {
      ...current,
      contactName: details.contactName?.trim() || undefined,
      contactPhone: contactPhone || undefined,
      deliveryRemark: deliveryRemark || undefined,
    };
    setLoads((items) => items.map((item) => item.id === id ? {
      ...item,
      contactName: details.contactName?.trim() || undefined,
      contactPhone: contactPhone || undefined,
      deliveryRemark: deliveryRemark || undefined,
    } : item));
    syncLiveShipmentDetails(nextLoad);
    setNotice("Contact and delivery note updated.");
    record("Shipment contact updated", id);
    return [];
  };
  const updateShipmentPackageDetails = (
    id: string,
    cargoUnits: readonly CargoUnit[],
  ) => {
    if (role !== "shipper" && role !== "fleet")
      return ["Only the Shipper or Fleet operator can add package details"];
    const current = loads.find((item) => item.id === id);
    if (!current) return ["This shipment is no longer available"];
    if (["quoted", "accepted", "planned", "picked_up", "delivered", "cancelled"].includes(current.status))
      return ["Package dimensions cannot be changed once a quote has been sent"];
    const errors = validateShipmentDraft({
      shipper: current.shipper,
      commodity: current.commodity,
      cargoClass: current.cargoClass,
      pickupId: current.pickup.id,
      deliveryId: current.delivery.id,
      weightT: current.weightT,
      volumeM3: current.volumeM3,
      requiresVehicle: current.requiresVehicle,
      pickupStart: current.pickupWindow.start,
      pickupEnd: current.pickupWindow.end,
      deliveryStart: current.deliveryWindow.start,
      deliveryEnd: current.deliveryWindow.end,
      priority: current.priority,
      referenceDedicatedPrice: current.referenceDedicatedPrice,
      contactName: current.contactName,
      contactPhone: current.contactPhone,
      deliveryRemark: current.deliveryRemark,
      cargoUnits,
      documentExtraction: current.documentExtraction,
    });
    if (errors.length) return errors;
    setResult(undefined);
    setAccepted(false);
    setAcceptedLoadIds([]);
    setFlexOffers((items) => items.map((offer) => offer.shipmentId === id && offer.status === "OPEN" ? { ...offer, status: "STALE" } : offer));
    const nextLoad: LoadRequest = { ...current, cargoUnits: cargoUnits.map((unit) => ({ ...unit })) };
    setLoads((items) => items.map((item) => item.id === id ? nextLoad : item));
    if (role === "shipper") syncLiveShipmentDetails(nextLoad);
    setLoadPlanVersions((items) => items.filter((item) => !item.result.placements.some((placement) => placement.loadId === id) || committedPlacements.some((placement) => placement.shipmentId === id)));
    setNotice("Package details saved; re-run planning to refresh physical validation.");
    record("Package details added", id);
    return [];
  };
  const cancelShipment = (id: string) => {
    if (role !== "shipper") {
      setNotice("Permission required: shipment.cancel");
      return;
    }
    const cancellable = loads.some(
      (item) => item.id === id && !["accepted", "picked_up", "delivered", "cancelled"].includes(item.status),
    );
    if (cancellable) {
      // Cancellation is a terminal lifecycle event, not an optimizer rejection.
      // Any earlier run must not remain visible as the shipment's current outcome.
      setResult(undefined);
      setAccepted(false);
      setAcceptedLoadIds([]);
    }
    const nextLoads = loads.map((item) =>
      item.id === id &&
        !["accepted", "picked_up", "delivered", "cancelled"].includes(item.status)
        ? { ...item, status: "cancelled" as const }
        : item,
    );
    setLoads(nextLoads);
    setFlexOffers((items) => items.map((offer) => offer.shipmentId === id && offer.status === "OPEN" ? { ...offer, status: "STALE" } : offer));
    setDocumentReadiness((items) => items.map((item) => item.shipmentId === id ? { ...item, status: "CANCELLED" as const } : item));
    const cancelled = loads.find((item) => item.id === id);
    if (cancelled)
      setExceptions((items) =>
        upsertException(
          items,
          exceptionFor(
            "LOAD_CANCELLED",
            Date.now(),
            selectedVehicle,
            cancelled,
            "Shipment was cancelled before completion.",
          ),
        ),
      );
    setNotice("Shipment cancelled.");
    record("Shipment cancelled", id);
    if (cancelled?.backendId) {
      const initialization = firebaseInitialization();
      if (initialization.kind === "ready") {
        void setApiShipmentStatus(initialization.services.db, cancelled.backendId, "cancelled")
          .catch(() => setNotice("The shipment cancellation could not be saved to the operations database."));
      }
    }
    void Promise.all(
      preparedOpportunities
        .filter((item) => !item.outcomeId && item.status !== "CANCELLED")
        .map((item) =>
          evaluateAutomaticOpportunity(item, nextLoads, fleet, scenarioTime),
        ),
    );
  };
  const findFlexibility = async (shipmentId: string) => {
    if (role !== "operations") { setNotice("Permission required: Operations creates flexibility offers."); return; }
    const analysis = findMinimumFlexibility(loads, shipmentId, selectedVehicle);
    if (analysis.status === "UNLOCK_FOUND" && analysis.counterfactualShipment) {
      const authoritative = await optimizeBackhaulWithGateway(loads.map((load) => load.id === shipmentId ? analysis.counterfactualShipment! : load), selectedVehicle, optimizerGateway);
      const before = result?.impact;
      const after = authoritative.impact;
      const effect = before && after ? { selectedShipments: [before.loadsFulfilled, after.loadsFulfilled] as const, carrierContribution: [before.carrierContribution, after.carrierContribution] as const, emptyRunningPct: [before.optimizedEmptyRunningPct, after.optimizedEmptyRunningPct] as const, detourKm: [before.incrementalDetourKm, after.incrementalDetourKm] as const } : analysis.effect;
      setFlexAnalysis({ ...analysis, counterfactualResult: authoritative, effect, evidence: authoritative.selected?.loadIds.includes(shipmentId) ? "Authoritative CP-SAT selects this shipment after the proposed voluntary extension." : analysis.evidence });
    } else setFlexAnalysis(analysis);
    setNotice(analysis.status === "UNLOCK_FOUND" ? "Minimum flexibility calculated; shipment remains unchanged until Shipper consent." : analysis.evidence);
  };
  const createFlexOffer = () => {
    if (role !== "operations" || !flexAnalysis) return;
    const offer = createFlexibilityOffer(flexAnalysis, scenarioTime);
    if (!offer) { setNotice("No valid flexibility offer is available."); return; }
    setFlexOffers((items) => items.some((item) => item.shipmentId === offer.shipmentId && item.relaxationMinutes === offer.relaxationMinutes && item.status === "OPEN") ? items : [...items, offer]);
    setNotice("Offer created. Operations cannot change the shipment window without Shipper consent.");
  };
  const acceptFlexOffer = (offerId: string) => {
    if (role !== "shipper") { setNotice("Only the Shipper can accept this offer."); return; }
    const offer = flexOffers.find((item) => item.id === offerId); const load = offer && loads.find((item) => item.id === offer.shipmentId);
    if (!offer || offer.status !== "OPEN" || !load || !["open", "proposed"].includes(load.status)) { setFlexOffers((items) => items.map((item) => item.id === offerId && item.status === "OPEN" ? { ...item, status: "STALE" } : item)); setNotice("Operating conditions changed. Recalculate this flexibility offer."); return; }
    setLoads((items) => items.map((item) => item.id === load.id ? { ...item, deliveryWindow: offer.proposedWindow, status: item.status === "proposed" ? "open" : item.status } : item));
    setFlexOffers((items) => items.map((item) => item.id === offerId ? { ...item, status: "ACCEPTED", acceptedAt: scenarioTime } : item));
    setResult(undefined); setAccepted(false); setAcceptedLoadIds([]); setNotice("Flexibility accepted. Run the normal optimizer again; acceptance never guarantees selection."); record("Flexibility accepted", load.id);
  };
  const declineFlexOffer = (offerId: string) => { if (role !== "shipper") { setNotice("Only the Shipper can decline this offer."); return; } setFlexOffers((items) => items.map((item) => item.id === offerId && item.status === "OPEN" ? { ...item, status: "DECLINED", declinedAt: scenarioTime } : item)); setNotice("Offer declined. The original delivery window is unchanged."); };
  const acceptBundle = async () => {
    if (!selected || !(await authorize("fleet.manage", "vehicle"))) return;
    setLoads((items) =>
      items.map((item) =>
        selected.loadIds.includes(item.id)
          ? { ...item, status: transitionLoad(item.status, "accepted") }
          : item,
      ),
    );
    setAccepted(true);
    setAcceptedLoadIds(selected.loadIds);
    const prepared = preparedOpportunities.find(
      (item) => item.recommendationRunId === result?.runId,
    );
    if (prepared) {
      persistTerminalOutcome(
        prepared,
        actualLoadsFor(prepared, loads),
        selected.loadIds.length < actualLoadsFor(prepared, loads).length
          ? "PARTIAL_BACKHAUL"
          : "SUCCESSFUL_BACKHAUL",
        scenarioTime,
        result,
        selected.loadIds,
      );
    }
    setNotice("Bundle accepted. Driver trip is ready.");
    record("Bundle accepted", selected.id);
  };
  const advanceTelemetry = async () => {
    if (!accepted || !(await authorize("trip.operate", "trip"))) {
      if (!accepted) setNotice("Accept the bundle before starting the route.");
      return;
    }
    const movement = movementReadiness(ewayDrafts, consolidatedEway, selectedVehicle, loads, scenarioTime);
    const departure = movementDepartureDecision(movement.status);
    if (telemetryProgress === 0 && !departure.allowed) {
      setNotice(`Movement documentation preflight blocked departure: ${departure.reason}${movement.issues.length ? ` · ${movement.issues.filter((item) => item.severity === "INVALID").map((item) => item.ruleId).join(", ")}` : ""}.`);
      record("Movement documentation blocked", "Pre-departure dry-run gate");
      return;
    }
    const next = Math.min(1, telemetryProgress + 0.2);
    setTelemetryProgress(next);
    setTelemetryCount((count) => count + 1);
    telemetry.publish({
      at: Date.now(),
      km: Math.round(next * (selected?.totalKm ?? 0)),
      speedKph: 47,
      status: next === 1 ? "completed" : "en_route",
    });
    setNotice(`Route progress: ${Math.round(next * 100)}%.`);
    record("Route progress", `${Math.round(next * 100)}%`);
  };
  const queueProof = async (kind: "pickup" | "delivery" | "pod") => {
    if (!(await authorize("trip.operate", "trip"))) return;
    if (kind === "pickup") {
      const plan = planLoadability(selectedVehicle, loads.filter((item) => selected?.loadIds.includes(item.id)), { stops: selected?.stops, committedPlacements, policy: physicalPolicy });
      if (plan.status === "INFEASIBLE" || plan.status === "TIME_LIMITED") { setNotice(plan.status === "TIME_LIMITED" ? "Physical loadability could not be confirmed within the planning limit." : `Pickup blocked: ${plan.reasons.join(", ")}`); return; }
      const versionId = `load-plan-${Date.now()}`;
      const picked = loads.filter((item) => selected?.loadIds.includes(item.id) && item.status === "accepted");
      const placements = plan.placements.filter((placement) => picked.some((item) => item.id === placement.loadId) && !committedPlacements.some((item) => item.unitId === placement.unitId));
      if (placements.length) {
        setCommittedPlacements((items) => [...items, ...placements.map((placement) => ({ ...placement, id: `commit-${placement.unitId}`, tripId: `RT-${selectedVehicle.id.replace("truck-", "20")}`, vehicleId: selectedVehicle.id, shipmentId: placement.loadId, loadedAtStopId: selected?.stops.find((stop) => stop.kind === "pickup" && stop.loadId === placement.loadId)?.id ?? "pickup", unloadAtStopId: selected?.stops.find((stop) => stop.kind === "delivery" && stop.loadId === placement.loadId)?.id ?? "delivery", committedAt: Date.now(), committedBy: demoRoles[role].principalId, loadPlanVersionId: versionId }))]);
        setLoadPlanVersions((items) => [...items, { id: versionId, tripId: `RT-${selectedVehicle.id.replace("truck-", "20")}`, vehicleId: selectedVehicle.id, optimizationRunId: result?.runId, generatedAt: Date.now(), reason: "PICKUP_COMMITTED" as const, policy: physicalPolicy, result: plan, fingerprint: plan.fingerprint }].slice(-20));
        record("Placement committed", picked.map((item) => item.id).join(", "));
      } else record("Cargo loaded", picked.map((item) => item.id).join(", "));
      setLoads((items) =>
        items.map((item) =>
          selected?.loadIds.includes(item.id) && item.status === "accepted"
            ? { ...item, status: transitionLoad(item.status, "picked_up") }
            : item,
        ),
      );
    }
    if (kind === "delivery") {
      const delivered = loads.find(
        (item) =>
          selected?.loadIds.includes(item.id) && item.status === "picked_up",
      );
      if (delivered) {
        setLoads((items) =>
          items.map((item) =>
            item.id === delivered.id
              ? { ...item, status: transitionLoad(item.status, "delivered") }
              : item,
          ),
        );
        setExceptions((items) =>
          upsertException(
            items,
            exceptionFor(
              "POD_MISSING",
              Date.now(),
              selectedVehicle,
              delivered,
              "Delivery was confirmed without a captured proof of delivery.",
            ),
          ),
        );
      }
    }
    offlineQueue.enqueue(kind, undefined, scenarioTime);
    setOfflineQueueEntries(offlineQueue.snapshot());
    setNotice(`${kind} confirmation queued for sync.`);
    record("Proof queued", kind);
  };
  const reportLoadPlanMismatch = (note: string) => {
    const shipment = loads.find((item) => selected?.loadIds.includes(item.id) && item.status === "accepted");
    if (!shipment) { setNotice("No planned pickup is available to report."); return; }
    setExceptions((items) => upsertException(items, exceptionFor("LOAD_PLAN_MISMATCH", Date.now(), selectedVehicle, shipment, note || "Driver reported that cargo does not match the planned dimensions.")));
    setNotice("Load-plan mismatch reported for operations review.");
    record("Load-plan mismatch reported", shipment.id);
  };
  const syncLiveAppointment = (appointment: FacilityAppointment) => {
    const shipment = loads.find((item) => item.id === appointment.shipmentIds[0]);
    const initialization = firebaseInitialization();
    if (!shipment?.backendId || !remoteAppointmentIds.current.has(appointment.id) || initialization.kind !== "ready") return;
    const patch = Object.fromEntries(Object.entries(appointment).filter(([key]) => !["id", "shipmentIds", "createdAt", "updatedAt"].includes(key)));
    void updateWarehouseAppointment(initialization.services.db, shipment.backendId, appointment.id, patch)
      .catch(() => setNotice("The warehouse update could not be saved to the operations database."));
  };
  const requestAppointment = (shipmentId: string, facilityId: string, type: "PICKUP" | "DELIVERY") => {
    if (!["shipper", "operations"].includes(role)) { setNotice("Permission required: appointment.request"); return; }
    const shipment = loads.find((item) => item.id === shipmentId); const facility = facilities.find((item) => item.id === facilityId);
    if (!shipment || !facility) { setNotice("Shipment or facility is unavailable."); return; }
    const expectedType = facility.location.id === shipment.pickup.id ? "PICKUP" : facility.location.id === shipment.delivery.id ? "DELIVERY" : undefined;
    if (!expectedType || type !== expectedType) { setNotice("This warehouse is not on the shipment's pickup or delivery route."); return; }
    const existing = appointments.find((item) => item.facilityId === facilityId && item.appointmentType === expectedType && item.shipmentIds.includes(shipmentId) && !["COMPLETED", "CANCELLED", "MISSED"].includes(item.status));
    if (existing) { setNotice(existing.status === "RESCHEDULE_REQUIRED" ? "This shipment already needs a new fleet slot." : "This shipment already has an active warehouse request."); return; }
    const window = expectedType === "PICKUP" ? shipment.pickupWindow : shipment.deliveryWindow;
    const stop = result?.selected?.stops.find((item) => item.loadId === shipmentId && item.kind === type.toLowerCase());
    const appointment: FacilityAppointment = { id: `appointment-${shipmentId}-${expectedType.toLowerCase()}-${scenarioTime}`, facilityId, shipmentIds: [shipmentId], tripId: `RT-${selectedVehicle.id.replace("truck-", "20")}`, stopId: stop?.id ?? `${expectedType.toLowerCase()}-${shipmentId}`, vehicleId: selectedVehicle.id, appointmentType: expectedType, requestedWindow: window, expectedArrival: stop?.plannedAt ?? window.start, status: "REQUESTED", priority: shipment.priority, createdBy: options.firebaseUid ?? demoRoles[role].principalId, createdAt: scenarioTime, updatedAt: scenarioTime };
    setAppointments((items) => [...items, appointment]); setNotice("Warehouse request sent to the fleet operator for slot confirmation."); record("Appointment requested", appointment.id);
    const initialization = firebaseInitialization();
    if (shipment.backendId && initialization.kind === "ready") {
      const input = Object.fromEntries(Object.entries(appointment).filter(([key]) => !["id", "shipmentIds", "createdAt", "updatedAt"].includes(key))) as Omit<FacilityAppointment, "id" | "shipmentIds" | "createdAt" | "updatedAt">;
      void createWarehouseAppointment(initialization.services.db, shipment.backendId, input).then((id) => {
        remoteAppointmentIds.current = new Set([...remoteAppointmentIds.current, id]);
        setAppointments((items) => items.map((item) => item.id === appointment.id ? { ...item, id } : item));
      }).catch(() => setNotice("Warehouse request could not be saved to the operations database."));
    }
  };
  const confirmAppointment = (appointmentId: string, dockDoorId: string, start: number, end: number) => {
    if (!["fleet", "operations"].includes(role)) { setNotice("Permission required: appointment.schedule"); return; }
    const appointment = appointments.find((item) => item.id === appointmentId);
    if (!appointment) return;
    try { const next = transitionAppointment(appointment, "CONFIRMED", scenarioTime, { dockDoorId, confirmedWindow: { start, end } }); setAppointments((items) => items.map((item) => item.id === appointmentId ? next : item)); syncLiveAppointment(next); setNotice(`Appointment confirmed at ${new Date(start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`); record("Appointment confirmed", appointmentId); } catch (error) { setNotice(error instanceof Error ? error.message : "Appointment cannot be confirmed."); }
  };
  const findAppointmentSlots = (appointmentId: string) => {
    if (!["fleet", "operations"].includes(role)) { setNotice("Permission required: appointment.schedule"); return; }
    const appointment = appointments.find((item) => item.id === appointmentId); if (!appointment) return;
    const facility = facilities.find((item) => item.id === appointment.facilityId); const loadsForAppointment = loads.filter((item) => appointment.shipmentIds.includes(item.id));
    const appointmentVehicle = fleet.find((vehicle) => vehicle.id === appointment.vehicleId) ?? selectedVehicle;
    if (!facility) return; const estimate = serviceDuration(facility, appointment.appointmentType, loadsForAppointment, loadPlanVersions.at(-1)?.result);
    const options = findSlots({ facility, appointments, vehicle: appointmentVehicle, loads: loadsForAppointment, type: appointment.appointmentType, requestedWindow: appointment.requestedWindow, expectedArrival: appointment.expectedArrival, serviceMinutes: estimate.totalMinutes });
    if (!options.length) { const next = { ...appointment, status: "RESCHEDULE_REQUIRED" as const, updatedAt: scenarioTime }; setAppointments((items) => items.map((item) => item.id === appointmentId ? next : item)); syncLiveAppointment(next); setNotice("No compatible slot is available in the requested window."); return; }
    confirmAppointment(appointmentId, options[0].dockDoorId, options[0].window.start, options[0].window.end);
  };
  const progressAppointment = (appointmentId: string, action: "ARRIVE" | "CHECK_IN" | "START_SERVICE" | "COMPLETE_SERVICE" | "DEPART", reason?: string) => {
    if (!["driver", "fleet", "operations"].includes(role)) { setNotice("Permission required: appointment.progress"); return; }
    const appointment = appointments.find((item) => item.id === appointmentId); if (!appointment) return; const now = scenarioTime;
    try {
      const type = appointment.appointmentType; const map = { ARRIVE: ["ARRIVED", { actualArrival: now }] as const, CHECK_IN: ["WAITING", { checkInAt: now }] as const, START_SERVICE: [appointment.status === "WAITING" ? "AT_DOCK" : type === "PICKUP" ? "LOADING" : "UNLOADING", appointment.status === "WAITING" ? { dockAssignedAt: now } : { dockAssignedAt: appointment.dockAssignedAt ?? now, serviceStartedAt: now }] as const, COMPLETE_SERVICE: ["COMPLETED", { serviceCompletedAt: now }] as const, DEPART: ["COMPLETED", { departedAt: now }] as const };
      const [status, patch] = map[action]; const next = action === "DEPART" ? { ...appointment, ...patch, notes: reason ?? appointment.notes, updatedAt: now } : transitionAppointment(appointment, status, now, { ...patch, notes: reason ?? appointment.notes });
      setAppointments((items) => items.map((item) => item.id === appointmentId ? next : item));
      syncLiveAppointment(next);
      const metrics = dwell(next, detentionPolicy, now);
      if (metrics.chargeableMinutes > 0) {
        setInvoices((items) => items.map((invoice) => appointment.shipmentIds.includes(invoice.shipmentId) ? updateInvoiceAdjustment(invoice, { id: `detention-${appointmentId}`, type: "DETENTION", amount: metrics.modeledDetention, reason: `Modeled detention: ${metrics.chargeableMinutes} chargeable minutes; appointment ${appointmentId}`, proposedBy: "carrier", status: "PROPOSED" }) : invoice));
        const shipment = loads.find((item) => appointment.shipmentIds.includes(item.id));
        if (shipment) setExceptions((items) => upsertException(items, exceptionFor("EXCESS_DWELL", now, selectedVehicle, shipment, `Facility dwell exceeded ${detentionPolicy.freeMinutes} free minutes; ₹${metrics.modeledDetention} is a proposed modeled adjustment.`)));
        record("Excess dwell detected", `${appointmentId} · ₹${metrics.modeledDetention} modeled detention`);
      }
      record(action === "START_SERVICE" ? "Dock service started" : `Appointment ${action.toLowerCase()}`, appointmentId); setNotice(`Appointment ${action.toLowerCase()} recorded.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Appointment action is not valid."); }
  };
  const markCargoNotReady = (appointmentId: string) => {
    if (!["shipper", "operations"].includes(role)) { setNotice("Permission required: appointment.cargo-readiness"); return; }
    const current = appointments.find((item) => item.id === appointmentId);
    const next = current ? { ...current, status: "WAITING" as const, delayReason: "CARGO_NOT_READY" as const, updatedAt: scenarioTime } : undefined;
    setAppointments((items) => items.map((item) => item.id === appointmentId && next ? next : item));
    if (next) syncLiveAppointment(next);
    const appointment = appointments.find((item) => item.id === appointmentId); const shipment = loads.find((item) => item.id === appointment?.shipmentIds[0]);
    if (shipment) setExceptions((items) => upsertException(items, exceptionFor("CARGO_NOT_READY", scenarioTime, selectedVehicle, shipment, "Facility reported cargo is not ready; waiting time and downstream SLA are being monitored.")));
    setNotice("Cargo-not-ready delay recorded; truck is waiting."); record("Cargo not ready", appointmentId);
  };
  const runEwayPreflight = (draftId: string) => {
    if (!['shipper', 'fleet', 'operations'].includes(role)) { setNotice('Driver access is read-only for movement documentation.'); return; }
    const draft = ewayDrafts.find((item) => item.id === draftId); if (!draft) return;
    const load = loads.find((item) => item.id === draft.shipmentId);
    const validation = validateEwayDraft(draft, { load, vehicle: selectedVehicle, now: scenarioTime });
    setEwayDrafts((items) => items.map((item) => item.id === draftId ? { ...item, lifecycle: validation.status === 'INVALID' ? 'PREFLIGHT_FAILED' : validation.status === 'VALID' ? 'READY_FOR_SUBMISSION' : item.lifecycle, updatedAt: scenarioTime } : item));
    const historyRecord: EwayLifecycleRecord = { id: `eway-history-${draftId}-${scenarioTime}-PREFLIGHT`, draftId, operation: 'PREFLIGHT', requestSnapshot: {}, validation, actor: demoRoles[role].principalId, timestamp: scenarioTime, result: validation.status === 'INVALID' ? 'LOCAL_REJECTED' : 'LOCAL_PREPARED', note: 'Preflight dry run only — not sent to GST E-Way Bill system.' };
    setEwayHistory((items) => [...items, historyRecord].slice(-80));
    setNotice(validation.status === 'INVALID' ? `Preflight found ${validation.issues.length} blocking issue(s).` : 'Compliance preflight completed locally.'); record('EWB preflight', `${draftId} · ${validation.status}`);
  };
  const runEwayOperation = (draftId: string, operation: EwayOperation) => {
    const draft = ewayDrafts.find((item) => item.id === draftId); if (!draft) return;
    if (!authorizeComplianceMutation(role, demoRoles[role].principalId, operation, draft, goodsDocuments).allowed) { setNotice('Permission required: compliance.dry-run'); return; }
    const load = loads.find((item) => item.id === draft.shipmentId); const prepared = prepareDryRun(draft, operation, demoRoles[role].principalId, scenarioTime, load, selectedVehicle);
    if (prepared.status === "FAILED_VALIDATION") { setNotice(`${operation.replaceAll('_', ' ')} is blocked by local preflight.`); return; }
    setDryRunOperations((items) => items.some((item) => item.id === prepared.id) ? items : [...items.filter((item) => !(item.draftId === draftId && item.operation === operation && item.status === "PREPARED")), prepared].slice(-80));
    setNotice(`${operation.replaceAll('_', ' ')} payload prepared locally. Not sent to government; apply demo update to advance lifecycle.`); record(`EWB ${operation.toLowerCase()} prepared`, draftId);
  };
  const applyDryRunOperation = (operationId: string) => {
    const prepared = dryRunOperations.find((item) => item.id === operationId); const draft = prepared && ewayDrafts.find((item) => item.id === prepared.draftId); if (!prepared || !draft) return;
    if (!authorizeComplianceMutation(role, demoRoles[role].principalId, prepared.operation, draft, goodsDocuments).allowed) { setNotice('Permission required: compliance.dry-run'); return; }
    const load = loads.find((item) => item.id === draft.shipmentId); const outcome = applyPreparedDryRun(draft, prepared, demoRoles[role].principalId, scenarioTime, load, selectedVehicle);
    setDryRunOperations((items) => items.map((item) => item.id === operationId ? outcome.operation : item));
    if (outcome.history) { setEwayDrafts((items) => items.map((item) => item.id === draft.id ? outcome.draft : item)); setEwayHistory((items) => items.some((item) => item.id === outcome.history!.id) ? items : [...items, outcome.history!].slice(-80)); setNotice(`${prepared.operation.replaceAll('_', ' ')} applied in local demo only.`); record(`EWB ${prepared.operation.toLowerCase()} applied`, draft.id); }
    else setNotice(outcome.operation.status === "SUPERSEDED" ? "Prepared payload was superseded by current operational state." : "Dry-run operation was already applied.");
  };
  const prepareConsolidatedEway = () => {
    if (!['fleet', 'operations'].includes(role)) { setNotice('Only the transporter-side fleet role or operations can prepare a consolidated trip sheet.'); return; }
    const now = scenarioTime; const base = { id: `cewb-${selectedVehicle.id}`, tripId: `RT-${selectedVehicle.id.replace('truck-', '20')}`, vehicleId: selectedVehicle.id, vehicleNumber: selectedVehicle.registration, transporterId: carrierTransporterId(selectedVehicle.carrier), constituentDraftIds: ewayDrafts.map((item) => item.id), lifecycle: 'DRAFT' as const, validation: { status: 'NOT_EVALUATED' as const, profileId: ewayComplianceProfile.id, issues: [] }, createdAt: now, updatedAt: now };
    const validation = validateConsolidated(base, ewayDrafts, selectedVehicle, now); const next: ConsolidatedEwayDraft = { ...base, validation, lifecycle: validation.status === 'VALID' ? 'DEMO_GENERATED' : 'BLOCKED' };
    setConsolidatedEway(next); setNotice(validation.status === 'VALID' ? 'Consolidated EWB dry-run trip sheet prepared. Not submitted.' : `Consolidated EWB blocked by ${validation.issues.length} constituent issue(s).`); record('Consolidated EWB dry run', next.lifecycle);
  };
  const syncOffline = () => {
    const synced = offlineQueue.syncPending();
    setOfflineQueueEntries(offlineQueue.snapshot());
    setPodRecords((items) =>
      items.map((item) =>
        synced.some((mutation) => mutation.kind === "pod") && item.syncStatus === "QUEUED" ? { ...item, syncStatus: "SYNCED" } : item,
      ),
    );
    setExceptions((items) =>
      items.map((item) =>
        item.type === "OFFLINE_SYNC_PENDING" && item.status !== "RESOLVED"
          ? {
              ...item,
              status: "RESOLVED",
              resolvedBy: demoRoles[role].principalId,
              resolvedAt: Date.now(),
              resolutionNote: "Offline evidence synchronized.",
            }
          : item,
      ),
    );
    setNotice(`${synced.length} queued local updates processed.`);
    record("Local updates processed", `${synced.length} updates`);
  };
  const capturePod = async (input: {
    readonly recipientName: string;
    readonly deliveryNote: string;
    readonly photo?: File;
    readonly acknowledgement?: string;
  }) => {
    if (!(await authorize("trip.operate", "trip")))
      return ["Switch to the Driver role to capture proof of delivery"];
    if (!input.recipientName.trim()) return ["Recipient name is required"];
    const shipment = loads.find(
      (item) =>
        selected?.loadIds.includes(item.id) &&
        item.status === "delivered",
    );
    if (!shipment) return ["Confirm delivery before capturing proof of delivery"];
    const save = (photoDataUrl?: string) => {
      const pod: PodEvidence = {
        id: `pod-${shipment.id}`,
        shipmentId: shipment.id,
        tripId: `RT-${selectedVehicle.id.replace("truck-", "20")}`,
        recipientName: input.recipientName.trim(),
        deliveredAt: scenarioTime,
        locationName: shipment.delivery.name,
        deliveryNote: input.deliveryNote.trim(),
        photoName: input.photo?.name,
        photoDataUrl,
        acknowledgement: input.acknowledgement?.trim(),
        syncStatus: "LOCAL",
        capturedBy: options.firebaseUid ?? demoRoles[role].principalId,
      };
      setPodRecords((items) => [
        ...items.filter((item) => item.shipmentId !== shipment.id),
        pod,
      ]);
      if (shipment.backendId && firebaseInitialization().kind === "ready" && options.firebaseUid) {
        void localApi(`/shipments/${shipment.backendId}/pod`, { method: "POST", body: JSON.stringify(pod) }).then(() => {
          setPodRecords((items) => items.map((item) => item.id === pod.id ? { ...item, syncStatus: "SYNCED" } : item));
          setNotice("Proof of delivery saved to the local PostgreSQL backend.");
        }).catch(() => setNotice("Proof of delivery is saved on this device and will retry when the local backend is available."));
      }
      setExceptions((items) =>
        items.map((item) =>
          item.type === "POD_MISSING" &&
          item.shipmentId === shipment.id &&
          item.status !== "RESOLVED"
            ? {
                ...item,
        status: "RESOLVED",
                resolvedBy: demoRoles[role].principalId,
                resolvedAt: Date.now(),
                resolutionNote: "Proof metadata captured locally. Attach durable storage before using it as a production record.",
              }
            : item,
        ),
      );
      setNotice(photoDataUrl ? "Proof of delivery saved on this device. It is not uploaded or shared." : "Proof of delivery details saved locally.");
      record("POD captured", shipment.id);
    };
    if (input.photo) {
      // Keeping an image in the persisted scenario can exceed browser storage
      // limits. A small preview is retained only for the current device/session.
      if (input.photo.size > 750_000) return ["Choose an image smaller than 750 KB for the local-only proof preview."];
      const reader = new FileReader();
      reader.onload = () => save(typeof reader.result === "string" ? reader.result : undefined);
      reader.readAsDataURL(input.photo);
    } else save();
    return [];
  };
  const updateLiveShipmentStatus = async (
    shipmentId: string,
    status: ShipmentLifecycle,
    description: string,
    location?: TrackingEvent["location"],
  ) => {
    const trackingRole = role === "driver" || role === "fleet" || role === "operations" ? role : undefined;
    if (!trackingRole) {
      setNotice("Only an assigned driver, fleet operator, or operations user can update live tracking.");
      return false;
    }
    const shipment = loads.find((item) => item.id === shipmentId);
    if (!shipment?.backendId) {
      setNotice("This shipment is not in the operations database yet, so its tracking cannot be shared live.");
      return false;
    }
    const initialization = firebaseInitialization();
    if (initialization.kind !== "ready" || !options.firebaseUid) {
      setNotice("Live tracking is unavailable until Firebase authentication is ready.");
      return false;
    }
    const fallbackLocation = status === "delivered" || status === "out_for_delivery"
      ? { lat: shipment.delivery.lat, lng: shipment.delivery.lng, formattedAddress: shipment.delivery.name }
      : { lat: shipment.pickup.lat, lng: shipment.pickup.lng, formattedAddress: shipment.pickup.name };
    try {
      await appendTrackingEvent(initialization.services.db, shipment.backendId, {
        status,
        description,
        location: location ?? fallbackLocation,
        updatedBy: options.firebaseUid,
        role: trackingRole,
      });
      setLoads((items) => items.map((item) => item.id === shipmentId ? {
        ...item,
        lifecycleStatus: status,
        status: lifecycleToLegacyLoadStatus(status),
      } : item));
      if (shipment.shipperId) {
        void createNotification(initialization.services.db, {
          recipientId: shipment.shipperId,
          type: "shipment_update",
          shipmentId: shipment.backendId,
          title: `Shipment ${shipment.awbNumber ?? shipment.backendId} updated`,
          body: description,
        }).catch(() => undefined);
      }
      setNotice(`Live tracking updated: ${description}`);
      record("Live tracking update", `${shipment.backendId} · ${status}`);
      return true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "permission or network error";
      setNotice(`Live tracking could not be updated: ${detail}`);
      return false;
    }
  };
  const disrupt = async (kind: DisruptionKind) => {
    if (!(await authorize("ops.manage", "trip"))) return;
    const target = selected?.loadIds[1] ?? loads[0]?.id;
    if (!target) return;
    setOptimizing(true);
    try {
      const replacement = kind === "vehicle_unavailable"
        ? fleet.find((vehicle) => vehicle.id !== selectedVehicle.id && vehicle.available)
        : undefined;
      const disruption =
        kind === "cancellation"
          ? ({ kind, loadId: target } as const)
          : kind === "pickup_delay"
            ? ({ kind, loadId: target, delayMinutes: 90 } as const)
            : ({ kind } as const);
      if (replacement) {
        setFleet((items) => items.map((vehicle) => vehicle.id === selectedVehicle.id ? { ...vehicle, available: false } : vehicle));
        setSelectedVehicleId(replacement.id);
        record("Vehicle reassigned", `${selectedVehicle.registration} → ${replacement.registration}`);
      }
      const { result: next, change } = await reoptimizeWithGateway(
        loads.filter((load) => load.status !== "cancelled"),
        replacement ?? selectedVehicle,
        replacement ? { kind: "pickup_delay", loadId: target, delayMinutes: 0 } : disruption,
        optimizerGateway,
        acceptedLoadIds,
      );
      if (kind === "cancellation")
        setLoads((items) =>
          items.map((item) =>
            item.id === target ? { ...item, status: "cancelled" } : item,
          ),
        );
      if (kind === "pickup_delay")
        setLoads((items) =>
          items.map((item) =>
            item.id === target
              ? {
                  ...item,
                  pickupWindow: {
                    start: item.pickupWindow.start + 90 * 60000,
                    end: item.pickupWindow.end + 90 * 60000,
                  },
                }
              : item,
          ),
        );
      const survivingLocks = acceptedLoadIds.filter(
        (id) => id !== target && Boolean(next.selected?.loadIds.includes(id)),
      );
      const replacementCommitment = kind === "vehicle_unavailable" && next.selected;
      setAccepted(Boolean(replacementCommitment || (next.selected && survivingLocks.length === acceptedLoadIds.length)));
      setAcceptedLoadIds(replacementCommitment ? next.selected!.loadIds : survivingLocks);
      setResult(next);
      if (next.selected) {
        const nextVehicle = replacement ?? selectedVehicle;
        const replacementTrip = operationalTripForBundle(next.selected, nextVehicle, `replan-${next.runId}`, "REPLANNED");
        setOperationalTrips((items) => [...items.filter((trip) => !trip.loadIds.some((loadId) => replacementTrip.loadIds.includes(loadId)) && trip.vehicleId !== selectedVehicle.id), replacementTrip]);
        if (replacement) {
          setCommittedPlacements([]);
          setLoadPlanVersions((items) => items.filter((item) => item.vehicleId !== selectedVehicle.id));
        }
      }
      const affected = loads.find((item) => item.id === target);
      setExceptions((items) =>
        upsertException(
          items,
          exceptionFor(
            kind === "pickup_delay"
              ? "PICKUP_DELAY"
              : kind === "vehicle_unavailable"
                ? "VEHICLE_UNAVAILABLE"
                : "LOAD_CANCELLED",
            Date.now(),
            replacement ?? selectedVehicle,
            affected,
            change,
          ),
        ),
      );
      setHistory((items) => [
        ...items,
        historyEntry(
          next,
          kind === "pickup_delay" ? "Pickup delay" : kind,
          Date.now(),
        ),
      ]);
      setNotice(replacement ? `${change} Replacement vehicle ${replacement.registration} assigned; EWB Part-B requires review.` : change);
      record("Optimization rerun", kind);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Optimizer unavailable",
      );
    } finally {
      setOptimizing(false);
    }
  };
  const reset = () => {
    localStorage.removeItem(storageKey);
    if (liveMode) {
      setLoads([]); setFleet([]); setSelectedVehicleId(""); setRouteIntents([]); setHistory([]); setActivity([]); setExceptions([]); setPodRecords([]); setGoodsDocuments([]); setDocumentReadiness([]); setEwayDrafts([]); setEwayHistory([]); setDryRunOperations([]); setConsolidatedEway(undefined); setFlexOffers([]); setFlexAnalysis(undefined); setFleetPlans([]); setProposedFleetPlan(undefined); setOperationalTrips([]); setAppointments([]); setCommittedPlacements([]); setLoadPlanVersions([]); setNotice("Local cached view cleared. Live PostgreSQL subscriptions will repopulate it.");
      return;
    }
    setLoads(demoLoads);
    setResult(undefined);
    setAccepted(false);
    setAcceptedLoadIds([]);
    setTelemetryProgress(0);
    setTelemetryCount(0);
    offlineQueue.clear();
    setOfflineQueueEntries([]);
    setFleet(fleetSeed);
    setSelectedVehicleId(plannedReturnTruck.id);
    setRouteIntents([
      {
        id: "route-flagship",
        vehicleId: plannedReturnTruck.id,
        originId: plannedReturnTruck.start.id,
        destinationId: plannedReturnTruck.end.id,
        departAt: plannedReturnTruck.departAt,
        finishBy: plannedReturnTruck.finishBy,
        maxDetourKm: plannedReturnTruck.maxDetourKm,
        status: "selected",
      },
    ]);
    setHistory([]);
    setActivity([]);
    setExceptions([]);
    setPodRecords([]);
    setGoodsDocuments(makeGoodsDocuments(demoLoads));
    setDocumentReadiness([]);
    setEwayDrafts(makeGoodsDocuments(demoLoads).slice(0, 3).map((goods) => draftFromGoods(goods, demoLoads.find((load) => load.id === goods.shipmentId)!, plannedReturnTruck, scenarioStart)));
    setEwayHistory([]);
    setDryRunOperations([]);
    setConsolidatedEway(undefined);
    setFlexOffers([]);
    setFlexAnalysis(undefined);
    setFleetPlans([]);
    setProposedFleetPlan(undefined);
    setOperationalTrips([]);
    setBenchmark(undefined);
    setPhysicalBenchmark(undefined);
    setAppointmentComparison(undefined);
    setAppointmentBatch(undefined);
    setOpportunityComparison(undefined);
    setOpportunityBatch(undefined);
    setPreparedOpportunities([]);
    setOpportunityOutcomes([]);
    setTenders([]);
    setOffers([]);
    setFleetQuotes([]);
    setRateConfirmations([]);
    setInvoices([]);
    setAppointments([]);
    setCommittedPlacements([]);
    setLoadPlanVersions([]);
    setScenarioTime(scenarioStart);
    setProcessedEventIds([]);
    setNotice("Flagship scenario reset.");
  };
  const saveRouteIntent = (
    intent: Omit<RouteIntent, "id"> & {
      readonly id?: string;
      readonly origin?: Location;
      readonly destination?: Location;
    },
  ) => {
    if (role !== "fleet")
      return "Switch to the Fleet operator role to save a route intent";
    if (
      intent.departAt >= intent.finishBy ||
      intent.maxDetourKm < 0 ||
      intent.originId === intent.destinationId
    )
      return "Check the route departure, horizon, origin, destination, and detour";
    const { origin, destination, ...routeIntent } = intent;
    const next = { ...routeIntent, id: intent.id ?? `route-${Date.now()}` };
    setRouteIntents((items) =>
      intent.id
        ? items.map((item) => (item.id === intent.id ? next : item))
        : [...items, next],
    );
    if (origin && destination) {
      const vehicle = fleet.find((item) => item.id === intent.vehicleId);
      if (vehicle) {
        const radians = (value: number) => value * Math.PI / 180;
        const deltaLat = radians(destination.lat - origin.lat);
        const deltaLng = radians(destination.lng - origin.lng);
        const startLat = radians(origin.lat);
        const endLat = radians(destination.lat);
        const haversine = Math.sin(deltaLat / 2) ** 2 + Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2;
        const baseRouteKm = Math.max(1, Math.round(6_371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))));
        const updatedVehicle = { ...vehicle, start: origin, end: destination, baseRouteKm };
        setFleet((items) => items.map((item) => item.id === vehicle.id ? updatedVehicle : item));
        if (remoteVehicleIds.current.has(vehicle.id)) {
          const initialization = firebaseInitialization();
          if (initialization.kind === "ready") {
            void updateApiVehicle(initialization.services.db, vehicle.id, {
              route: vehicleToRecordInput(updatedVehicle, options.firebaseUid ?? "").route,
            }).catch(() => setNotice("The selected truck route could not be saved to the operations database."));
          }
        }
      }
    }
    setSelectedVehicleId(intent.vehicleId);
    record("Route intent saved", next.id);
    return undefined;
  };
  const importScenario = (raw: string) => {
    const parsed = parseScenarioImport(raw);
    if (!parsed.candidate) {
      const error = formatImportError(parsed.errors[0]);
      setNotice(error);
      return error;
    }
    try {
      // Commit only the fully validated candidate. No React state is mutated
      // before this write succeeds, so a failed import preserves this session.
      localStorage.setItem(storageKey, serializeScenario(parsed.candidate));
      window.location.reload();
      return undefined;
    } catch {
      const error = "IMPORT_STORAGE_FAILED: session — The validated import could not be saved; current session was preserved.";
      setNotice(error);
      return error;
    }
  };
  const exportScenario = () => {
    const raw = localStorage.getItem(storageKey) ?? "{}";
    const href = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = "last-mile-saathi-scenario.json";
    link.click();
    URL.revokeObjectURL(href);
  };
  const switchRole = (nextRole: DemoRole) => {
    setRole(nextRole);
    setSurface(
      nextRole === "shipper"
        ? "marketplace"
        : nextRole === "fleet"
          ? "fleet"
          : nextRole === "driver"
            ? "driver"
            : "dispatch",
    );
    setNotice(`Demo role switched to ${demoRoles[nextRole].label}.`);
  };
  const openMarketplaceShipment = (id: string) => {
    setMarketplaceFocusLoadId(id);
    setSurface("shipment-details");
  };
  const clearMarketplaceFocus = () => setMarketplaceFocusLoadId(undefined);
  const setAvailability = (id: string, available: boolean) => {
    if (role !== "fleet") {
      setNotice("Permission required: fleet.manage");
      return;
    }
    setFleet((items) =>
      items.map((item) => (item.id === id ? { ...item, available } : item)),
    );
    if (remoteVehicleIds.current.has(id)) {
      const initialization = firebaseInitialization();
      if (initialization.kind === "ready") {
        void updateApiVehicle(initialization.services.db, id, { status: available ? "available" : "inactive" })
          .catch(() => setNotice("Vehicle availability could not be saved to the operations database."));
      }
    }
    setFlexOffers((items) => items.map((offer) => offer.status === "OPEN" ? { ...offer, status: "STALE" } : offer));
    if (!available) {
      const vehicle = fleet.find((item) => item.id === id) ?? selectedVehicle;
      setExceptions((items) =>
        upsertException(
          items,
          exceptionFor(
            "VEHICLE_UNAVAILABLE",
            Date.now(),
            vehicle,
            undefined,
            "Vehicle was marked unavailable by the fleet operator.",
          ),
        ),
      );
      preparedOpportunities
        .filter((item) => item.vehicleId === id && !item.outcomeId)
        .forEach((item) =>
          persistTerminalOutcome(
            item,
            actualLoadsFor(item, loads),
            "VEHICLE_BECAME_UNAVAILABLE",
            scenarioTime,
          ),
        );
    }
    record(
      "Vehicle availability changed",
      `${id}: ${available ? "available" : "unavailable"}`,
    );
  };
  
  const addVehicle = (vehicle: Vehicle) => {
    if (role !== "fleet") return "Permission required: fleet.manage";
    if (!vehicle.registration.trim() || !vehicle.carrier.trim()) return "Registration number and carrier are required";
    if (![vehicle.weightCapacityT, vehicle.volumeCapacityM3].every((value) => Number.isFinite(value) && value > 0)) return "Vehicle weight and volume capacity must be greater than zero";
    if (!Number.isFinite(vehicle.maxDetourKm) || vehicle.maxDetourKm < 0 || vehicle.departAt >= vehicle.finishBy || vehicle.start.id === vehicle.end.id) return "Check the vehicle route and planning horizon";
    if (fleet.some((item) => item.id === vehicle.id || item.registration.trim().toLowerCase() === vehicle.registration.trim().toLowerCase())) return "A vehicle with this registration already exists";
    setFleet((items) => [...items, vehicle]);
    const initialization = firebaseInitialization();
    const firebaseUid = options.firebaseUid;
    if (initialization.kind === "ready" && firebaseUid) {
      void createApiVehicle(initialization.services.db, vehicleToRecordInput(vehicle, firebaseUid)).then((id) => {
        remoteVehicleIds.current = new Set([...remoteVehicleIds.current, id]);
        setFleet((items) => items.map((item) => item.id === vehicle.id ? { ...item, id } : item));
      }).catch(() => setNotice("Vehicle could not be added to the operations database."));
    }
    record("Vehicle added", vehicle.registration);
    return undefined;
  };
  
  const deleteVehicle = (id: string) => {
    if (role !== "fleet") return "Permission required: fleet.manage";
    if (fleet.length <= 1) return "At least one vehicle must remain in the fleet";
    if (routeIntents.some((intent) => intent.vehicleId === id) || operationalTrips.some((trip) => trip.vehicleId === id)) return "This vehicle has an active route or trip and cannot be removed";
    const removed = fleet.find((vehicle) => vehicle.id === id);
    if (!removed) return "This vehicle is no longer available";
    const remaining = fleet.find((vehicle) => vehicle.id !== id);
    setFleet((items) => items.filter(v => v.id !== id));
    if (remoteVehicleIds.current.has(id)) {
      const initialization = firebaseInitialization();
      if (initialization.kind === "ready") {
        void deleteApiVehicle(initialization.services.db, id)
          .catch(() => setNotice("Vehicle could not be removed from the operations database."));
      }
    }
    setRouteIntents((intents) => intents.filter(i => i.vehicleId !== id));
    if (selectedVehicleId === id) {
      if (remaining) {
        setSelectedVehicleId(remaining.id);
      }
    }
    record("Vehicle removed", removed.registration);
    return undefined;
  };

  /**
   * The optimizer may recommend a reference rate, but only the Fleet Operator
   * creates a quote.  Keeping this separate from commercial offers preserves
   * the existing tender workflow and makes manual bidding explicit.
   */
  const submitFleetQuotes = (
    inputs: readonly {
      readonly shipmentId: string;
      readonly vehicleId: string;
      readonly quotedPrice: number;
    }[],
  ): readonly string[] => {
    if (role !== "fleet") return ["Switch to the Fleet operator role to send a quote."];
    if (!inputs.length) return ["Select at least one shipment before sending quotes."];

    const errors: string[] = [];
    const uniqueShipmentIds = new Set<string>();
    inputs.forEach((input) => {
      const load = loads.find((item) => item.id === input.shipmentId);
      const vehicle = fleet.find((item) => item.id === input.vehicleId);
      if (!load) errors.push("A selected shipment is no longer available.");
      else if (!load.backendId) errors.push(`${load.pickup.name} → ${load.delivery.name} is demo-only. Ask the shipper to post a live shipment before sending a shared quote.`);
      else if (!["open", "quoted", "released"].includes(load.status)) errors.push(`${load.id} cannot receive a new quote in its current status.`);
      if (!vehicle || !vehicle.available) errors.push("Select an available truck for every quote.");
      else if (load && (load.weightT > vehicle.weightCapacityT || load.volumeM3 > vehicle.volumeCapacityM3)) errors.push(`${load.id} does not fit in ${vehicle.registration}.`);
      else if (load?.requiresVehicle && load.requiresVehicle !== vehicle?.type) errors.push(`${load.id} requires a ${load.requiresVehicle} vehicle.`);
      if (!Number.isFinite(input.quotedPrice) || input.quotedPrice <= 0) errors.push("Enter a price greater than ₹0 for every selected shipment.");
      if (uniqueShipmentIds.has(input.shipmentId)) errors.push("Each shipment can be quoted only once per submission.");
      uniqueShipmentIds.add(input.shipmentId);
    });
    if (errors.length) return [...new Set(errors)];

    const now = Date.now();
    const operatorId = demoRoles.fleet.principalId;
    setFleetQuotes((items) => {
      const next = [...items];
      inputs.forEach((input) => {
        const existingIndex = next.findIndex(
          (quote) =>
            quote.shipmentId === input.shipmentId &&
            quote.vehicleId === input.vehicleId &&
            quote.fleetOperatorId === operatorId &&
            quote.status === "PENDING",
        );
        const load = loads.find((item) => item.id === input.shipmentId)!;
        const quote: FleetQuote = {
          id: existingIndex >= 0 ? next[existingIndex].id : `fleet-quote-${input.shipmentId}-${input.vehicleId}-${operatorId}`,
          shipmentId: input.shipmentId,
          vehicleId: input.vehicleId,
          fleetOperatorId: operatorId,
          quotedPrice: Math.round(input.quotedPrice),
          suggestedPrice: load.referenceDedicatedPrice,
          status: "PENDING",
          createdAt: existingIndex >= 0 ? next[existingIndex].createdAt : now,
          updatedAt: now,
        };
        if (existingIndex >= 0) next[existingIndex] = quote;
        else next.push(quote);
      });
      return next;
    });
    setLoads((items) =>
      items.map((load) =>
        uniqueShipmentIds.has(load.id) && (load.status === "open" || load.status === "released")
          ? { ...load, status: transitionLoad(load.status, "quoted") }
          : load,
      ),
    );
    setNotice(`${inputs.length} quote${inputs.length === 1 ? "" : "s"} sent to the shipper for review.`);
    record("Fleet quote sent", inputs.map((input) => input.shipmentId).join(", "));
    const initialization = firebaseInitialization();
    const firebaseUid = options.firebaseUid;
    if (initialization.kind === "ready" && firebaseUid) {
      inputs.forEach((input) => {
        const load = loads.find((item) => item.id === input.shipmentId);
        if (!load?.backendId) return;
        void createNegotiation(initialization.services.db, load.backendId, {
          type: "price",
          initiatedBy: firebaseUid,
          initiatedByRole: "fleet",
          proposedValue: Math.round(input.quotedPrice),
          currentValue: load.referenceDedicatedPrice,
          status: "pending",
          vehicleId: input.vehicleId,
          message: `Price offer for ${fleet.find((vehicle) => vehicle.id === input.vehicleId)?.registration ?? "the selected vehicle"}.`,
        }).then((negotiationId) => {
          setFleetQuotes((items) => items.map((quote) =>
            quote.shipmentId === input.shipmentId && quote.vehicleId === input.vehicleId && quote.fleetOperatorId === operatorId && quote.status === "PENDING"
              ? { ...quote, backendNegotiationId: negotiationId }
              : quote,
          ));
          if (load.shipperId) {
            return createNotification(initialization.services.db, {
              recipientId: load.shipperId,
              type: "quote_received",
              shipmentId: load.backendId,
              title: "New fleet price received",
              body: `₹${Math.round(input.quotedPrice).toLocaleString("en-IN")} offered for ${load.pickup.name} → ${load.delivery.name}.`,
            });
          }
          return undefined;
        }).catch(() => setNotice("The quote could not be saved to the operations database."));
      });
    }
    return [];
  };
  const submitFleetQuote = (input: {
    readonly shipmentId: string;
    readonly vehicleId: string;
    readonly quotedPrice: number;
  }) => submitFleetQuotes([input]);
  const withdrawFleetQuote = (quoteId: string): readonly string[] => {
    if (role !== "fleet") return ["Only the Fleet operator can withdraw this quote."];
    const quote = fleetQuotes.find((item) => item.id === quoteId);
    if (!quote || quote.status !== "PENDING") return ["This quote is no longer awaiting a response."];
    const hasAnotherPendingQuote = fleetQuotes.some(
      (item) => item.id !== quoteId && item.shipmentId === quote.shipmentId && item.status === "PENDING",
    );
    setFleetQuotes((items) => items.filter((item) => item.id !== quoteId));
    if (!hasAnotherPendingQuote) {
      setLoads((items) =>
        items.map((item) =>
          item.id === quote.shipmentId && item.status === "quoted"
            ? { ...item, status: transitionLoad(item.status, "released") }
            : item,
        ),
      );
    }
    setNotice("Quote withdrawn. The shipment is available for a new quote.");
    record("Fleet quote withdrawn", quote.shipmentId);
    return [];
  };
  const respondToFleetQuote = (
    quoteId: string,
    decision: "accepted" | "rejected",
  ): readonly string[] => {
    if (role !== "shipper") return ["Only the Shipper can accept or reject a fleet quote."];
    const quote = fleetQuotes.find((item) => item.id === quoteId);
    if (!quote || quote.status !== "PENDING") return ["This quote is no longer awaiting a response."];
    const load = loads.find((item) => item.id === quote.shipmentId);
    // A freshly loaded marketplace shipment is `open`; quote state is held in
    // the negotiation record until the shipper makes a decision. Treat that as
    // the same workflow point as the older in-memory `quoted` state.
    if (!load || !["open", "quoted"].includes(load.status)) return ["This shipment is not awaiting a fleet quote."];
    const hasAnotherPendingQuote = fleetQuotes.some(
      (item) => item.id !== quoteId && item.shipmentId === quote.shipmentId && item.status === "PENDING",
    );
    const now = Date.now();
    setFleetQuotes((items) =>
      items.map((item) => {
        if (item.id === quoteId) return { ...item, status: decision === "accepted" ? "ACCEPTED" : "REJECTED", updatedAt: now };
        if (decision === "accepted" && item.shipmentId === quote.shipmentId && item.status === "PENDING") return { ...item, status: "REJECTED", updatedAt: now };
        return item;
      }),
    );
    setLoads((items) =>
      items.map((item) =>
        item.id === quote.shipmentId
          ? {
              ...item,
              status:
                decision === "accepted"
                  ? transitionLoad(item.status === "open" ? "quoted" : item.status, "accepted")
                  : hasAnotherPendingQuote
                    ? item.status
                    : transitionLoad(item.status === "open" ? "quoted" : item.status, "released"),
            }
          : item,
      ),
    );
    setNotice(decision === "accepted" ? "Fleet quote accepted. The shipment can now be planned." : "Fleet quote rejected. The shipment is open for new quotes.");
    record(`Fleet quote ${decision}`, quote.shipmentId);
    const initialization = firebaseInitialization();
    if (initialization.kind === "ready" && quote.backendNegotiationId && load.backendId) {
      void respondToNegotiation(initialization.services.db, load.backendId, quote.backendNegotiationId, {
        status: decision,
        message: decision === "accepted" ? "Shipper accepted this fleet price." : "Shipper rejected this fleet price.",
      }).then(async () => {
        if (decision === "accepted") await setApiShipmentStatus(initialization.services.db, load.backendId!, "pickup_scheduled");
      }).catch(() => setNotice("Your quote decision could not be saved to the operations database."));
    }
    return [];
  };
  const planAcceptedFleetQuotes = async (vehicleId: string, shipmentIds: readonly string[], driverId?: string): Promise<readonly string[]> => {
    if (role !== "fleet") return ["Switch to the Fleet operator role to plan accepted shipments."];
    if (!shipmentIds.length) return ["Select at least one accepted shipment to plan."];
    const vehicle = fleet.find((item) => item.id === vehicleId);
    if (!vehicle?.available) return ["Select an available truck before planning shipments."];
    const errors = shipmentIds.flatMap((shipmentId) => {
      const load = loads.find((item) => item.id === shipmentId);
      const acceptedQuote = fleetQuotes.find((quote) => quote.shipmentId === shipmentId && quote.vehicleId === vehicleId && quote.status === "ACCEPTED");
      if (!load || load.status !== "accepted" || !acceptedQuote) return [`${shipmentId} is not an accepted quote for this truck.`];
      return [];
    });
    if (errors.length) return errors;
    const selectedLoads = loads.filter((load) => shipmentIds.includes(load.id));
    if (selectedLoads.reduce((sum, load) => sum + load.weightT, 0) > vehicle.weightCapacityT || selectedLoads.reduce((sum, load) => sum + load.volumeM3, 0) > vehicle.volumeCapacityM3) return ["These accepted shipments exceed this truck’s capacity."];
    const initialization = firebaseInitialization();
    const firebaseUid = options.firebaseUid;
    const backendShipmentIds = selectedLoads.map((load) => load.backendId).filter((id): id is string => Boolean(id));
    if (initialization.kind !== "ready" || !firebaseUid || backendShipmentIds.length !== selectedLoads.length) return ["Every selected shipment must be saved to the operations database before it can be added to a truck run."];
    try {
      // Older sessions used readable IDs such as `truck-05`. Materialize those
      // trucks in the durable fleet before creating a run so the assignment can
      // never become an orphan when the backend refreshes the inventory.
      const durableVehicleId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(vehicleId)
        ? vehicleId
        : await createApiVehicle(initialization.services.db, vehicleToRecordInput(vehicle, firebaseUid));
      const run = await localApi<{ readonly id: string; readonly vehicleId: string }>("/runs", { method: "POST", body: JSON.stringify({ vehicleId: durableVehicleId, shipmentIds: backendShipmentIds, ...(driverId?.trim() ? { driverId: driverId.trim() } : {}) }) });
      await localApi(`/runs/${run.id}/plan`, { method: "POST" });
      const selectedIds = new Set(shipmentIds);
      setLoads((items) => items.map((load) => selectedIds.has(load.id) ? { ...load, status: transitionLoad(load.status, "planned"), lifecycleStatus: "pickup_confirmed", fleetOperatorId: firebaseUid, vehicleId: run.vehicleId, runId: run.id } : load));
      setFleet((items) => items.map((item) => item.id === vehicleId ? { ...item, id: run.vehicleId, available: false } : item));
      if (run.vehicleId !== vehicleId) {
        setSelectedVehicleId(run.vehicleId);
        setFleetQuotes((items) => items.map((quote) => quote.vehicleId === vehicleId && selectedIds.has(quote.shipmentId) ? { ...quote, vehicleId: run.vehicleId } : quote));
      }
      setNotice(`${shipmentIds.length} accepted shipment${shipmentIds.length === 1 ? " is" : "s are"} planned together for ${vehicle.registration}, with a route and physical loading plan.`);
      record("Truck trip and load plan created", `${run.id} · ${shipmentIds.join(", ")}`);
      return [];
    } catch (error) { return [error instanceof Error ? error.message : "Unable to create the truck run."]; }
  };
  const completeTruckRun = async (runId: string): Promise<string | undefined> => {
    try {
      const result = await localApi<{ readonly vehicleId: string }>(`/runs/${runId}/complete`, { method: "POST" });
      setFleet((items) => items.map((item) => item.id === result.vehicleId ? { ...item, available: true } : item));
      setNotice("All shipments are delivered. The truck is available for its next run.");
      record("Truck run completed", runId);
      return undefined;
    } catch (error) { return error instanceof Error ? error.message : "Unable to complete the truck run."; }
  };
  const completeLegacyTruckRun = async (vehicleId: string, shipmentIds: readonly string[]): Promise<string | undefined> => {
    try {
      const result = await localApi<{ readonly vehicleId: string }>("/runs/legacy-complete", { method: "POST", body: JSON.stringify({ vehicleId, shipmentIds }) });
      setFleet((items) => items.map((item) => item.id === result.vehicleId ? { ...item, available: true } : item));
      setNotice("All shipments are delivered. The truck is available for its next run.");
      record("Legacy truck assignment completed", `${vehicleId} · ${shipmentIds.join(", ")}`);
      return undefined;
    } catch (error) { return error instanceof Error ? error.message : "Unable to release the completed truck."; }
  };

  const acknowledgeException = (id: string) => {
    if (role !== "operations" && role !== "fleet") {
      setNotice("Permission required: exception.acknowledge");
      return;
    }
    setExceptions((items) =>
      items.map((item) =>
        item.id === id && item.status === "OPEN"
          ? {
              ...item,
              status: "ACKNOWLEDGED",
              acknowledgedBy: demoRoles[role].principalId,
              acknowledgedAt: Date.now(),
            }
          : item,
      ),
    );
    record("Exception acknowledged", id);
  };
  const resolveException = (
    id: string,
    note = "Resolved by operations review.",
  ) => {
    if (role !== "operations" && role !== "fleet") {
      setNotice("Permission required: exception.resolve");
      return;
    }
    setExceptions((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              status: "RESOLVED",
              resolvedBy: demoRoles[role].principalId,
              resolvedAt: Date.now(),
              resolutionNote: note,
            }
          : item,
      ),
    );
    record("Exception resolved", id);
  };
  const actOnException = async (id: string) => {
    if (role !== "operations" && role !== "fleet") { setNotice("Permission required: exception.act"); return; }
    const exception = exceptions.find((item) => item.id === id);
    if (!exception) return;
    if (exception.recommendedAction === "REOPTIMIZE") {
      if (role !== "operations") { setNotice("Operations must re-run optimization for this exception."); return; }
      if (await run(`Exception re-plan: ${exception.type}`))
        resolveException(id, "Re-planning completed.");
    } else if (exception.recommendedAction === "SYNC") {
      syncOffline();
      resolveException(id, "Offline evidence synchronized via exception action.");
    } else if (exception.recommendedAction === "CAPTURE_POD") {
      setNotice("A Driver must capture proof of delivery before this exception can be resolved.");
    } else {
      setSurface("fleet");
      acknowledgeException(id);
      setNotice("Navigated to Fleet & routes — review and update the document records.");
    }
  };
  const planningIntents = fleet.map(
    (vehicle) =>
      routeIntents.find((intent) => intent.vehicleId === vehicle.id) ?? {
        id: `fleet-intent-${vehicle.id}`,
        vehicleId: vehicle.id,
        status: "planned" as const,
      },
  );
  const runFleetPlanning = async (trigger = "Manual fleet planning", vehicleOverride?: Vehicle) => {
    if (
      !(await authorize(
        role === "operations" ? "ops.manage" : "fleet.manage",
        "fleet-plan",
      ))
    )
      return undefined;
    setOptimizing(true);
    try {
      // Let React paint the loading state before candidate generation begins.
      // Even bounded planning is synchronous domain work and should never make
      // a click appear ignored while the browser is preparing the result.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const planningFleet = vehicleOverride
        ? fleet.map((vehicle) => vehicle.id === vehicleOverride.id ? vehicleOverride : vehicle)
        : fleet;
      const plan = await fleetPlan(
        loads,
        planningFleet,
        planningIntents,
        fleetOptimizerGateway,
        trigger,
        { appointmentConstraints: appointmentConstraints(appointments, facilities, loads, loadPlanVersions.at(-1)?.result) },
      );
      setProposedFleetPlan(plan);
      setFleetPlans((items) => [...items, plan].slice(-12));
      setNotice(
        `Fleet plan generated: ${plan.metrics.loadsAssigned} shipments assigned across ${plan.vehiclePlans.length} return routes.`,
      );
      record("Fleet plan generated", plan.planId);
      return plan;
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Fleet planner unavailable",
      );
      return undefined;
    } finally {
      setOptimizing(false);
    }
  };
  const applyFleetPlan = () => {
    if (role !== "operations" || !proposedFleetPlan) {
      setNotice("Permission required: fleet-plan.apply");
      return;
    }
    const application = applyFleetPlanRecommendations(loads, proposedFleetPlan);
    setLoads(application.loads);
    setOperationalTrips(application.trips);
    const activeTrip = application.trips.find((trip) => trip.vehicleId === selectedVehicleId) ?? application.trips[0];
    if (!activeTrip) { setNotice("Fleet plan had no mutable shipment assignments to apply."); return; }
    const activeVehicle = fleet.find((vehicle) => vehicle.id === activeTrip.vehicleId) ?? selectedVehicle;
    const activeBundle = bundleForOperationalTrip(activeTrip);
    setSelectedVehicleId(activeTrip.vehicleId);
    setResult({ bundles: [activeBundle], selected: activeBundle, rejected: [], objectivePolicy: proposedFleetPlan.objectivePolicy, runId: `applied-${proposedFleetPlan.planId}` });
    setAccepted(true);
    setAcceptedLoadIds(activeTrip.loadIds);
    setTelemetryProgress(0);
    setCommittedPlacements([]);
    const physical = planLoadability(activeVehicle, application.loads.filter((load) => activeTrip.loadIds.includes(load.id)), { stops: activeTrip.stops, policy: physicalPolicy });
    setLoadPlanVersions((items) => [...items.filter((item) => item.tripId !== activeTrip.id), { id: `load-plan-${activeTrip.id}-${scenarioTime}`, tripId: activeTrip.id, vehicleId: activeTrip.vehicleId, optimizationRunId: `applied-${proposedFleetPlan.planId}`, generatedAt: scenarioTime, reason: "VEHICLE_CHANGED" as const, policy: physicalPolicy, result: physical, fingerprint: physical.fingerprint }].slice(-20));
    setNotice(
      `Fleet plan applied: ${application.trips.length} operational trip${application.trips.length === 1 ? "" : "s"} committed. Driver manifest is ready for ${activeVehicle.registration}.`,
    );
    record("Fleet plan applied", proposedFleetPlan.planId);
  };
  const runBenchmarkLab = async (seed: number, liquidity: Liquidity) => {
    if (!(await authorize("ops.manage", "benchmark"))) return;
    setOptimizing(true);
    try {
      const result = await runFleetBenchmark(
        createBenchmarkScenario(seed, liquidity),
        fleetOptimizerGateway,
      );
      setBenchmark(result);
      setNotice(
        `Benchmark completed for ${liquidity} liquidity, seed ${seed}.`,
      );
      record("Benchmark completed", `${liquidity}:${seed}`);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Benchmark unavailable",
      );
    } finally {
      setOptimizing(false);
    }
  };
  const runPhysicalBenchmarkLab = (seed: number, physicalScenario: PhysicalBenchmarkScenarioType) => {
    if (role !== "operations") { setNotice("Switch to Operations admin to run the physical benchmark."); return; }
    const next = runPhysicalLoadabilityBenchmark(seed, physicalScenario);
    setPhysicalBenchmark(next);
    setNotice(`Physical benchmark completed: ${next.physicallyConfirmedBundles} confirmed / ${next.aggregateFeasibleBundles} aggregate-feasible bundles.`);
    record("Physical benchmark completed", `${physicalScenario}:${seed}`);
  };
  const runAppointmentComparisonLab = (seed: number, congestion: FacilityCongestion) => {
    if (role !== "operations") { setNotice("Switch to Operations admin to run the appointment comparison."); return; }
    const next = runAppointmentComparison(seed, congestion); setAppointmentComparison(next); setNotice(`Appointment comparison completed for ${congestion.replace("_"," ")}.`); record("Appointment benchmark completed", `${congestion}:${seed}`);
  };
  const runAppointmentBatchLab = (seed: number) => {
    if (role !== "operations") { setNotice("Switch to Operations admin to run the appointment batch."); return; }
    const next = runAppointmentBatch(seed); setAppointmentBatch(next); setNotice(`Appointment batch completed: ${next.seedCount} seeds × 3 congestion levels.`); record("Appointment benchmark batch completed", String(seed));
  };
  const runOpportunityComparisonLab = async (seed: number, liquidity: Liquidity) => {
    if (!(await authorize("ops.manage", "benchmark"))) return;
    setOptimizing(true);
    try {
      const comparison = await runOpportunityComparison(
        createOpportunityBenchmarkScenario(seed, liquidity),
        optimizerGateway,
      );
      setOpportunityComparison(comparison);
      setNotice(`Reactive vs pre-emptive comparison completed for ${liquidity} liquidity, seed ${seed}.`);
      record("Opportunity comparison completed", `${liquidity}:${seed}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Opportunity benchmark unavailable");
    } finally {
      setOptimizing(false);
    }
  };
  const runOpportunityBatchLab = async (seed: number) => {
    if (!(await authorize("ops.manage", "benchmark"))) return;
    setOptimizing(true);
    try {
      const batch = await runOpportunityBatch(seed, 10, optimizerGateway);
      setOpportunityBatch(batch);
      setNotice("10-seed × 3-liquidity opportunity batch completed.");
      record("Opportunity batch completed", `${seed}:10x3`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Opportunity batch unavailable");
    } finally {
      setOptimizing(false);
    }
  };
  const prepareBackhaul = (
    vehicleId: string,
    opportunity: CorridorOpportunity,
    option: DepartureOption,
  ) => {
    if (role !== "fleet" && role !== "operations") {
      setNotice("Permission required: opportunity.prepare");
      return;
    }
    const vehicle = fleet.find((item) => item.id === vehicleId);
    if (!vehicle) return;
    const prepared = prepareOpportunity(vehicle, opportunity, option, scenarioTime);
    setPreparedOpportunities((items) => [...items, prepared].slice(-12));
    setNotice(
      `Prepared opportunity: ${prepared.origin} → ${prepared.destination}. No freight is committed.`,
    );
    record("Backhaul opportunity prepared", prepared.id);
  };
  const createReturnPlan = (preparedId: string) => {
    if (role !== "fleet" && role !== "operations") {
      setNotice("Permission required: route-intent.create");
      return;
    }
    const prepared = preparedOpportunities.find(
      (item) => item.id === preparedId,
    );
    const vehicle = fleet.find((item) => item.id === prepared?.vehicleId);
    if (!prepared || !vehicle) return;
    const intentId = `prepared-route-${Date.now()}`;
    setRouteIntents((items) => [
      ...items,
      {
        id: intentId,
        vehicleId: vehicle.id,
        originId: vehicle.end.id,
        destinationId: vehicle.start.id,
        departAt: vehicle.finishBy,
        finishBy: vehicle.finishBy + 6 * 60 * 60 * 1000,
        maxDetourKm: vehicle.maxDetourKm,
        status: "planned",
      },
    ]);
    setPreparedOpportunities((items) =>
      items.map((item) =>
        item.id === preparedId
          ? {
              ...item,
              status: "CONVERTED_TO_ROUTE",
              linkedRouteIntentId: intentId,
            }
          : item,
      ),
    );
    setNotice(
      "Return route intent created from forecast. It awaits real compatible loads.",
    );
    record("Prepared opportunity converted", intentId);
    setSurface("fleet");
  };
  const cancelPreparedOpportunity = (preparedId: string) => {
    const prepared = preparedOpportunities.find((item) => item.id === preparedId);
    if (!prepared || (role !== "fleet" && role !== "operations")) {
      setNotice("Permission required: opportunity.cancel");
      return;
    }
    persistTerminalOutcome(prepared, actualLoadsFor(prepared, loads), "OPERATOR_CANCELLED", scenarioTime);
    setNotice("Prepared opportunity cancelled; no freight or carrier commitment was changed.");
  };
  const expireCommercialAt = (now: number) => {
    const updates = tenders.map((tender) => expireCommercial(tender, offers.filter((offer) => offer.tenderId === tender.id), now));
    const changed = updates.some((item, index) =>
      item.tender !== tenders[index] ||
      item.offers.some((offer) => offers.find((current) => current.id === offer.id) !== offer),
    );
    if (changed) {
      setTenders(updates.map((item) => item.tender));
      const byTender = new Map(updates.map((item) => [item.tender.id, item.offers]));
      setOffers((items) => items.map((offer) => byTender.get(offer.tenderId)?.find((next) => next.id === offer.id) ?? offer));
      updates.filter((item) => item.tender.status === "EXPIRED").forEach((item) => record("Tender expired", item.tender.id));
    }
  };
  const openCommercialTender = (shipmentId: string, type: TenderType) => {
    if (role !== "shipper" && role !== "operations") {
      setNotice("Permission required: commercial.manage");
      return;
    }
    const load = loads.find((item) => item.id === shipmentId);
    if (!load) return;
    const existing = tenders.find((item) => item.shipmentId === shipmentId && !["EXPIRED", "CANCELLED", "CLOSED"].includes(item.status));
    if (existing) {
      setNotice("A price request for this shipment is already open. Review its replies below.");
      return;
    }
    try {
      const tender = createTender({ load, fleet, shipperOrganizationId: "shipper-a", type, now: scenarioTime, expiresAt: scenarioTime + 90 * 60_000, sequence: tenders.length });
      setTenders((items) => [...items, tender]);
      setNotice(`Tender opened for ${load.shipper}. Reference estimate is not an agreed rate.`);
      record("Tender opened", tender.id);
    } catch (error) {
      if (error instanceof Error && error.message === "TENDER_NO_ELIGIBLE_CARRIER") {
        setNotice("No trucks are currently available or have the capacity to carry this load.");
      } else {
        setNotice(error instanceof Error ? error.message : "Tender could not be opened");
      }
    }
  };
  const submitCommercialOffer = (tenderId: string, vehicleId: string, amount: number, note?: string, supersedesOfferId?: string) => {
    if (role !== "fleet" && !(role === "shipper" && supersedesOfferId)) {
      setNotice("Permission required: commercial.manage");
      return;
    }
    const tender = tenders.find((item) => item.id === tenderId);
    const vehicle = fleet.find((item) => item.id === vehicleId);
    const load = loads.find((item) => item.id === tender?.shipmentId);
    if (!tender || !vehicle || !load) return;
    if (!supersedesOfferId && offers.some((item) => item.tenderId === tenderId && item.vehicleId === vehicleId && item.status === "SUBMITTED")) {
      setNotice("A price has already been sent for this vehicle. Use Change price to submit a counter-offer.");
      return;
    }
    try {
      const update = submitOffer({ tender, offers: offers.filter((item) => item.tenderId === tenderId), vehicle, load, amount, validUntil: Math.min(tender.expiresAt, scenarioTime + 60 * 60_000), now: scenarioTime, notes: note, supersedesOfferId });
      setTenders((items) => items.map((item) => item.id === tenderId ? { ...update.tender, offerIds: update.offers.map((offer) => offer.id) } : item));
      setOffers((items) => [...items.filter((item) => item.tenderId !== tenderId), ...update.offers]);
      setNotice(supersedesOfferId ? "Counter-offer submitted; prior offer remains in the audit chain." : "Carrier offer submitted for shipper review.");
      record(supersedesOfferId ? "Counter-offer received" : "Offer submitted", tenderId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Offer could not be submitted"); }
  };
  const withdrawCommercialOffer = (offerId: string) => {
    if (role !== "fleet") { setNotice("Permission required: commercial.manage"); return; }
    try {
      const offer = offers.find((item) => item.id === offerId);
      if (!offer) return;
      setOffers((items) => items.map((item) => item.id === offerId ? changeOfferStatus(item, "WITHDRAWN", scenarioTime) : item));
      setNotice("Offer withdrawn."); record("Offer withdrawn", offer.tenderId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Offer cannot be withdrawn"); }
  };
  const rejectCommercialOffer = (offerId: string) => {
    if (role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    try {
      const offer = offers.find((item) => item.id === offerId);
      if (!offer) return;
      setOffers((items) => items.map((item) => item.id === offerId ? changeOfferStatus(item, "REJECTED", scenarioTime) : item));
      setNotice("Offer rejected; other eligible offers remain available."); record("Offer rejected", offer.tenderId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Offer cannot be rejected"); }
  };
  const awardCommercialOffer = (tenderId: string, offerId: string) => {
    if (role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    const tender = tenders.find((item) => item.id === tenderId);
    const offer = offers.find((item) => item.id === offerId);
    const load = loads.find((item) => item.id === tender?.shipmentId);
    const vehicle = fleet.find((item) => item.id === offer?.vehicleId);
    if (!tender || !offer) return;
    try {
      if (vehicle && requiredDocumentsReady(documents, vehicle.id, scenarioTime).blocked) {
        setNotice("Award blocked: selected vehicle has a readiness or compliance block.");
        return;
      }
      const update = awardOffer(tender, offers.filter((item) => item.tenderId === tenderId), offerId, load, vehicle, scenarioTime);
      const confirmation = createRateConfirmation(update.tender, update.offers.find((item) => item.id === offerId)!, load!, scenarioTime);
      setTenders((items) => items.map((item) => item.id === tenderId ? update.tender : item));
      setOffers((items) => [...items.filter((item) => item.tenderId !== tenderId), ...update.offers]);
      setRateConfirmations((items) => [...items, confirmation]);
      setNotice("Offer awarded for commercial confirmation. Trip acceptance remains a separate fleet action.");
      record("Offer accepted", offerId); record("Rate confirmation generated", confirmation.id);
    } catch (error) { setNotice(error instanceof Error ? error.message.replace("AWARD_BLOCKED:", "Award blocked: ") : "Offer cannot be awarded"); }
  };
  const confirmCommercialRate = (confirmationId: string) => {
    const confirmation = rateConfirmations.find((item) => item.id === confirmationId);
    if (!confirmation || (role !== "shipper" && role !== "fleet")) { setNotice("Permission required: commercial.manage"); return; }
    try {
      const next = confirmRate(confirmation, role === "shipper" ? "shipper" : "carrier", scenarioTime);
      setRateConfirmations((items) => items.map((item) => item.id === confirmationId ? next : item));
      if (next.status === "CONFIRMED") {
        setTenders((items) => items.map((item) => item.id === next.tenderId ? { ...item, status: "CONFIRMED" } : item));
        record("Rate confirmed", confirmationId);
        setNotice("Rate confirmed by both parties. Operational carrier acceptance is still required.");
      } else { setNotice(`Rate confirmation recorded; awaiting ${role === "shipper" ? "carrier" : "shipper"}.`); }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Rate confirmation failed"); }
  };
  const createCommercialInvoice = (confirmationId: string) => {
    if (role !== "fleet") { setNotice("Permission required: commercial.manage"); return; }
    const confirmation = rateConfirmations.find((item) => item.id === confirmationId);
    const load = loads.find((item) => item.id === confirmation?.shipmentIds[0]);
    if (!confirmation || !load) return;
    try {
      const podCaptured = podRecords.some((item) => item.shipmentId === load.id);
      const invoice = createInvoice(confirmation, load, podCaptured, scenarioTime);
      setInvoices((items) => [...items, invoice]);
      setNotice("Invoice draft created from the confirmed rate."); record("Invoice created", invoice.id);
    } catch (error) { setNotice(error instanceof Error ? error.message.replace("INVOICE_", "Invoice blocked: ") : "Invoice cannot be created"); }
  };
  const setCommercialInvoiceAdjustment = (invoiceId: string, adjustment: InvoiceAdjustment) => {
    if (role !== "fleet" && role !== "operations") { setNotice("Permission required: commercial.manage"); return; }
    try { setInvoices((items) => items.map((item) => item.id === invoiceId ? updateInvoiceAdjustment(item, adjustment) : item)); setNotice("Invoice adjustment updated; only approved adjustments affect the total."); } catch (error) { setNotice(error instanceof Error ? error.message : "Adjustment failed"); }
  };
  const raiseInvoiceDispute = (invoiceId: string, reason: CommercialDispute["reason"], note: string) => {
    if (role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    const invoice = invoices.find((item) => item.id === invoiceId); if (!invoice) return;
    try { const dispute = { id: `dispute-${invoiceId}`, reason, note, raisedAt: scenarioTime, raisedBy: "shipper" as const }; setInvoices((items) => items.map((item) => item.id === invoiceId ? transitionInvoice(item.status === "DRAFT" ? transitionInvoice(item, "SUBMITTED", scenarioTime) : item, "DISPUTED", scenarioTime, dispute) : item)); setNotice("Invoice disputed for commercial review."); record("Invoice disputed", invoiceId); } catch (error) { setNotice(error instanceof Error ? error.message : "Dispute failed"); }
  };
  const resolveInvoiceDispute = (invoiceId: string, note: string) => {
    if (role !== "operations" && role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    try { setInvoices((items) => items.map((item) => item.id === invoiceId && item.status === "DISPUTED" ? transitionInvoice({ ...item, dispute: item.dispute ? { ...item.dispute, resolvedAt: scenarioTime, resolutionNote: note } : item.dispute }, "RESOLVED", scenarioTime) : item)); setNotice("Invoice dispute resolved. No payment was initiated."); record("Invoice dispute resolved", invoiceId); } catch (error) { setNotice(error instanceof Error ? error.message : "Resolution failed"); }
  };
  const reopenCommercialTender = (tenderId: string) => {
    if (role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    const tender = tenders.find((item) => item.id === tenderId);
    if (!tender || tender.status !== "EXPIRED") { setNotice("Only an expired tender can be reopened."); return; }
    setTenders((items) => items.map((item) => item.id === tenderId ? { ...item, status: "OPEN", expiresAt: scenarioTime + 90 * 60_000, closedAt: undefined } : item));
    setNotice("Tender reopened with a new 90-minute scenario deadline."); record("Tender reopened", tenderId);
  };
  const submitCommercialInvoice = (invoiceId: string) => {
    if (role !== "fleet") { setNotice("Permission required: commercial.manage"); return; }
    try { setInvoices((items) => items.map((item) => item.id === invoiceId ? transitionInvoice(item, "SUBMITTED", scenarioTime) : item)); setNotice("Invoice submitted for shipper review. No payment initiated."); record("Invoice submitted", invoiceId); } catch (error) { setNotice(error instanceof Error ? error.message : "Invoice submission failed"); }
  };
  const approveCommercialInvoice = (invoiceId: string) => {
    if (role !== "shipper") { setNotice("Permission required: commercial.manage"); return; }
    try { setInvoices((items) => items.map((item) => item.id === invoiceId ? transitionInvoice(item, "APPROVED", scenarioTime) : item)); setNotice("Invoice approved; settlement remains a demo state only."); record("Invoice approved", invoiceId); } catch (error) { setNotice(error instanceof Error ? error.message : "Invoice approval failed"); }
  };
  const settleCommercialInvoice = (invoiceId: string) => {
    if (role !== "operations") { setNotice("Permission required: commercial.manage"); return; }
    try { setInvoices((items) => items.map((item) => item.id === invoiceId ? transitionInvoice(transitionInvoice(item, "SETTLEMENT_PENDING", scenarioTime), "SETTLED_DEMO", scenarioTime) : item)); setNotice("Invoice marked SETTLED DEMO. No funds moved."); record("Invoice settled demo", invoiceId); } catch (error) { setNotice(error instanceof Error ? error.message : "Demo settlement failed"); }
  };
  const advanceScenarioTo = (nextTime: number) => {
    if (role !== "fleet" && role !== "operations") {
      setNotice("Permission required: scenario.advance");
      return;
    }
    const due = futureEvents.filter(
      (event) => event.at <= nextTime && !processedEventIds.includes(event.id),
    );
    setScenarioTime(nextTime);
    expireCommercialAt(nextTime);
    if (!due.length) {
      setNotice("Scenario time advanced; no new real shipments posted.");
      record("Scenario time advanced", "No new shipment");
      void Promise.all(
        preparedOpportunities
          .filter((item) => !item.outcomeId && item.status !== "CANCELLED")
          .map((item) => evaluateAutomaticOpportunity(item, loads, fleet, nextTime)),
      );
      return;
    }
    const nextLoads = due.reduce<readonly LoadRequest[]>((items, event) => {
      if (event.type === "LOAD_CANCELLED")
        return items.map((item) =>
          item.id === event.load.id ? { ...item, status: "cancelled" as const } : item,
        );
      return items.some((item) => item.id === event.load.id)
        ? items
        : [...items, event.load];
    }, loads);
    setLoads(nextLoads);
    setProcessedEventIds((items) => [
      ...items,
      ...due.map((event) => event.id),
    ]);
    setPreparedOpportunities((items) =>
      items.map((item) =>
        item.status === "PREPARED" ? { ...item, status: "WATCHING" } : item,
      ),
    );
    due.forEach((event) =>
      record(
        "Actual load posted",
        `${event.load.id} · ${event.load.weightT} t`,
      ),
    );
    setNotice(
      `${due.length} real shipment${due.length > 1 ? "s" : ""} posted. Forecast demand did not create these loads.`,
    );
    // This is the only automatic path. It receives materialized real loads, never forecasts or future events.
    void Promise.all(
      preparedOpportunities
        .filter((item) => !item.outcomeId && item.status !== "CANCELLED")
        .map((item) => evaluateAutomaticOpportunity(item, nextLoads, fleet, nextTime)),
    );
  };
  const advanceScenario = (minutes: number) =>
    advanceScenarioTo(scenarioTime + minutes * 60 * 1000);
  const advanceToNextScenarioEvent = () => {
    const next = futureEvents.find(
      (event) => !processedEventIds.includes(event.id),
    );
    if (next) advanceScenarioTo(next.at);
    else setNotice("No future demo event remains.");
  };
  return {
    surface,
    marketplaceFocusLoadId,
    profiles,
    updateProfile,
    loads,
    result,
    optimizing,
    accepted,
    acceptedLoadIds,
    telemetryProgress,
    telemetryCount,
    offlineCount,
    notice,
    decisions,
    role,
    fleet,
    selectedVehicle,
    routeIntents,
    history,
    activity,
    exceptions,
    podRecords,
    documentReadiness,
    documents,
    sla,
    fleetPlans,
    proposedFleetPlan,
    operationalTrips,
    benchmark,
    physicalBenchmark,
    appointmentComparison,
    appointmentBatch,
    opportunityComparison,
    opportunityBatch,
    preparedOpportunities,
    opportunityOutcomes,
    corridorHistory: corridorOutcomeHistory(preparedOpportunities, opportunityOutcomes),
    vehicleOpportunity: vehicleOpportunityHistory(selectedVehicle.id, preparedOpportunities, opportunityOutcomes),
    tenders,
    offers,
    fleetQuotes,
    rateConfirmations,
    invoices,
    commercialBundleRevenue: reconcileBundleRates(rateConfirmations, result?.selected?.loadIds ?? []),
    loadPlan: planLoadability(selectedVehicle, loads.filter((load) => result?.selected?.loadIds.includes(load.id)), { stops: result?.selected?.stops, committedPlacements, policy: physicalPolicy }),
    loadPlanVersions,
    committedPlacements,
    physicalPolicy,
    facilities,
    appointments: appointments.map((appointment) => {
      const risk = appointmentRisk(appointment, scenarioTime);
      return ["CONFIRMED", "AT_RISK", "MISSED"].includes(appointment.status) && risk !== appointment.status ? { ...appointment, status: risk, updatedAt: appointment.updatedAt } : appointment;
    }),
    detentionPolicy,
    goodsDocuments,
    ewayDrafts: ewayDrafts.map((draft) => syncOperationalEway(draft, loads.find((load) => load.id === draft.shipmentId) ?? loads[0], selectedVehicle, scenarioTime)),
    ewayHistory,
    dryRunOperations,
    consolidatedEway: consolidatedEway ? { ...consolidatedEway, validation: validateConsolidated(consolidatedEway, ewayDrafts, selectedVehicle, scenarioTime) } : undefined,
    flexOffers,
    flexAnalysis,
    movementDocumentation: movementReadiness(ewayDrafts, consolidatedEway, selectedVehicle, loads, scenarioTime),
    scenarioTime,
    nextScenarioEventAt: futureEvents.find(
      (event) => !processedEventIds.includes(event.id),
    )?.at,
    setSurface,
    openMarketplaceShipment,
    clearMarketplaceFocus,
    setRole: switchRole,
    reset,
    loadFlagship: reset,
    exportScenario,
    importScenario,
    selectVehicle: setSelectedVehicleId,
    setVehicleAvailability: setAvailability,
    addVehicle,
    deleteVehicle,
    saveRouteIntent,
    createShipment,
    updateShipment,
    updateShipmentContactDetails,
    updateShipmentPackageDetails,
    cancelShipment,
    acknowledgeException,
    resolveException,
    actOnException,
    capturePod,
    updateLiveShipmentStatus,
    runFleetPlanning,
    applyFleetPlan,
    submitFleetQuote,
    submitFleetQuotes,
    withdrawFleetQuote,
    respondToFleetQuote,
    planAcceptedFleetQuotes,
    completeTruckRun,
    completeLegacyTruckRun,
    runBenchmark: runBenchmarkLab,
    runPhysicalBenchmark: runPhysicalBenchmarkLab,
    runAppointmentComparison: runAppointmentComparisonLab,
    runAppointmentBatch: runAppointmentBatchLab,
    runOpportunityComparison: runOpportunityComparisonLab,
    runOpportunityBatch: runOpportunityBatchLab,
    prepareBackhaul,
    createReturnPlan,
    cancelPreparedOpportunity,
    createTender: openCommercialTender,
    submitCommercialOffer,
    withdrawCommercialOffer,
    rejectCommercialOffer,
    awardCommercialOffer,
    confirmCommercialRate,
    createCommercialInvoice,
    updateInvoiceAdjustment: setCommercialInvoiceAdjustment,
    reopenTender: reopenCommercialTender,
    submitCommercialInvoice,
    approveCommercialInvoice,
    settleCommercialInvoice,
    raiseInvoiceDispute,
    resolveInvoiceDispute,
    advanceScenario,
    advanceToNextScenarioEvent,
    runOptimization: () => run(),
    acceptBundle,
    advanceTelemetry,
    queueProof,
    reportLoadPlanMismatch,
    requestAppointment,
    confirmAppointment,
    findAppointmentSlots,
    progressAppointment,
    markCargoNotReady,
    runEwayPreflight,
    runEwayOperation,
    applyDryRunOperation,
    prepareConsolidatedEway,
    syncOffline,
    disrupt,
    findMinimumFlexibility: findFlexibility,
    createFlexibilityOffer: createFlexOffer,
    acceptFlexibilityOffer: acceptFlexOffer,
    declineFlexibilityOffer: declineFlexOffer,
  };
}
