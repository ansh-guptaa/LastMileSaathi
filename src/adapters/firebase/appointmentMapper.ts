import type { FacilityAppointment } from "../../domain/facility";
import type { WarehouseAppointmentRecord } from "./logisticsTypes";

const millis = (value: { toMillis(): number } | undefined) => value?.toMillis() ?? Date.now();

export const warehouseAppointmentToFacilityAppointment = (record: WarehouseAppointmentRecord): FacilityAppointment => ({
  ...record,
  shipmentIds: [record.shipmentId],
  createdAt: millis(record.createdAt),
  updatedAt: millis(record.updatedAt),
});
