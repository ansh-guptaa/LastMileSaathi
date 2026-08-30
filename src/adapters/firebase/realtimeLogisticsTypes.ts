import type { Timestamp } from "firebase/firestore";

export interface LiveFacility {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly type: "WAREHOUSE" | "FULFILLMENT_CENTER" | "CROSS_DOCK" | "FACTORY";
  readonly address: { readonly line1: string; readonly city: string; readonly state: string; readonly pincode: string; readonly lat: number; readonly lng: number };
  readonly totalBays: number;
  readonly operatingHours: { readonly openHour: number; readonly closeHour: number };
  readonly averageTurnaroundMinutes: number;
  readonly contactPhone: string;
  readonly isActive: boolean;
  readonly createdAt: Timestamp;
}

export interface LiveDockDoor {
  readonly id: string;
  readonly facilityId: string;
  readonly doorNumber: string;
  readonly type: "GENERAL" | "REEFER" | "HEAVY_CARGO" | "EXPRESS";
  readonly supportedVehicleTypes: readonly ("open-truck" | "closed-container" | "refrigerated")[];
  readonly status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "RESERVED";
  readonly currentVehicleId?: string;
  readonly currentAppointmentId?: string;
}

export interface LiveFacilityAppointment {
  readonly id: string;
  readonly facilityId: string;
  readonly dockDoorId?: string;
  readonly shipmentIds: readonly string[];
  readonly runId?: string;
  readonly vehicleId?: string;
  readonly driverId?: string;
  readonly type: "PICKUP" | "DELIVERY";
  readonly requestedWindow: { readonly start: Timestamp; readonly end: Timestamp };
  readonly confirmedWindow?: { readonly start: Timestamp; readonly end: Timestamp };
  readonly expectedArrival: Timestamp;
  readonly actualArrival?: Timestamp;
  readonly checkInAt?: Timestamp;
  readonly serviceStartedAt?: Timestamp;
  readonly serviceCompletedAt?: Timestamp;
  readonly departedAt?: Timestamp;
  readonly status: "REQUESTED" | "CONFIRMED" | "ARRIVED" | "WAITING" | "AT_DOCK" | "LOADING" | "UNLOADING" | "COMPLETED" | "MISSED" | "RESCHEDULE_REQUIRED" | "CANCELLED";
  readonly delayReason?: string;
  readonly detentionMinutes: number;
  readonly estimatedCost: number;
  readonly updatedAt: Timestamp;
}

export interface LiveLoadPlan {
  readonly id: string;
  readonly runId?: string;
  readonly vehicleId: string;
  readonly version: number;
  readonly status: "FEASIBLE" | "INFEASIBLE" | "REQUIRES_OVERRIDE";
  readonly placements: readonly { readonly unitId: string; readonly shipmentId: string; readonly xCm: number; readonly yCm: number; readonly zCm: number; readonly lengthCm: number; readonly widthCm: number; readonly heightCm: number; readonly weightKg: number; readonly orientation: readonly [number, number, number]; readonly sequenceOrder: number }[];
  readonly axleBalance: "BALANCED" | "FRONT_HEAVY" | "REAR_HEAVY";
  readonly frontAxleWeightKg?: number;
  readonly rearAxleWeightKg?: number;
  readonly frontAxleLimitKg?: number;
  readonly rearAxleLimitKg?: number;
  readonly volumeUtilizationPct: number;
  readonly weightUtilizationPct: number;
  readonly rehandlingCount: number;
  readonly loadingInstructions: readonly string[];
  readonly generatedBy: "AUTO_SOLVER" | "MANUAL_DISPATCH";
  readonly createdAt: Timestamp;
}

export interface LiveTruckRun {
  readonly id: string;
  readonly vehicleId: string;
  readonly driverId?: string;
  readonly fleetOperatorId: string;
  readonly shipmentIds: readonly string[];
  readonly status: "PLANNED" | "DISPATCHED" | "EN_ROUTE" | "COMPLETED" | "CANCELLED";
  readonly stops: readonly { readonly stopId: string; readonly type: "PICKUP" | "DELIVERY" | "DEPOT"; readonly shipmentId?: string; readonly facilityId?: string; readonly address: { readonly formattedAddress: string; readonly lat: number; readonly lng: number }; readonly plannedEta: Timestamp; readonly actualArrival?: Timestamp; readonly status: "PENDING" | "ARRIVED" | "COMPLETED" | "SKIPPED" }[];
  readonly totalDistanceKm: number;
  readonly emptyRunningDistanceKm: number;
  readonly revenue: number;
  readonly carrierCost: number;
  readonly currentGps?: { readonly lat: number; readonly lng: number; readonly speedKmh: number; readonly heading: number; readonly updatedAt: Timestamp };
  readonly startedAt?: Timestamp;
  readonly completedAt?: Timestamp;
}

export interface LiveOpportunityCorridor {
  readonly id: string;
  readonly originCity: string;
  readonly destinationCity: string;
  readonly activeDemandLoads: number;
  readonly availableTruckSupply: number;
  readonly fillProbability: number;
  readonly confidence: "HIGH" | "MODERATE" | "LOW";
  readonly recommendedRatePerKm: number;
  readonly trend: "SURGING" | "STABLE" | "DECLINING";
  readonly historicalCompletionRate: number;
  readonly sevenDayVolumeChangePct: number;
  readonly updatedAt: Timestamp;
}

export interface LiveRouteIntent {
  readonly id: string;
  readonly ownerId: string;
  readonly vehicleId: string;
  readonly corridorId: string;
  readonly originCity: string;
  readonly destinationCity: string;
  readonly status: "ACTIVE" | "MATCHED" | "CANCELLED" | "EXPIRED";
  readonly validUntil: Timestamp;
  readonly matchedShipmentIds: readonly string[];
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export interface LiveImpactLedger {
  readonly id: string;
  readonly userId: string;
  readonly runId?: string;
  readonly baselineDistanceKm: number;
  readonly actualDistanceKm: number;
  readonly emptyKmReduced: number;
  readonly emptyKmReductionPct: number;
  readonly carbonKgAvoided: number;
  readonly carrierContribution: number;
  readonly totalSpend: number;
  readonly onTimeDeliveryPct: number;
  readonly createdAt: Timestamp;
}

export type LiveEventKind = "facilities_changed" | "appointments_changed" | "shipments_changed" | "vehicles_changed" | "runs_changed" | "load_plans_changed" | "dispatch_plans_changed" | "opportunities_changed" | "impact_changed" | "notifications_changed" | "rates_changed" | "commercial_changed";
export interface LiveLogisticsEvent { readonly kind: LiveEventKind; readonly entityId?: string; readonly at: string }
