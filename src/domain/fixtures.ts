import type { LoadRequest, Location, Vehicle } from './types';
import type { DetentionPolicy, Facility } from './facility';

const hour = (value: number) => Date.parse(`2026-08-15T${String(value).padStart(2, '0')}:00:00+05:30`);
const point = (id: string, name: string, km: number, lat: number, lng: number): Location => ({ id, name, km, lat, lng });

export const corridor = {
  id: 'raipur-nagpur-return-v1',
  name: 'Raipur → Nagpur return leg',
  label: 'Synthetic freight demand • modeled prices • deterministic seed 20260815',
  seed: 20260815
};

export const locations = {
  raipur: point('raipur', 'Raipur industrial area', 0, 21.2514, 81.6296),
  bhilai: point('bhilai', 'Bhilai steel cluster', 36, 21.1938, 81.3509),
  rajnandgaon: point('rajnandgaon', 'Rajnandgaon trading hub', 74, 21.0971, 81.0337),
  dongargarh: point('dongargarh', 'Dongargarh distribution point', 110, 21.1887, 80.7549),
  bhandara: point('bhandara', 'Bhandara industrial estate', 194, 21.1777, 79.6570),
  kamptee: point('kamptee', 'Kamptee warehousing cluster', 250, 21.2307, 79.1957),
  nagpur: point('nagpur', 'Nagpur depot', 294, 21.1458, 79.0882)
};

export const plannedReturnTruck: Vehicle = {
  id: 'truck-01', registration: 'CG 04 LM 2207', type: 'closed-container', carrier: 'Shivam Roadlines',
  weightCapacityT: 9, volumeCapacityM3: 36, maxDetourKm: 32, start: locations.raipur, end: locations.nagpur,
  departAt: hour(8), finishBy: hour(19), baseRouteKm: 294, available: true
  , cargoBay: { interiorLengthCm: 610, interiorWidthCm: 235, interiorHeightCm: 240, maxPayloadKg: 9000, rearDoorWidthCm: 225, rearDoorHeightCm: 225, loadingSide: 'REAR', frontZoneMaxKg: 4200, rearZoneMaxKg: 4200 }
};

export const demoLoads: readonly LoadRequest[] = [
  { id: 'load-pipes', shipper: 'Bhilai Fabrications', commodity: 'Steel fittings', cargoClass: 'general', pickup: locations.bhilai, delivery: locations.bhandara, weightT: 2.4, volumeM3: 8, pickupWindow: { start: hour(8), end: hour(10) }, deliveryWindow: { start: hour(13), end: hour(16) }, pickupServiceMin: 20, deliveryServiceMin: 25, referenceDedicatedPrice: 14200, status: 'open', priority: 6 },
  { id: 'load-packaging', shipper: 'Rajnandgaon Packs', commodity: 'Packaging rolls', cargoClass: 'fragile', pickup: locations.rajnandgaon, delivery: locations.kamptee, weightT: 1.8, volumeM3: 11, pickupWindow: { start: hour(9), end: hour(12) }, deliveryWindow: { start: hour(14), end: hour(18) }, pickupServiceMin: 25, deliveryServiceMin: 20, requiresVehicle: 'closed-container', referenceDedicatedPrice: 16800, status: 'open', priority: 7 },
  { id: 'load-grain', shipper: 'Dongargarh Agro', commodity: 'Packed pulses', cargoClass: 'food', pickup: locations.dongargarh, delivery: locations.nagpur, weightT: 1.6, volumeM3: 3, pickupWindow: { start: hour(10), end: hour(13) }, deliveryWindow: { start: hour(15), end: hour(19) }, pickupServiceMin: 15, deliveryServiceMin: 20, referenceDedicatedPrice: 12800, status: 'open', priority: 5 },
  { id: 'load-chemicals', shipper: 'Vidarbha Chemicals', commodity: 'Solvent drums', cargoClass: 'hazmat', pickup: locations.bhilai, delivery: locations.nagpur, weightT: 2.2, volumeM3: 5, pickupWindow: { start: hour(8), end: hour(10) }, deliveryWindow: { start: hour(14), end: hour(18) }, pickupServiceMin: 20, deliveryServiceMin: 25, referenceDedicatedPrice: 19000, status: 'open', priority: 8 },
  { id: 'load-late', shipper: 'Bhandara Engineering', commodity: 'Machined brackets', cargoClass: 'general', pickup: locations.bhandara, delivery: locations.nagpur, weightT: 0.8, volumeM3: 2, pickupWindow: { start: hour(14), end: hour(15) }, deliveryWindow: { start: hour(15), end: hour(16) + 15 * 60_000 }, pickupServiceMin: 15, deliveryServiceMin: 15, referenceDedicatedPrice: 14000, status: 'open', priority: 9 }
] as const;

export const liveLoad: LoadRequest = { id: 'load-live', shipper: 'Raipur Ceramics', commodity: 'Ceramic fittings', cargoClass: 'fragile', pickup: locations.rajnandgaon, delivery: locations.nagpur, weightT: 1.2, volumeM3: 5, pickupWindow: { start: hour(9), end: hour(12) }, deliveryWindow: { start: hour(15), end: hour(19) }, pickupServiceMin: 18, deliveryServiceMin: 20, requiresVehicle: 'closed-container', referenceDedicatedPrice: 13500, status: 'open', priority: 7 };

const allVehicles = ['open-truck', 'closed-container', 'refrigerated'] as const;
const allCargo = ['general', 'fragile', 'food'] as const;
export const facilitySeed: readonly Facility[] = [
  { id: 'facility-bhilai', organizationId: 'shipper-a', name: 'Bhilai Fabrications · Dispatch dock', type: 'FACTORY', location: locations.bhilai, timezone: 'Asia/Kolkata', operatingHours: [{ startMinute: 480, endMinute: 1080 }], dockDoors: [{ id: 'dock-bhilai-1', facilityId: 'facility-bhilai', label: 'Dock 1', type: 'GENERAL', supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, status: 'AVAILABLE', operatingWindows: [{ startMinute: 480, endMinute: 1080 }] }, { id: 'dock-bhilai-2', facilityId: 'facility-bhilai', label: 'Dock 2', type: 'GENERAL', supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, status: 'AVAILABLE', operatingWindows: [{ startMinute: 480, endMinute: 1080 }] }], supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, averagePickupMinutes: 20, averageDeliveryMinutes: 25, appointmentRequired: true, demoMetadata: true },
  { id: 'facility-bhandara', organizationId: 'shipper-a', name: 'Central Warehouse · Bhandara', type: 'WAREHOUSE', location: locations.bhandara, timezone: 'Asia/Kolkata', operatingHours: [{ startMinute: 480, endMinute: 1140 }], dockDoors: [{ id: 'dock-bhandara-1', facilityId: 'facility-bhandara', label: 'Dock 1', type: 'GENERAL', supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, status: 'AVAILABLE', operatingWindows: [{ startMinute: 480, endMinute: 1140 }] }, { id: 'dock-bhandara-2', facilityId: 'facility-bhandara', label: 'Dock 2', type: 'GENERAL', supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, status: 'AVAILABLE', operatingWindows: [{ startMinute: 480, endMinute: 1140 }] }], supportedVehicleTypes: allVehicles, supportedCargoClasses: allCargo, averagePickupMinutes: 25, averageDeliveryMinutes: 30, appointmentRequired: true, demoMetadata: true },
];
export const detentionPolicySeed: DetentionPolicy = { freeMinutes: 60, ratePerHour: 500, roundingPolicy: 'PRO_RATA', maxCharge: 4000, excludeCarrierLate: true, effectiveFrom: hour(0) };

export const formatTime = (timestamp: number) => new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(timestamp);
