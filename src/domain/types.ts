export type CargoClass = 'general' | 'fragile' | 'food' | 'hazmat';
export type PackageType = 'BOX' | 'CRATE' | 'PALLET' | 'BAG' | 'DRUM' | 'OTHER';
export type OrientationPolicy = 'FREE_ROTATION' | 'UPRIGHT_ONLY' | 'NO_SIDE_ROTATION' | 'FIXED';
export type VehicleType = 'open-truck' | 'closed-container' | 'refrigerated';
export type LoadStatus = 'open' | 'quoted' | 'proposed' | 'accepted' | 'planned' | 'picked_up' | 'delivered' | 'released' | 'cancelled';
export type StopKind = 'start' | 'pickup' | 'delivery' | 'end';
export type RejectionCode = 'DELIVERY_WINDOW_VIOLATION' | 'CAPACITY_EXCEEDED' | 'CARGO_INCOMPATIBLE' | 'DETOUR_LIMIT_EXCEEDED' | 'VEHICLE_TYPE_INCOMPATIBLE' | 'VEHICLE_UNAVAILABLE' | 'PICKUP_WINDOW_VIOLATION' | 'PHYSICAL_PACKING_INFEASIBLE' | 'ITEM_DIMENSION_EXCEEDS_BAY' | 'DOOR_CLEARANCE_FAILURE' | 'NON_STACKABLE_CONFLICT' | 'STACK_WEIGHT_EXCEEDED' | 'LOAD_BALANCE_LIMIT' | 'UNLOAD_ACCESS_BLOCKED' | 'REHANDLING_LIMIT_EXCEEDED' | 'PHYSICAL_PLANNING_TIME_LIMIT' | 'APPOINTMENT_WINDOW_VIOLATION' | 'CONFIRMED_APPOINTMENT_CONFLICT' | 'FACILITY_CLOSED' | 'NO_COMPATIBLE_DOCK_SLOT' | 'SERVICE_DURATION_EXCEEDS_SLOT' | 'DOWNSTREAM_APPOINTMENT_CONFLICT';

/** A production address; optional on legacy corridor locations so existing optimizer fixtures remain compatible. */
export interface Address {
  readonly line1: string;
  readonly line2?: string;
  readonly landmark?: string;
  readonly city: string;
  readonly state: string;
  readonly pincode: string;
  readonly country: 'IN';
  readonly lat: number;
  readonly lng: number;
  readonly formattedAddress: string;
  readonly placeId?: string;
}

export interface Location {
  readonly id: string;
  readonly name: string;
  readonly km: number;
  readonly lat: number;
  readonly lng: number;
  readonly address?: Address;
}

export interface TimeWindow { readonly start: number; readonly end: number; }

export interface LoadRequest {
  readonly id: string;
  /** Present only when the request has been persisted to the PostgreSQL operational backend. */
  readonly backendId?: string;
  readonly shipperId?: string;
  readonly fleetOperatorId?: string;
  /** Truck/run assignment from the operational backend. */
  readonly vehicleId?: string;
  readonly runId?: string;
  readonly awbNumber?: string;
  /** Canonical API lifecycle state, retained alongside the UI-friendly status. */
  readonly lifecycleStatus?: "draft" | "manifested" | "pickup_scheduled" | "pickup_confirmed" | "picked_up" | "in_transit" | "at_hub" | "out_for_delivery" | "delivered" | "cancelled" | "rto" | "exception";
  readonly shipper: string;
  readonly commodity: string;
  readonly cargoClass: CargoClass;
  readonly pickup: Location;
  readonly delivery: Location;
  readonly weightT: number;
  readonly volumeM3: number;
  readonly pickupWindow: TimeWindow;
  readonly deliveryWindow: TimeWindow;
  readonly pickupServiceMin: number;
  readonly deliveryServiceMin: number;
  readonly requiresVehicle?: VehicleType;
  readonly referenceDedicatedPrice: number;
  readonly status: LoadStatus;
  readonly priority: number;
  /** Operational contact notes stay editable after the commercial price is locked. */
  readonly contactName?: string;
  readonly contactPhone?: string;
  readonly deliveryRemark?: string;
  readonly cargoUnits?: readonly CargoUnit[];
  readonly documentExtraction?: import("./documentExtraction").DocumentExtractionResult;
}
/** A Fleet Operator's manual price proposal. The optimizer never creates or accepts this record. */
export type FleetQuoteStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';
export interface FleetQuote {
  readonly id: string;
  readonly shipmentId: string;
  readonly vehicleId: string;
  readonly fleetOperatorId: string;
  readonly quotedPrice: number;
  readonly suggestedPrice: number;
  readonly status: FleetQuoteStatus;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Durable negotiation ID when this quote is shared between workspaces. */
  readonly backendNegotiationId?: string;
}
export interface CargoUnit { readonly id: string; readonly quantity: number; readonly lengthCm: number; readonly widthCm: number; readonly heightCm: number; readonly weightKg: number; readonly packageType: PackageType; readonly stackable: boolean; readonly maxStackWeightKg?: number; readonly orientationPolicy: OrientationPolicy; readonly fragile?: boolean; readonly keepUpright?: boolean; readonly handlingNote?: string; }
export interface CargoBay { readonly interiorLengthCm: number; readonly interiorWidthCm: number; readonly interiorHeightCm: number; readonly maxPayloadKg: number; readonly rearDoorWidthCm: number; readonly rearDoorHeightCm: number; readonly loadingSide: 'REAR'; readonly frontZoneMaxKg: number; readonly rearZoneMaxKg: number; }

export interface Vehicle {
  readonly id: string;
  readonly registration: string;
  readonly type: VehicleType;
  readonly carrier: string;
  readonly weightCapacityT: number;
  readonly volumeCapacityM3: number;
  readonly maxDetourKm: number;
  readonly start: Location;
  readonly end: Location;
  readonly departAt: number;
  readonly finishBy: number;
  readonly baseRouteKm: number;
  readonly available: boolean;
  readonly cargoBay?: CargoBay;
}

export interface TripStop {
  readonly id: string;
  readonly kind: StopKind;
  readonly location: Location;
  readonly plannedAt: number;
  readonly loadId?: string;
  readonly weightAfterT: number;
  readonly volumeAfterM3: number;
  readonly legKm: number;
}

export interface LoadExplanation {
  readonly loadId: string;
  readonly accepted: boolean;
  readonly reasons: readonly string[];
  readonly quote?: Quote;
}

export interface Quote {
  readonly loadId: string;
  readonly marginalRoadCost: number;
  readonly handlingCost: number;
  readonly urgencyCost: number;
  readonly carrierContribution: number;
  readonly sharedSavings: number;
  readonly shipperQuote: number;
}

export interface Bundle {
  readonly id: string;
  readonly loadIds: readonly string[];
  readonly stops: readonly TripStop[];
  readonly totalKm: number;
  readonly detourKm: number;
  readonly revenue: number;
  readonly carrierCost: number;
  readonly contribution: number;
  readonly recoveredCapacityKm: number;
  readonly serviceSlackMinutes: number;
  readonly objectiveValue: number;
  readonly explanations: readonly LoadExplanation[];
}

export interface ImpactLedger {
  readonly baselineTotalKm: number;
  readonly optimizedTotalKm: number;
  readonly baselineEmptyKm: number;
  readonly optimizedEmptyKm: number;
  readonly emptyKmConverted: number;
  readonly incrementalDetourKm: number;
  readonly totalVehicleKmChange: number;
  readonly dedicatedTripsAvoided: number;
  readonly baselineEmptyRunningPct: number;
  readonly optimizedEmptyRunningPct: number;
  readonly weightCapacityKmUtilizationPct: number;
  readonly volumeCapacityKmUtilizationPct: number;
  readonly loadsFulfilled: number;
  readonly deliveryWindowCompliancePct: number;
  readonly carrierContribution: number;
  readonly modeledShipperCost: number;
}

export interface OptimizationResult {
  readonly bundles: readonly Bundle[];
  readonly selected?: Bundle;
  readonly rejected: readonly LoadExplanation[];
  readonly impact?: ImpactLedger;
  readonly objectivePolicy: string;
  readonly runId: string;
}

export interface Disruption {
  readonly kind: 'cancellation' | 'pickup_delay' | 'vehicle_unavailable';
  readonly loadId?: string;
  readonly delayMinutes?: number;
}

export interface TelemetryPoint { readonly at: number; readonly km: number; readonly speedKph: number; readonly status: 'planned' | 'en_route' | 'at_stop' | 'completed'; }
