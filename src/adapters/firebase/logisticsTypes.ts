import type { Timestamp } from "firebase/firestore";
import type { Address, Location } from "../../domain/types";
import type { AppointmentStatus, AppointmentType, DelayReason, FacilityAppointment } from "../../domain/facility";

export type { Address } from "../../domain/types";

export type ShipmentLifecycle =
  | "draft"
  | "manifested"
  | "pickup_scheduled"
  | "pickup_confirmed"
  | "picked_up"
  | "in_transit"
  | "at_hub"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rto"
  | "exception";

export interface ShipmentContactAddress extends Address {
  readonly contactName: string;
  readonly contactPhone: string;
  readonly instructions?: string;
}

export interface ShipmentPackage {
  readonly type: "document" | "parcel" | "bulk";
  readonly weightKg: number;
  readonly lengthCm: number;
  readonly widthCm: number;
  readonly heightCm: number;
  readonly declaredValue: number;
  readonly description: string;
  readonly fragile: boolean;
  readonly hazmat: boolean;
  readonly quantity: number;
  readonly hsn?: string;
}

export interface ShipmentPricing {
  readonly estimatedCost: number;
  readonly agreedPrice?: number;
  readonly paymentMode: "prepaid" | "cod" | "credit";
  readonly codAmount?: number;
}

export interface ShipmentTiming {
  readonly requestedPickupDate: string;
  readonly requestedPickupSlot: "9-12" | "12-3" | "3-6" | "custom";
  readonly confirmedPickupDate?: string;
  readonly confirmedPickupSlot?: "9-12" | "12-3" | "3-6" | "custom";
  readonly estimatedDeliveryDate?: string;
  readonly actualDeliveryDate?: string;
}

export interface ShipmentAssignment {
  readonly fleetOperatorId?: string;
  readonly vehicleId?: string;
  readonly driverId?: string;
  readonly assignedAt?: Timestamp;
  readonly runId?: string;
}

export interface ShipmentDocument {
  readonly type: string;
  readonly url: string;
  readonly uploadedAt: Timestamp;
}

export interface ShipmentRecord {
  readonly id: string;
  readonly shipperId: string;
  readonly status: ShipmentLifecycle;
  readonly pickup: ShipmentContactAddress;
  readonly delivery: ShipmentContactAddress;
  readonly package: ShipmentPackage;
  readonly pricing: ShipmentPricing;
  readonly timing: ShipmentTiming;
  readonly assignment: ShipmentAssignment;
  readonly awbNumber: string;
  readonly label: { readonly generated: boolean; readonly url?: string };
  readonly documents: readonly ShipmentDocument[];
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export type ShipmentCreateInput = Omit<ShipmentRecord, "id" | "awbNumber" | "label" | "documents" | "createdAt" | "updatedAt">;

export interface TrackingEvent {
  readonly id: string;
  readonly timestamp: Timestamp;
  readonly status: ShipmentLifecycle;
  readonly location: Pick<Address, "lat" | "lng" | "formattedAddress">;
  readonly description: string;
  readonly updatedBy: string;
  readonly role: "shipper" | "fleet" | "driver" | "operations" | "system";
  readonly photoUrl?: string;
  readonly signatureUrl?: string;
}

/** A warehouse booking lives below its shipment so every participant inherits shipment access. */
export interface WarehouseAppointmentRecord extends Omit<FacilityAppointment, "id" | "shipmentIds" | "createdAt" | "updatedAt" | "appointmentType" | "status" | "delayReason"> {
  readonly id: string;
  readonly shipmentId: string;
  readonly appointmentType: AppointmentType;
  readonly status: AppointmentStatus;
  readonly delayReason?: DelayReason;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export interface NegotiationRecord {
  readonly id: string;
  readonly shipmentId: string;
  readonly type: "pickup_time" | "price" | "delivery_time";
  readonly initiatedBy: string;
  readonly initiatedByRole: "shipper" | "fleet" | "operations";
  readonly proposedValue: string | number;
  readonly currentValue?: string | number;
  readonly status: "pending" | "accepted" | "counter_proposed" | "rejected";
  readonly counterValue?: string | number;
  readonly message?: string;
  /** Present for fleet price offers so the accepted vehicle is unambiguous. */
  readonly vehicleId?: string;
  readonly createdAt: Timestamp;
  readonly respondedAt?: Timestamp;
}

export interface VehicleRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly registration: string;
  readonly type: "open-truck" | "closed-container" | "refrigerated";
  readonly make?: string;
  readonly model?: string;
  readonly year?: number;
  readonly capacity: { readonly weightKg: number; readonly volumeM3: number; readonly lengthCm?: number; readonly widthCm?: number; readonly heightCm?: number };
  readonly cargoBay?: { readonly lengthCm: number; readonly widthCm: number; readonly heightCm: number; readonly frontAxleLimitKg: number; readonly rearAxleLimitKg: number };
  readonly status: "available" | "on_trip" | "maintenance" | "inactive";
  readonly currentLocation?: { readonly lat: number; readonly lng: number; readonly updatedAt: Timestamp };
  readonly driverId?: string;
  readonly route?: {
    readonly start: Location;
    readonly end: Location;
    readonly departAt: number;
    readonly finishBy: number;
    readonly maxDetourKm: number;
    readonly baseRouteKm: number;
  };
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export interface AppNotification {
  readonly id: string;
  readonly recipientId: string;
  readonly type: "pickup_request" | "quote_received" | "time_negotiation" | "shipment_update" | "payment_received" | "exception";
  readonly shipmentId?: string;
  readonly title: string;
  readonly body: string;
  readonly read: boolean;
  readonly createdAt: Timestamp;
}

export interface RateCard {
  readonly id: string;
  readonly fleetOperatorId: string;
  readonly fromCity: string;
  readonly toCity: string;
  readonly vehicleType: VehicleRecord["type"];
  readonly ratePerKm: number;
  readonly baseRate: number;
  readonly minCharge: number;
  readonly validFrom: string;
  readonly validTo: string;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}
