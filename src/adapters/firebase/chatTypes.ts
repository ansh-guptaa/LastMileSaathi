import type { ProfileRole } from "../../domain/identity";

export type ChatMessageType = "text" | "shipment_update" | "image" | "system";

export interface ChatParticipant {
  readonly displayName: string;
  readonly role: ProfileRole;
}

export interface ChatLastMessage {
  readonly text: string;
  readonly senderId: string;
  readonly timestamp: Date;
}

export interface ChatRecord {
  readonly id: string;
  readonly participants: readonly string[];
  readonly participantRoles: Readonly<Record<string, ChatParticipant>>;
  readonly shipmentIds: readonly string[];
  readonly lastMessage?: ChatLastMessage;
  readonly unreadCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ChatMessageMetadata {
  readonly shipmentId: string;
  readonly status: string;
  readonly description: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly chatId: string;
  readonly senderId: string;
  readonly text: string;
  readonly timestamp: Date;
  readonly read: boolean;
  readonly shipmentRef?: string;
  readonly type: ChatMessageType;
  readonly metadata?: ChatMessageMetadata;
}

export interface ChatShipmentReference {
  readonly id: string;
  readonly awbNumber: string;
  readonly status: string;
}

export interface ChatContact {
  readonly uid: string;
  readonly displayName: string;
  readonly role: ProfileRole;
  readonly shipments: readonly ChatShipmentReference[];
  readonly chat?: ChatRecord;
}

export interface ChatStreamEvent {
  readonly kind: "chat_changed";
  readonly chatId: string;
}
