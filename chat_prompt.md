# 💬 LastMileSaathi — WhatsApp-Style Real-Time Chat System Prompt

> **CRITICAL INSTRUCTION: Build this feature in ONE complete pass. Do NOT submit partial implementations. After adding each file, immediately verify it compiles. At the end, do a full `npm run typecheck` and `npm run dev` to confirm zero errors. The chat system must be fully functional before you stop.**

---

## PART 0 — UNDERSTAND THE EXISTING ARCHITECTURE BEFORE WRITING ANY CODE

You MUST read and internalize these files first. Do NOT proceed until you understand every connection.

### How Roles & Users Work

| File | What It Contains |
|---|---|
| `src/domain/identity.ts` | Defines `ProfileRole`: `"SHIPPER"`, `"FLEET_OPERATOR"`, `"DRIVER"`, `"OPERATIONS_ADMIN"`. Maps to demo roles `"shipper"`, `"fleet"`, `"driver"`, `"operations"`. |
| `src/adapters/firebase/types.ts` | `UserProfile { uid, email, displayName, role, createdAt, updatedAt }` — stored in Firestore `users/{uid}` collection. |
| `src/adapters/firebase/AuthProvider.tsx` | Provides `useAuth()` hook returning `{ user, profile, status }`. The `user.uid` is the Firebase Auth UID. The `profile.role` is the Firestore role. This is your identity source. |
| `src/adapters/firebase/firebaseApp.ts` | Provides `firebaseInitialization()` → `{ services: { app, auth, db } }`. The `db` is the Firestore instance you will use. |

### How Shipments Connect the Three Roles

| File | What It Contains |
|---|---|
| `src/adapters/firebase/logisticsTypes.ts` | **THE KEY FILE.** Contains `ShipmentRecord` with: `shipperId` (uid of shipper), `assignment: { fleetOperatorId?, vehicleId?, driverId? }`. This is how shipper ↔ fleet ↔ driver are linked. |
| `src/adapters/firebase/shipments.ts` | CRUD + real-time subscriptions: `subscribeToShipperShipments(db, shipperId, ...)`, `subscribeToFleetShipments(db, fleetOperatorId, ...)`, `subscribeToDriverShipments(db, driverId, ...)`. These return `ShipmentRecord[]`. |

### The Connection Graph (THIS IS CRITICAL)

```
ShipmentRecord {
  shipperId: "uid-shipper-001"        ← The shipper who created this
  assignment: {
    fleetOperatorId: "uid-fleet-001"  ← The fleet operator handling this
    driverId: "uid-driver-001"        ← The driver carrying this
    vehicleId: "truck-01"             ← The truck
  }
}
```

**Who can chat with whom (derived from active shipments):**

1. **Shipper** (`profile.role === "SHIPPER"`, `user.uid === shipment.shipperId`):
   - Can chat with: every `fleetOperatorId` and every `driverId` from ALL shipments where `shipperId === myUid`
   - Contact list: Query all shipments where `shipperId === myUid`, extract unique `assignment.fleetOperatorId` and `assignment.driverId` values

2. **Fleet Operator** (`profile.role === "FLEET_OPERATOR"`, `user.uid === shipment.assignment.fleetOperatorId`):
   - Can chat with: every `shipperId` and every `driverId` from ALL shipments where `assignment.fleetOperatorId === myUid`
   - Also: every driver assigned to any of their vehicles (even without an active shipment)

3. **Driver** (`profile.role === "DRIVER"`, `user.uid === shipment.assignment.driverId`):
   - Can chat with: every `shipperId` and every `assignment.fleetOperatorId` from ALL shipments where `assignment.driverId === myUid`

**IMPORTANT: Chat history is PERMANENT.** Even after a shipment is delivered/cancelled, the chat thread remains accessible. Only the contact discovery changes (active shipments determine who appears in the contact list, but old conversations remain readable forever).

### Where to Add the Chat Tab

| File | What It Does |
|---|---|
| `src/app/navigation.ts` | Defines `Surface` type union and `surfaces` array. You must add `"chat"` to both. |
| `src/app/AppNavigation.tsx` | Renders the sidebar. The `allowed` object on line 61 maps each role to its visible surfaces. You must add `"chat"` to shipper, fleet, driver, and operations arrays. |

### Existing Patterns to Follow

- **Local API pattern**: All Firebase adapter files currently use `localApi()` from `src/adapters/local/api.ts` which hits `http://127.0.0.1:8788/v1/...`. For chat, you MUST use **direct Firestore** (`onSnapshot`, `addDoc`, `query`, `where`, `orderBy`) because chat needs true real-time — the 3-second polling pattern used by `shipments.ts` is too slow for messaging.
- **CSS**: All styles go in `src/styles.css`. Use existing CSS variables: `var(--surface)`, `var(--surface-raised)`, `var(--border)`, `var(--text)`, `var(--text-muted)`, `var(--accent)`, `var(--radius-sm)`, etc. Match the glassmorphism dark-mode aesthetic.
- **Components**: Use `ActionButton` from `@hackathon-os/product-ui`. Use Lucide icons.

---

## PART 1 — FIRESTORE DATA MODEL

### 1.1 Collections

```
chats/{chatId}
  - participants: string[]          // Array of exactly 2 UIDs, sorted alphabetically
  - participantRoles: {             // Role metadata for display
      [uid: string]: {
        displayName: string
        role: ProfileRole           // "SHIPPER" | "FLEET_OPERATOR" | "DRIVER"
      }
    }
  - shipmentIds: string[]           // All shipment IDs that connect these two users (append-only, never remove)
  - lastMessage: {                  // Denormalized for fast list rendering
      text: string
      senderId: string
      timestamp: Timestamp
    }
  - createdAt: Timestamp
  - updatedAt: Timestamp

chats/{chatId}/messages/{messageId}
  - senderId: string                // UID of sender
  - text: string                    // Message content
  - timestamp: Timestamp            // Server timestamp
  - read: boolean                   // Has the other participant read this?
  - shipmentRef?: string            // Optional: AWB or shipment ID this message is about
  - type: "text" | "shipment_update" | "image" | "system"
                                    // "system" for auto-generated messages like "Shipment LMS0000000001 picked up"
  - metadata?: {                    // For shipment_update type
      shipmentId: string
      status: string
      description: string
    }
```

### 1.2 Chat ID Generation

The chat ID must be **deterministic** for any two users so that both parties always find the same document:

```typescript
function getChatId(uid1: string, uid2: string): string {
  const sorted = [uid1, uid2].sort();
  return `${sorted[0]}_${sorted[1]}`;
}
```

### 1.3 Firestore Security Rules

Add these rules to the existing `firestore.rules`:

```
match /chats/{chatId} {
  allow read, write: if request.auth != null
    && request.auth.uid in resource.data.participants;
  allow create: if request.auth != null
    && request.auth.uid in request.resource.data.participants;

  match /messages/{messageId} {
    allow read: if request.auth != null
      && request.auth.uid in get(/databases/$(database)/documents/chats/$(chatId)).data.participants;
    allow create: if request.auth != null
      && request.auth.uid == request.resource.data.senderId
      && request.auth.uid in get(/databases/$(database)/documents/chats/$(chatId)).data.participants;
    allow update: if request.auth != null
      && request.auth.uid in get(/databases/$(database)/documents/chats/$(chatId)).data.participants
      && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["read"]);
  }
}
```

---

## PART 2 — FIREBASE ADAPTER LAYER

### 2.1 Create `src/adapters/firebase/chat.ts`

This file handles ALL Firestore chat operations. Use REAL Firestore operations (not localApi).

```typescript
// Required functions:

// 1. getOrCreateChat(db, myUid, otherUid, myProfile, otherProfile, shipmentId?)
//    → Returns chatId. Creates chat doc if it doesn't exist. Appends shipmentId to shipmentIds array if new.

// 2. sendMessage(db, chatId, senderId, text, type?, metadata?)
//    → Adds message to subcollection. Updates chat.lastMessage and chat.updatedAt.

// 3. subscribeToChats(db, uid, onUpdate, onError)
//    → Real-time listener on all chats where participants array-contains uid.
//    → Order by updatedAt desc. Returns Unsubscribe.

// 4. subscribeToMessages(db, chatId, onUpdate, onError)
//    → Real-time listener on chats/{chatId}/messages ordered by timestamp asc.
//    → Returns Unsubscribe.

// 5. markMessagesAsRead(db, chatId, recipientUid)
//    → Batch-update all unread messages where senderId !== recipientUid to read=true.

// 6. getUnreadCount(db, uid)
//    → Subscribe to all chats, count messages where read===false && senderId !== uid.
//    → Returns Unsubscribe + count callback.

// 7. sendSystemMessage(db, chatId, text, shipmentRef?, metadata?)
//    → Like sendMessage but type="system", senderId="system".
```

### 2.2 Create `src/adapters/firebase/chatTypes.ts`

```typescript
import type { Timestamp } from "firebase/firestore";
import type { ProfileRole } from "../../domain/identity";

export interface ChatParticipant {
  readonly displayName: string;
  readonly role: ProfileRole;
}

export interface ChatRecord {
  readonly id: string;
  readonly participants: readonly string[];
  readonly participantRoles: Readonly<Record<string, ChatParticipant>>;
  readonly shipmentIds: readonly string[];
  readonly lastMessage?: {
    readonly text: string;
    readonly senderId: string;
    readonly timestamp: Timestamp;
  };
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
}

export interface ChatMessage {
  readonly id: string;
  readonly senderId: string;
  readonly text: string;
  readonly timestamp: Timestamp;
  readonly read: boolean;
  readonly shipmentRef?: string;
  readonly type: "text" | "shipment_update" | "image" | "system";
  readonly metadata?: {
    readonly shipmentId: string;
    readonly status: string;
    readonly description: string;
  };
}
```

---

## PART 3 — CHAT CONTACT DISCOVERY

### 3.1 Create `src/features/chat/useChatContacts.ts`

This hook derives the contact list from active shipments:

```typescript
// Input: current user's uid and role
// Output: list of { uid, displayName, role, shipmentIds[] }

// Logic:
// 1. Subscribe to shipments relevant to this user (reuse existing subscription functions)
// 2. For SHIPPER: extract all unique (fleetOperatorId, driverId) from shipments where shipperId === myUid
// 3. For FLEET_OPERATOR: extract all unique (shipperId, driverId) from shipments where assignment.fleetOperatorId === myUid
// 4. For DRIVER: extract all unique (shipperId, assignment.fleetOperatorId) from shipments where assignment.driverId === myUid
// 5. For each unique UID, fetch their UserProfile from Firestore users/{uid} for displayName
// 6. Group shipmentIds per contact
// 7. Return contacts sorted by most recent shipment
```

### 3.2 Contact Resolution

- Use the existing `getUserProfile()` from `src/adapters/firebase/profiles.ts` (or `src/adapters/local/profiles.ts`) to resolve UIDs to display names.
- Cache profiles in a React `useRef` Map to avoid re-fetching.
- Show role badge next to each contact: 🚛 Fleet Operator | 📦 Shipper | 🚗 Driver

---

## PART 4 — UI COMPONENTS

### 4.1 Navigation Update

**File: `src/app/navigation.ts`**
- Add `"chat"` to the `Surface` type union
- Add `{ id: "chat", label: "Chat" }` to the `surfaces` array

**File: `src/app/AppNavigation.tsx`**
- Add `"chat"` to `allowed.shipper`, `allowed.fleet`, `allowed.driver`, `allowed.operations`
- Add icon: `import { MessageCircle } from "lucide-react"` → `chat: <MessageCircle size={17} />`
- Add unread badge (red dot) next to "Chat" label when unread count > 0

### 4.2 Create `src/features/chat/ChatScreen.tsx` (Main Chat Page)

Layout: Two-panel WhatsApp-style layout.

```
┌─────────────────────────────────────────────────┐
│  💬 Messages                          🔍 Search │  ← Header
├──────────────┬──────────────────────────────────┤
│              │                                  │
│  Contact 1   │   Chat header (name + role)      │
│  Contact 2 ● │   ─────────────────────────────  │
│  Contact 3   │                                  │
│  Contact 4   │   Message bubble (them)          │
│              │          Message bubble (me) ──► │
│              │   Message bubble (them)          │
│              │          Message bubble (me) ──► │
│              │   ── System message ──           │
│              │          Message bubble (me) ──► │
│              │                                  │
│              │   ─────────────────────────────  │
│              │   [Type a message...] [Send ➤]   │
├──────────────┴──────────────────────────────────┤
```

**Left Panel — Contact List (`ChatContactList.tsx`):**
- Show all contacts derived from `useChatContacts`
- Each contact shows: avatar (initials), displayName, role badge, last message preview (truncated), timestamp, unread count badge
- Search/filter contacts by name
- Active contact highlighted
- Sorted by most recent message (if chat exists) then by contact name
- Show "No conversations yet" empty state when no contacts

**Right Panel — Message Thread (`ChatThread.tsx`):**
- Header: Contact name, role badge, "View shipments" button showing shared shipments
- Message list: Scrollable, auto-scroll to bottom on new messages
- Message bubbles:
  - Sent messages (my messages): right-aligned, accent background color
  - Received messages: left-aligned, surface-raised background
  - System messages: centered, muted, italic (e.g., "Shipment LMS0000000001 picked up")
  - Each bubble shows: text, timestamp (HH:MM), read receipt (✓✓ blue if read)
- Message input: Text input + Send button (Enter to send)
- "Shipment context" chip: Optional — user can attach a shipment reference to the message
- Date separators between messages from different days ("Today", "Yesterday", "Aug 23, 2026")
- Typing indicator (optional, nice-to-have)
- Empty state: "Select a contact to start chatting" when no contact is selected

### 4.3 Create `src/features/chat/components/MessageBubble.tsx`

- Render a single message bubble
- Variants: text (normal), system (centered, gray), shipment_update (with shipment card embed)
- Show timestamp in bottom-right of bubble
- Show read status (✓ sent, ✓✓ read) for sent messages
- Animate entry with a subtle slide-up

### 4.4 Create `src/features/chat/components/ChatContactCard.tsx`

- Avatar with initials and role-colored ring (shipper=blue, fleet=green, driver=orange)
- Name + role label
- Last message preview (max 1 line, truncated)
- Timestamp of last message (relative: "2m ago", "1h ago", "Yesterday")
- Unread count badge (red circle with number)

### 4.5 Unread Badge in Sidebar

In `AppNavigation.tsx`, the "Chat" nav item should show a red badge with total unread count:
```tsx
{id === "chat" && unreadCount > 0 && <span className="chat-unread-badge">{unreadCount}</span>}
```

---

## PART 5 — AUTOMATIC SYSTEM MESSAGES

When shipment status changes, automatically send a system message to all relevant chat threads:

### 5.1 Hook into Tracking Updates

In the existing tracking update flow (when driver/fleet updates shipment status), after writing the tracking event, also:

1. Find all chat threads connected to this shipment
2. Send a system message to each: "📦 Shipment {awbNumber} — {status description}"

### 5.2 Status → Message Mapping

```typescript
const statusMessages: Record<string, string> = {
  manifested: "Shipment has been manifested and is awaiting pickup",
  pickup_scheduled: "Pickup has been scheduled",
  pickup_confirmed: "Pickup time has been confirmed",
  picked_up: "Package has been picked up by the driver",
  in_transit: "Package is in transit",
  out_for_delivery: "Package is out for delivery",
  delivered: "Package has been delivered successfully ✅",
  exception: "⚠️ An exception has been reported for this shipment",
  cancelled: "Shipment has been cancelled",
};
```

---

## PART 6 — CSS STYLES

Add to `src/styles.css`. Match the existing glassmorphism dark-mode design:

```css
/* Chat Layout */
.chat-layout { display: grid; grid-template-columns: 320px 1fr; height: calc(100vh - 80px); }
.chat-contact-list { border-right: 1px solid var(--border); overflow-y: auto; }
.chat-thread { display: flex; flex-direction: column; height: 100%; }

/* Contact Card */
.chat-contact { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: background var(--transition-fast); }
.chat-contact:hover { background: var(--surface-raised); }
.chat-contact.active { background: var(--accent-soft); border-left: 3px solid var(--accent); }
.chat-avatar { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 14px; color: white; flex-shrink: 0; }
.chat-avatar--shipper { background: #3b82f6; }
.chat-avatar--fleet { background: #22c55e; }
.chat-avatar--driver { background: #f59e0b; }
.chat-contact-info { flex: 1; min-width: 0; display: grid; gap: 2px; }
.chat-contact-name { font-weight: 600; font-size: 14px; }
.chat-contact-preview { color: var(--text-muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat-contact-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
.chat-contact-time { color: var(--text-muted); font-size: 11px; }
.chat-unread-badge { background: var(--danger); color: white; font-size: 10px; font-weight: 700; min-width: 18px; height: 18px; border-radius: 99px; display: grid; place-items: center; padding: 0 5px; }

/* Message Thread */
.chat-thread-header { display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--border); }
.chat-messages { flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 8px; }
.chat-input-bar { display: flex; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--border); background: var(--surface); }
.chat-input-bar input { flex: 1; }
.chat-input-bar button { flex-shrink: 0; }

/* Message Bubbles */
.message-bubble { max-width: 65%; padding: 10px 14px; border-radius: 16px; font-size: 14px; line-height: 1.45; position: relative; animation: message-in 0.2s ease-out; }
.message-sent { align-self: flex-end; background: var(--accent); color: white; border-bottom-right-radius: 4px; }
.message-received { align-self: flex-start; background: var(--surface-raised); border: 1px solid var(--border); border-bottom-left-radius: 4px; }
.message-system { align-self: center; background: var(--surface-muted); color: var(--text-muted); font-size: 12px; font-style: italic; border-radius: 99px; padding: 6px 16px; max-width: 80%; text-align: center; }
.message-time { font-size: 10px; opacity: 0.7; margin-top: 4px; text-align: right; }
.message-read-receipt { font-size: 11px; margin-left: 4px; }
.date-separator { text-align: center; color: var(--text-muted); font-size: 11px; padding: 8px 0; }
.date-separator span { background: var(--surface-muted); padding: 4px 12px; border-radius: 99px; }

@keyframes message-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Role Badge */
.role-badge { font-size: 10px; font-weight: 600; padding: 2px 8px; border-radius: 99px; text-transform: uppercase; letter-spacing: 0.5px; }
.role-badge--shipper { background: rgba(59, 130, 246, 0.15); color: #60a5fa; }
.role-badge--fleet { background: rgba(34, 197, 94, 0.15); color: #4ade80; }
.role-badge--driver { background: rgba(245, 158, 11, 0.15); color: #fbbf24; }

/* Chat Search */
.chat-search { padding: 12px 16px; border-bottom: 1px solid var(--border); }
.chat-search input { width: 100%; }

/* Empty States */
.chat-empty { display: grid; place-items: center; height: 100%; color: var(--text-muted); text-align: center; }
```

---

## PART 7 — WIRE INTO MAIN APP

### 7.1 Add Route to App Shell

In the main app component that switches on `scenario.surface`, add:

```tsx
case "chat":
  return <ChatScreen scenario={scenario} />;
```

### 7.2 File Structure

```
src/features/chat/
├── ChatScreen.tsx              ← Main two-panel layout
├── useChatContacts.ts          ← Hook to derive contacts from shipments
├── components/
│   ├── ChatContactList.tsx     ← Left panel contact list
│   ├── ChatContactCard.tsx     ← Individual contact card
│   ├── ChatThread.tsx          ← Right panel message thread
│   ├── MessageBubble.tsx       ← Individual message bubble
│   └── MessageInput.tsx        ← Input bar with send button
src/adapters/firebase/
├── chat.ts                     ← Firestore chat CRUD + listeners
├── chatTypes.ts                ← Chat type definitions
```

---

## PART 8 — VERIFICATION CHECKLIST

After implementing everything, verify ALL of these work:

1. ✅ `npm run typecheck` passes with zero errors
2. ✅ `npm run dev` starts without crashes
3. ✅ "Chat" tab appears in sidebar for Shipper, Fleet, Driver, and Operations roles
4. ✅ Contact list shows only users connected through active shipments
5. ✅ Clicking a contact opens the chat thread
6. ✅ Sending a message appears instantly in the sender's view
7. ✅ Messages appear in real-time for the recipient (test with two browser tabs)
8. ✅ Unread badge shows correct count in sidebar
9. ✅ Chat history persists after page refresh
10. ✅ Old conversations (from delivered shipments) remain readable
11. ✅ System messages appear when shipment status changes
12. ✅ Message timestamps and read receipts display correctly
13. ✅ Search/filter in contact list works
14. ✅ Empty states render properly when no contacts or no messages exist
15. ✅ UI matches the existing glassmorphism dark-mode design
16. ✅ No console errors, no TypeScript errors, no runtime crashes

---

## IMPLEMENTATION ORDER (DO NOT DEVIATE)

1. `src/adapters/firebase/chatTypes.ts` — types first
2. `src/adapters/firebase/chat.ts` — Firestore operations
3. `src/app/navigation.ts` — add "chat" surface
4. `src/app/AppNavigation.tsx` — add "chat" to allowed surfaces + icon + unread badge
5. `src/features/chat/useChatContacts.ts` — contact discovery hook
6. `src/features/chat/components/MessageBubble.tsx` — individual bubble
7. `src/features/chat/components/ChatContactCard.tsx` — contact card
8. `src/features/chat/components/MessageInput.tsx` — input bar
9. `src/features/chat/components/ChatThread.tsx` — message thread panel
10. `src/features/chat/components/ChatContactList.tsx` — contact list panel
11. `src/features/chat/ChatScreen.tsx` — main two-panel layout
12. Wire `ChatScreen` into the main app switch statement
13. Add all CSS to `src/styles.css`
14. Run `npm run typecheck` and fix any errors
15. Run `npm run dev` and verify visually

**DO THIS ALL IN ONE PASS. DO NOT STOP MIDWAY. VERIFY AFTER COMPLETION.**
