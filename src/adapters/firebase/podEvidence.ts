import { localApi } from "../local/api";

export interface LivePodEvidence {
  readonly id: string;
  readonly shipmentId: string;
  readonly capturedBy: string;
  readonly recipientName: string;
  readonly deliveryNote?: string;
  readonly acknowledgement?: string;
  readonly signatureDataUrl?: string;
  readonly photoDataUrl?: string;
  readonly evidenceHash: string;
  readonly hashAlgorithm: "SHA-256";
  readonly otpVerified: boolean;
  readonly location: { readonly lat: number; readonly lng: number; readonly formattedAddress: string };
  readonly createdAt: string;
}

export const listLivePodEvidence = (shipmentId: string) => localApi<readonly LivePodEvidence[]>(`/shipments/${shipmentId}/pod`);
export type LivePodEvidenceInput = Omit<LivePodEvidence, "id" | "shipmentId" | "capturedBy" | "createdAt" | "evidenceHash" | "hashAlgorithm" | "otpVerified">;
export const saveLivePodEvidence = (shipmentId: string, input: LivePodEvidenceInput) => localApi<LivePodEvidence>(`/shipments/${shipmentId}/pod`, { method: "POST", body: JSON.stringify(input) });
export const requestLivePodOtp = (shipmentId: string) => localApi<{ readonly required: boolean; readonly expiresAt?: string }>(`/shipments/${shipmentId}/pod/otp/request`, { method: "POST", body: "{}" });
export const verifyLivePodOtp = (shipmentId: string, code: string) => localApi<{ readonly verified: true }>(`/shipments/${shipmentId}/pod/otp/verify`, { method: "POST", body: JSON.stringify({ code }) });
