import crypto from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { z } from "zod";

const port = Number(process.env.API_PORT ?? 8788);
const projectId = process.env.FIREBASE_PROJECT_ID ?? "lastmilesaathi-d2ed6";
const databaseUrl = process.env.DATABASE_URL ?? "postgresql://lastmilesaathi:local-development-only@127.0.0.1:5432/lastmilesaathi";
const pool = new Pool({ connectionString: databaseUrl });
const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
  { timeoutDuration: 5_000, cooldownDuration: 30_000, cacheMaxAge: 60 * 60_000 },
);
const roles = ["SHIPPER", "FLEET_OPERATOR", "DRIVER"] as const;
type Role = (typeof roles)[number] | "OPERATIONS_ADMIN";
type Identity = { readonly id: string; readonly email: string; };
type AuthedRequest = Request & { identity?: Identity };

const json = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const now = () => new Date().toISOString();
const recordSchema = z.record(z.string(), z.unknown());
const shipmentStatuses = ["draft", "manifested", "pickup_scheduled", "pickup_confirmed", "picked_up", "in_transit", "at_hub", "out_for_delivery", "delivered", "cancelled", "rto", "exception"] as const;
const trackingEventSchema = z.object({
  status: z.enum(shipmentStatuses),
  description: z.string().trim().min(1).max(500),
  location: z.object({ lat: z.number().finite(), lng: z.number().finite(), formattedAddress: z.string().trim().min(1).max(300) }),
  photoUrl: z.string().url().optional(),
  signatureUrl: z.string().url().optional(),
});
const trackingTransitions: Readonly<Record<(typeof shipmentStatuses)[number], readonly (typeof shipmentStatuses)[number][]>> = {
  draft: ["manifested", "cancelled"],
  manifested: ["pickup_scheduled", "cancelled"],
  pickup_scheduled: ["pickup_confirmed", "cancelled"],
  pickup_confirmed: ["picked_up", "exception", "cancelled"],
  picked_up: ["in_transit", "at_hub", "exception"],
  in_transit: ["at_hub", "out_for_delivery", "exception"],
  at_hub: ["out_for_delivery", "exception"],
  out_for_delivery: ["delivered", "rto", "exception"],
  delivered: [], cancelled: [], rto: [],
  exception: ["in_transit", "out_for_delivery", "rto", "cancelled"],
};
const systemStatusMessages: Partial<Record<(typeof shipmentStatuses)[number], string>> = {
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
const negotiationResponseSchema = z.object({
  status: z.enum(["pending", "accepted", "counter_proposed", "rejected"]),
  counterValue: z.union([z.string().max(160), z.number().finite()]).optional(),
  message: z.string().trim().max(500).optional(),
});
const chatMessageSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  type: z.enum(["text", "shipment_update", "image"]).default("text"),
  shipmentRef: z.string().trim().max(160).optional(),
  metadata: z.object({ shipmentId: z.string().uuid(), status: z.string().max(80), description: z.string().max(500) }).optional(),
});
const systemMessageSchema = chatMessageSchema.omit({ type: true });
const parameter = (value: string | string[]) => Array.isArray(value) ? value[0] : value;

async function migrate() {
  const migrationLock = await pool.connect();
  await migrationLock.query("SELECT pg_advisory_lock(734662901)");
  try {
  const schema = await fs.readFile(path.join(process.cwd(), "server", "schema.sql"), "utf8");
  await migrationLock.query(schema);
  // Older local builds could persist display IDs such as "truck-05" directly
  // on a run. Normalize those records once so every run points at a durable
  // vehicles row without deleting the user's shipment history.
  const orphanRuns = await pool.query(`SELECT r.* FROM truck_runs r LEFT JOIN vehicles v ON v.id::text = r.vehicle_id
    WHERE v.id IS NULL AND r.vehicle_id IS NOT NULL`);
  for (const run of orphanRuns.rows) {
    const linkedShipments = await pool.query("SELECT data FROM shipments WHERE id = ANY($1::uuid[])", [run.shipment_ids]);
    const totalWeightKg = linkedShipments.rows.reduce((sum, row) => { const cargo = json(json(row.data).package); return sum + Number(cargo.weightKg ?? 0) * Number(cargo.quantity ?? 1); }, 0);
    const totalVolumeM3 = linkedShipments.rows.reduce((sum, row) => { const cargo = json(json(row.data).package); return sum + Number(cargo.lengthCm ?? 0) * Number(cargo.widthCm ?? 0) * Number(cargo.heightCm ?? 0) * Number(cargo.quantity ?? 1) / 1_000_000; }, 0);
    const vehicleId = crypto.randomUUID(); const registration = String(run.vehicle_id).toUpperCase();
    const vehicleData = { registration, type: "closed-container", make: "Migrated fleet vehicle", capacity: { weightKg: Math.max(1_000, Math.ceil(totalWeightKg * 1.2)), volumeM3: Math.max(4, Math.ceil(totalVolumeM3 * 1.2)) }, status: run.status === "active" ? "on_trip" : "available", driverId: run.driver_id ?? undefined, migration: { sourceVehicleId: run.vehicle_id, migratedAt: now() } };
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO vehicles (id,owner_id,driver_id,status,data) VALUES ($1,$2,$3,$4,$5)", [vehicleId, run.fleet_operator_id, run.driver_id, vehicleData.status, vehicleData]);
      await client.query("UPDATE truck_runs SET vehicle_id = $2, data = data || jsonb_build_object('vehicleId',$2::text) WHERE id = $1", [run.id, vehicleId]);
      await client.query("UPDATE shipments SET data = data || jsonb_build_object('assignment',COALESCE(data->'assignment','{}'::jsonb) || jsonb_build_object('vehicleId',$2::text)), updated_at = NOW() WHERE id = ANY($1::uuid[])", [run.shipment_ids, vehicleId]);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  }
  // Preserve relationships created before chat was introduced. This is
  // idempotent and creates conversation shells only; it never invents messages.
  const existing = await pool.query("SELECT id, shipper_id, fleet_operator_id, driver_id FROM shipments");
  for (const row of existing.rows) {
    const participants = [row.shipper_id, row.fleet_operator_id, row.driver_id].filter((value): value is string => typeof value === "string");
    for (let first = 0; first < participants.length; first += 1) for (let second = first + 1; second < participants.length; second += 1) {
      const sorted = [participants[first], participants[second]].sort();
      await pool.query(`INSERT INTO chats (id, participant_a, participant_b, shipment_ids) VALUES ($1, $2, $3, ARRAY[$4]::uuid[])
        ON CONFLICT (id) DO UPDATE SET shipment_ids = ARRAY(SELECT DISTINCT UNNEST(chats.shipment_ids || EXCLUDED.shipment_ids))`, [chatIdFor(sorted[0], sorted[1]), sorted[0], sorted[1], row.id]);
    }
  }
  } finally {
    await migrationLock.query("SELECT pg_advisory_unlock(734662901)");
    migrationLock.release();
  }
}

async function authenticate(request: AuthedRequest, response: Response, next: NextFunction) {
  const bearer = request.header("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!bearer) { response.status(401).json({ error: "Authentication required." }); return; }
  try {
    const verified = await jwtVerify(bearer, firebaseKeys, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    if (!verified.payload.sub || typeof verified.payload.email !== "string") throw new Error("Token has no usable identity.");
    request.identity = { id: verified.payload.sub, email: verified.payload.email };
    next();
  } catch {
    response.status(401).json({ error: "Your Firebase session is invalid or expired. Sign in again." });
  }
}

async function userFor(identity: Identity) {
  return pool.query<{ id: string; email: string; display_name: string; role: Role; created_at: Date; updated_at: Date }>("SELECT * FROM users WHERE id = $1", [identity.id]);
}
function profile(row: QueryResultRow) { return { uid: row.id, email: row.email, displayName: row.display_name, role: row.role, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() }; }
async function requireUser(request: AuthedRequest, response: Response) {
  const result = await userFor(request.identity!);
  if (!result.rowCount) { response.status(409).json({ error: "Account profile setup is required." }); return undefined; }
  return result.rows[0];
}
function shipment(row: QueryResultRow) { const data = json(row.data); return { ...data, id: row.id, awbNumber: row.awb_number, shipperId: row.shipper_id, status: row.status, assignment: { ...(data.assignment as object), fleetOperatorId: row.fleet_operator_id ?? undefined, driverId: row.driver_id ?? undefined }, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() }; }
async function canAccessShipment(user: QueryResultRow, shipmentId: string) {
  const found = await pool.query("SELECT * FROM shipments WHERE id = $1", [shipmentId]);
  const row = found.rows[0];
  if (!row) return undefined;
  if (user.role === "OPERATIONS_ADMIN" || row.shipper_id === user.id || row.fleet_operator_id === user.id || row.driver_id === user.id) return row;
  // A manifested shipment is an open marketplace listing. Fleet operators need
  // read access to inspect it and submit a bid before it is assigned to one.
  if (user.role === "FLEET_OPERATOR" && !row.fleet_operator_id && row.status === "manifested") return row;
  // Once the shipper accepts a price, the winning fleet must retain access in
  // order to assign its truck and driver. Other fleets cannot inspect it.
  if (user.role === "FLEET_OPERATOR" && !row.fleet_operator_id && row.status === "pickup_scheduled") {
    const winner = await pool.query("SELECT 1 FROM negotiations WHERE shipment_id = $1 AND data->>'type' = 'price' AND data->>'initiatedBy' = $2 AND data->>'status' = 'accepted' LIMIT 1", [shipmentId, user.id]);
    if (winner.rowCount) return row;
  }
  return undefined;
}
function id() { return crypto.randomUUID(); }
const isUuid = (value: string) => z.string().uuid().safeParse(value).success;
const chatIdFor = (first: string, second: string) => [first, second].sort().join("_");
const chatStreams = new Map<string, Set<Response>>();
const logisticsStreams = new Set<Response>();
type LogisticsEventKind = "facilities_changed" | "appointments_changed" | "shipments_changed" | "vehicles_changed" | "runs_changed" | "load_plans_changed" | "dispatch_plans_changed" | "opportunities_changed" | "impact_changed" | "notifications_changed" | "rates_changed" | "commercial_changed";
const emitLogisticsChange = (kind: LogisticsEventKind, entityId?: string) => {
  const frame = `data: ${JSON.stringify({ kind, entityId, at: now() })}\n\n`;
  // A client may close an SSE connection between registration and a mutation.
  // Notifications are best-effort; a stale stream must never fail the write
  // transaction that triggered it.
  logisticsStreams.forEach((stream) => {
    if (stream.destroyed || stream.writableEnded) {
      logisticsStreams.delete(stream);
      return;
    }
    try { stream.write(frame); }
    catch { logisticsStreams.delete(stream); }
  });
};
async function startDatabaseEventListener() {
  const client = await pool.connect();
  await client.query("LISTEN lms_events");
  client.on("notification", (message) => {
    if (!message.payload) return;
    try { const event = JSON.parse(message.payload) as { kind?: LogisticsEventKind; entityId?: string }; if (event.kind) emitLogisticsChange(event.kind, event.entityId); }
    catch { /* ignore invalid external notifications */ }
  });
  client.on("error", (error) => console.error("PostgreSQL event listener failed", error));
}
const emitChatChange = (userIds: readonly string[], chatId: string) => {
  const frame = `data: ${JSON.stringify({ kind: "chat_changed", chatId })}\n\n`;
  new Set(userIds).forEach((userId) => chatStreams.get(userId)?.forEach((stream) => stream.write(frame)));
};
const chatRow = (row: QueryResultRow, userId: string) => ({
  id: row.id,
  participants: [row.participant_a, row.participant_b],
  participantRoles: {
    [row.participant_a]: { displayName: row.a_display_name, role: row.a_role },
    [row.participant_b]: { displayName: row.b_display_name, role: row.b_role },
  },
  shipmentIds: row.shipment_ids,
  lastMessage: row.last_message ?? undefined,
  unreadCount: Number(row.unread_count ?? 0),
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
  currentUserId: userId,
});
const messageRow = (row: QueryResultRow) => ({
  id: row.id,
  chatId: row.chat_id,
  senderId: row.sender_id,
  text: row.text,
  timestamp: row.created_at.toISOString(),
  read: row.read,
  shipmentRef: row.shipment_ref ?? undefined,
  type: row.type,
  metadata: json(row.data).metadata,
});
async function chatsForUser(userId: string) {
  return pool.query(`SELECT c.*, ua.display_name AS a_display_name, ua.role AS a_role, ub.display_name AS b_display_name, ub.role AS b_role,
    (SELECT COUNT(*)::int FROM chat_messages m WHERE m.chat_id = c.id AND m.read = false AND m.sender_id <> $1 AND m.sender_id <> 'system') AS unread_count
    FROM chats c JOIN users ua ON ua.id = c.participant_a JOIN users ub ON ub.id = c.participant_b
    WHERE c.participant_a = $1 OR c.participant_b = $1 ORDER BY c.updated_at DESC`, [userId]);
}
async function shipmentConnections(firstUid: string, secondUid: string, operations = false) {
  if (operations) return pool.query("SELECT id, awb_number, status, updated_at FROM shipments WHERE shipper_id = $1 OR fleet_operator_id = $1 OR driver_id = $1 ORDER BY updated_at DESC", [secondUid]);
  return pool.query(`SELECT id, awb_number, status, updated_at FROM shipments
    WHERE (shipper_id = $1 OR fleet_operator_id = $1 OR driver_id = $1)
      AND (shipper_id = $2 OR fleet_operator_id = $2 OR driver_id = $2)
    ORDER BY updated_at DESC`, [firstUid, secondUid]);
}
async function insertSystemMessagesForShipment(client: PoolClient, shipmentRow: QueryResultRow, status: string, description: string) {
  const participants = [shipmentRow.shipper_id, shipmentRow.fleet_operator_id, shipmentRow.driver_id].filter((value): value is string => typeof value === "string");
  const pairs: [string, string][] = [];
  for (let first = 0; first < participants.length; first += 1) for (let second = first + 1; second < participants.length; second += 1) pairs.push([participants[first], participants[second]]);
  const changed: { readonly chatId: string; readonly users: readonly string[] }[] = [];
  for (const [first, second] of pairs) {
    const sorted = [first, second].sort(); const chatId = chatIdFor(first, second); const messageId = id();
    await client.query(`INSERT INTO chats (id, participant_a, participant_b, shipment_ids) VALUES ($1, $2, $3, ARRAY[$4]::uuid[])
      ON CONFLICT (id) DO UPDATE SET shipment_ids = ARRAY(SELECT DISTINCT UNNEST(chats.shipment_ids || EXCLUDED.shipment_ids))`, [chatId, sorted[0], sorted[1], shipmentRow.id]);
    const created = await client.query("INSERT INTO chat_messages (id, chat_id, sender_id, text, type, shipment_ref, data) VALUES ($1, $2, 'system', $3, 'system', $4, $5) RETURNING created_at", [messageId, chatId, `📦 Shipment ${shipmentRow.awb_number} — ${description}`, shipmentRow.awb_number, { metadata: { shipmentId: shipmentRow.id, status, description } }]);
    const timestamp = created.rows[0].created_at.toISOString();
    await client.query("UPDATE chats SET last_message = $2, updated_at = $3 WHERE id = $1", [chatId, { text: `Shipment ${shipmentRow.awb_number} — ${description}`, senderId: "system", timestamp }, created.rows[0].created_at]);
    changed.push({ chatId, users: sorted });
  }
  return changed;
}

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? ["http://localhost:5173"], credentials: false }));
app.use(express.json({ limit: "2mb" }));
app.get("/health", async (_request, response) => { await pool.query("SELECT 1"); response.json({ status: "ok", database: "postgresql", time: now() }); });
app.get("/public/track/:awbNumber", async (request, response) => {
  const awbNumber = parameter(request.params.awbNumber).trim().toUpperCase();
  if (!/^LMS\d{10}$/.test(awbNumber)) { response.status(400).json({ error: "Enter a valid LastMileSaathi AWB number." }); return; }
  const shipmentResult = await pool.query("SELECT * FROM shipments WHERE awb_number = $1", [awbNumber]);
  if (!shipmentResult.rowCount) { response.status(404).json({ error: "Tracking number not found." }); return; }
  const shipmentRow = shipmentResult.rows[0]; const data = json(shipmentRow.data);
  const address = (value: unknown) => { const source = json(value); return { line1: source.line1, line2: source.line2, landmark: source.landmark, city: source.city, state: source.state, pincode: source.pincode, country: source.country, lat: source.lat, lng: source.lng, formattedAddress: source.formattedAddress }; };
  const events = await pool.query("SELECT * FROM tracking_events WHERE shipment_id = $1 ORDER BY created_at ASC", [shipmentRow.id]);
  response.json({ awbNumber: shipmentRow.awb_number, status: shipmentRow.status, pickup: address(data.pickup), delivery: address(data.delivery), timing: json(data.timing), events: events.rows.map((row) => { const event = json(row.data); return { id: row.id, timestamp: row.created_at.toISOString(), status: event.status, description: event.description, location: json(event.location) }; }) });
});
app.use("/v1", authenticate);

app.get("/v1/events", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  response.setHeader("Content-Type", "text/event-stream");
  response.setHeader("Cache-Control", "no-cache, no-transform");
  response.setHeader("Connection", "keep-alive");
  response.flushHeaders();
  logisticsStreams.add(response);
  response.write(`data: ${JSON.stringify({ kind: "connected", at: now() })}\n\n`);
  const heartbeat = setInterval(() => response.write(": heartbeat\n\n"), 20_000);
  request.on("close", () => { clearInterval(heartbeat); logisticsStreams.delete(response); });
});

app.get("/v1/me", async (request: AuthedRequest, response) => {
  const result = await userFor(request.identity!);
  if (!result.rowCount) { response.status(404).json({ error: "Profile not found." }); return; }
  response.json(profile(result.rows[0]));
});
app.post("/v1/me/bootstrap", async (request: AuthedRequest, response) => {
  const input = z.object({ displayName: z.string().trim().min(1).max(120), role: z.enum(roles) }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "A display name and a valid account type are required." }); return; }
  const existing = await userFor(request.identity!);
  if (existing.rowCount) { response.json(profile(existing.rows[0])); return; }
  const created = await pool.query("INSERT INTO users (id, email, display_name, role) VALUES ($1, $2, $3, $4) RETURNING *", [request.identity!.id, request.identity!.email, input.data.displayName, input.data.role]);
  response.status(201).json(profile(created.rows[0]));
});
app.patch("/v1/me", async (request: AuthedRequest, response) => {
  const input = z.object({ displayName: z.string().trim().min(1).max(120) }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "Enter a display name of up to 120 characters." }); return; }
  const updated = await pool.query("UPDATE users SET display_name = $2, updated_at = NOW() WHERE id = $1 RETURNING *", [request.identity!.id, input.data.displayName]);
  if (!updated.rowCount) { response.status(404).json({ error: "Profile not found." }); return; }
  response.json(profile(updated.rows[0]));
});
const workspaceProfileSchema = z.object({
  shipper: z.record(z.string(), z.string().max(2_000)).default({}),
  fleet: z.record(z.string(), z.string().max(2_000)).default({}),
  driver: z.record(z.string(), z.string().max(2_000)).default({}),
  operations: z.record(z.string(), z.string().max(2_000)).default({}),
});
app.get("/v1/me/workspace-profile", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  response.json({ data: workspaceProfileSchema.parse(json(user.profile_data)) });
});
app.put("/v1/me/workspace-profile", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const input = z.object({ data: workspaceProfileSchema }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "Profile fields must be valid text values." }); return; }
  await pool.query("UPDATE users SET profile_data = $2, updated_at = NOW() WHERE id = $1", [user.id, input.data.data]);
  response.json({ data: input.data.data });
});

app.post("/v1/locations/resolve", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const input = z.object({
    stateCode: z.string().trim().min(1).max(12), stateName: z.string().trim().min(1).max(120),
    districtCode: z.string().trim().min(1).max(12), districtName: z.string().trim().min(1).max(120),
    subdistrictCode: z.string().trim().min(1).max(12), subdistrictName: z.string().trim().min(1).max(160),
  }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "Select a state, district, and subdistrict." }); return; }
  const key = `in-admin:${input.data.stateCode}:${input.data.districtCode}:${input.data.subdistrictCode}`;
  const cached = await pool.query("SELECT data FROM geocoded_locations WHERE id = $1", [key]);
  if (cached.rowCount) { response.json(cached.rows[0].data); return; }

  const query = `${input.data.subdistrictName}, ${input.data.districtName}, ${input.data.stateName}, India`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query); url.searchParams.set("format", "jsonv2"); url.searchParams.set("countrycodes", "in"); url.searchParams.set("addressdetails", "1"); url.searchParams.set("limit", "1");
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const geocoded = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json", "Accept-Language": "en-IN,en;q=0.9", "User-Agent": "LastMileSaathi/0.1 local logistics application" } });
    if (!geocoded.ok) { response.status(502).json({ error: "The selected subdistrict could not be located right now. Try again shortly." }); return; }
    const results = await geocoded.json() as readonly { lat?: string; lon?: string; display_name?: string; address?: Record<string, string> }[];
    const match = results[0]; const lat = Number(match?.lat); const lng = Number(match?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { response.status(422).json({ error: "No map coordinate was found for the selected subdistrict." }); return; }
    const address = match.address ?? {};
    const location = {
      id: key, name: `${input.data.subdistrictName}, ${input.data.districtName}, ${input.data.stateName}`, km: 0, lat, lng,
      address: { line1: input.data.subdistrictName, city: input.data.districtName, state: input.data.stateName, pincode: address.postcode ?? "", country: "IN", lat, lng, formattedAddress: match.display_name ?? query, placeId: key },
      administrativeCodes: { state: input.data.stateCode, district: input.data.districtCode, subdistrict: input.data.subdistrictCode },
    };
    await pool.query("INSERT INTO geocoded_locations (id,data) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data,updated_at=NOW()", [key, location]);
    response.json(location);
  } catch (reason) {
    response.status(503).json({ error: reason instanceof Error && reason.name === "AbortError" ? "Location lookup timed out. Check the internet connection and try again." : "Location lookup is temporarily unavailable." });
  } finally { clearTimeout(timeout); }
});

app.get("/v1/chat/stream", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  response.status(200); response.setHeader("Content-Type", "text/event-stream"); response.setHeader("Cache-Control", "no-cache, no-transform"); response.setHeader("Connection", "keep-alive"); response.flushHeaders();
  const streams = chatStreams.get(user.id) ?? new Set<Response>(); streams.add(response); chatStreams.set(user.id, streams);
  response.write(`data: ${JSON.stringify({ kind: "chat_changed", chatId: "" })}\n\n`);
  const heartbeat = setInterval(() => response.write(": keep-alive\n\n"), 20_000);
  request.on("close", () => { clearInterval(heartbeat); streams.delete(response); if (!streams.size) chatStreams.delete(user.id); });
});

app.get("/v1/chats", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const result = await chatsForUser(user.id); response.json(result.rows.map((row) => chatRow(row, user.id)));
});

app.get("/v1/chat/contacts", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const terminal = ["delivered", "cancelled", "rto"];
  const conditions = user.role === "OPERATIONS_ADMIN" ? "status <> ALL($1::text[])" : user.role === "SHIPPER" ? "shipper_id = $1 AND status <> ALL($2::text[])" : user.role === "FLEET_OPERATOR" ? "fleet_operator_id = $1 AND status <> ALL($2::text[])" : "driver_id = $1 AND status <> ALL($2::text[])";
  const shipmentResult = await pool.query(`SELECT id, awb_number, status, shipper_id, fleet_operator_id, driver_id, updated_at FROM shipments WHERE ${conditions} ORDER BY updated_at DESC`, user.role === "OPERATIONS_ADMIN" ? [terminal] : [user.id, terminal]);
  const contactShipments = new Map<string, Map<string, { id: string; awbNumber: string; status: string }>>();
  const add = (uid: unknown, shipment?: QueryResultRow) => { if (typeof uid !== "string" || uid === user.id) return; const items = contactShipments.get(uid) ?? new Map(); if (shipment) items.set(shipment.id, { id: shipment.id, awbNumber: shipment.awb_number, status: shipment.status }); contactShipments.set(uid, items); };
  shipmentResult.rows.forEach((shipmentRow) => {
    if (user.role === "SHIPPER") { add(shipmentRow.fleet_operator_id, shipmentRow); add(shipmentRow.driver_id, shipmentRow); }
    else if (user.role === "FLEET_OPERATOR") { add(shipmentRow.shipper_id, shipmentRow); add(shipmentRow.driver_id, shipmentRow); }
    else if (user.role === "DRIVER") { add(shipmentRow.shipper_id, shipmentRow); add(shipmentRow.fleet_operator_id, shipmentRow); }
    else { add(shipmentRow.shipper_id, shipmentRow); add(shipmentRow.fleet_operator_id, shipmentRow); add(shipmentRow.driver_id, shipmentRow); }
  });
  if (user.role === "FLEET_OPERATOR") { const drivers = await pool.query("SELECT driver_id FROM vehicles WHERE owner_id = $1 AND driver_id IS NOT NULL", [user.id]); drivers.rows.forEach((row) => add(row.driver_id)); }
  const chatResult = await chatsForUser(user.id); const chatByPartner = new Map<string, QueryResultRow>();
  chatResult.rows.forEach((row) => { const partner = row.participant_a === user.id ? row.participant_b : row.participant_a; add(partner); chatByPartner.set(partner, row); });
  const historicalIds = [...new Set(chatResult.rows.flatMap((row) => row.shipment_ids as string[]))];
  if (historicalIds.length) { const historical = await pool.query("SELECT id, awb_number, status FROM shipments WHERE id = ANY($1::uuid[])", [historicalIds]); chatResult.rows.forEach((chat) => { const partner = chat.participant_a === user.id ? chat.participant_b : chat.participant_a; const linked = new Set(chat.shipment_ids as string[]); historical.rows.filter((shipmentRow) => linked.has(shipmentRow.id)).forEach((shipmentRow) => add(partner, shipmentRow)); }); }
  const ids = [...contactShipments.keys()]; if (!ids.length) { response.json([]); return; }
  const profiles = await pool.query("SELECT id, display_name, role FROM users WHERE id = ANY($1::text[])", [ids]);
  const contacts = profiles.rows.map((row) => ({ uid: row.id, displayName: row.display_name, role: row.role, shipments: [...(contactShipments.get(row.id)?.values() ?? [])], chat: chatByPartner.has(row.id) ? chatRow(chatByPartner.get(row.id)!, user.id) : undefined }));
  contacts.sort((first, second) => { const firstTime = first.chat?.updatedAt ? Date.parse(first.chat.updatedAt) : 0; const secondTime = second.chat?.updatedAt ? Date.parse(second.chat.updatedAt) : 0; return secondTime - firstTime || first.displayName.localeCompare(second.displayName); });
  response.json(contacts);
});

app.post("/v1/chats", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const input = z.object({ otherUid: z.string().trim().min(1).max(180), shipmentId: z.string().uuid().optional() }).safeParse(request.body);
  if (!input.success || input.data.otherUid === user.id) { response.status(400).json({ error: "Choose another connected user." }); return; }
  const otherResult = await pool.query("SELECT * FROM users WHERE id = $1", [input.data.otherUid]); const other = otherResult.rows[0];
  if (!other) { response.status(404).json({ error: "Chat contact not found." }); return; }
  const connectedShipments = await shipmentConnections(user.id, other.id, user.role === "OPERATIONS_ADMIN");
  let fleetDriverConnected = false;
  if ((user.role === "FLEET_OPERATOR" && other.role === "DRIVER") || (user.role === "DRIVER" && other.role === "FLEET_OPERATOR")) {
    const fleetId = user.role === "FLEET_OPERATOR" ? user.id : other.id; const driverId = user.role === "DRIVER" ? user.id : other.id;
    fleetDriverConnected = Boolean((await pool.query("SELECT 1 FROM vehicles WHERE owner_id = $1 AND driver_id = $2 LIMIT 1", [fleetId, driverId])).rowCount);
  }
  if (!connectedShipments.rowCount && !fleetDriverConnected && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Chat is available only between shipment or fleet partners." }); return; }
  if (input.data.shipmentId && !connectedShipments.rows.some((row) => row.id === input.data.shipmentId)) { response.status(403).json({ error: "That shipment is not shared with this contact." }); return; }
  const participants = [user.id, other.id].sort(); const chatId = chatIdFor(user.id, other.id); const shipmentIds = connectedShipments.rows.map((row) => row.id);
  await pool.query(`INSERT INTO chats (id, participant_a, participant_b, shipment_ids) VALUES ($1, $2, $3, $4::uuid[])
    ON CONFLICT (id) DO UPDATE SET shipment_ids = ARRAY(SELECT DISTINCT UNNEST(chats.shipment_ids || EXCLUDED.shipment_ids))`, [chatId, participants[0], participants[1], shipmentIds]);
  const result = await chatsForUser(user.id); const created = result.rows.find((row) => row.id === chatId); emitChatChange(participants, chatId); response.status(201).json(chatRow(created!, user.id));
});

app.get("/v1/chats/:chatId/messages", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const chatId = parameter(request.params.chatId);
  const chat = await pool.query("SELECT 1 FROM chats WHERE id = $1 AND (participant_a = $2 OR participant_b = $2)", [chatId, user.id]); if (!chat.rowCount) { response.status(404).json({ error: "Conversation not found." }); return; }
  const result = await pool.query("SELECT * FROM chat_messages WHERE chat_id = $1 ORDER BY created_at ASC, id ASC LIMIT 1000", [chatId]); response.json(result.rows.map(messageRow));
});

app.post("/v1/chats/:chatId/messages", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const chatId = parameter(request.params.chatId); const input = chatMessageSchema.safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "Enter a message of up to 4,000 characters." }); return; }
  const chatResult = await pool.query("SELECT * FROM chats WHERE id = $1 AND (participant_a = $2 OR participant_b = $2)", [chatId, user.id]); const chat = chatResult.rows[0]; if (!chat) { response.status(404).json({ error: "Conversation not found." }); return; }
  if (input.data.shipmentRef) { const shared = await pool.query("SELECT 1 FROM shipments WHERE id = ANY($1::uuid[]) AND (id::text = $2 OR awb_number = $2)", [chat.shipment_ids, input.data.shipmentRef]); if (!shared.rowCount) { response.status(409).json({ error: "Choose a shipment shared with this contact." }); return; } }
  const client = await pool.connect(); try { await client.query("BEGIN"); const messageId = id(); const created = await client.query("INSERT INTO chat_messages (id, chat_id, sender_id, text, type, shipment_ref, data) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *", [messageId, chatId, user.id, input.data.text, input.data.type, input.data.shipmentRef ?? null, { metadata: input.data.metadata }]); const timestamp = created.rows[0].created_at.toISOString(); await client.query("UPDATE chats SET last_message = $2, updated_at = $3 WHERE id = $1", [chatId, { text: input.data.text, senderId: user.id, timestamp }, created.rows[0].created_at]); await client.query("COMMIT"); emitChatChange([chat.participant_a, chat.participant_b], chatId); response.status(201).json(messageRow(created.rows[0])); } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
});

app.patch("/v1/chats/:chatId/read", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const chatId = parameter(request.params.chatId); const chatResult = await pool.query("SELECT * FROM chats WHERE id = $1 AND (participant_a = $2 OR participant_b = $2)", [chatId, user.id]); const chat = chatResult.rows[0]; if (!chat) { response.status(404).json({ error: "Conversation not found." }); return; }
  const updated = await pool.query("UPDATE chat_messages SET read = true WHERE chat_id = $1 AND sender_id <> $2 AND read = false", [chatId, user.id]); if (updated.rowCount) emitChatChange([chat.participant_a, chat.participant_b], chatId); response.json({ read: true });
});

app.post("/v1/chats/:chatId/system-messages", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; if (user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "System messages are created by operations workflows." }); return; }
  const chatId = parameter(request.params.chatId); const input = systemMessageSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid system message." }); return; }
  const chatResult = await pool.query("SELECT * FROM chats WHERE id = $1", [chatId]); const chat = chatResult.rows[0]; if (!chat) { response.status(404).json({ error: "Conversation not found." }); return; }
  const messageId = id(); const created = await pool.query("INSERT INTO chat_messages (id, chat_id, sender_id, text, type, shipment_ref, data) VALUES ($1, $2, 'system', $3, 'system', $4, $5) RETURNING *", [messageId, chatId, input.data.text, input.data.shipmentRef ?? null, { metadata: input.data.metadata }]); const timestamp = created.rows[0].created_at.toISOString(); await pool.query("UPDATE chats SET last_message = $2, updated_at = $3 WHERE id = $1", [chatId, { text: input.data.text, senderId: "system", timestamp }, created.rows[0].created_at]); emitChatChange([chat.participant_a, chat.participant_b], chatId); response.status(201).json(messageRow(created.rows[0]));
});

app.get("/v1/workspace", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const result = await pool.query("SELECT data, updated_at FROM workspace_snapshots WHERE user_id = $1", [user.id]); if (!result.rowCount) { response.status(404).json({ error: "No workspace snapshot exists yet." }); return; } response.json({ data: result.rows[0].data, updatedAt: result.rows[0].updated_at.toISOString() }); });
app.put("/v1/workspace", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const input = z.object({ data: recordSchema }).safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid workspace snapshot." }); return; } const saved = await pool.query("INSERT INTO workspace_snapshots (user_id, data) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW() RETURNING updated_at", [user.id, input.data.data]); response.json({ updatedAt: saved.rows[0].updated_at.toISOString() }); });

const facilityRow = (row: QueryResultRow) => ({ ...row.data, id: row.id, name: row.name ?? row.data.name, code: row.code ?? row.data.code, type: row.type ?? row.data.type, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() });
const dockRow = (row: QueryResultRow) => ({ ...row.data, id: row.id, facilityId: row.facility_id, doorNumber: row.door_number, status: row.status, updatedAt: row.updated_at.toISOString() });
const appointmentRow = (row: QueryResultRow) => ({ ...row.data, id: row.id, facilityId: row.facility_id, dockDoorId: row.dock_door_id ?? undefined, shipmentIds: row.shipment_ids, runId: row.run_id ?? undefined, vehicleId: row.vehicle_id ?? undefined, driverId: row.driver_id ?? undefined, type: row.appointment_type, status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() });

app.get("/v1/facilities", async (_request: AuthedRequest, response) => {
  const result = await pool.query("SELECT * FROM facilities WHERE COALESCE(data->>'isActive', 'true') = 'true' ORDER BY COALESCE(name, data->>'name'), id");
  response.json(result.rows.map(facilityRow));
});
app.get("/v1/facilities/:facilityId/docks", async (_request: AuthedRequest, response) => {
  const result = await pool.query("SELECT * FROM dock_doors WHERE facility_id = $1 ORDER BY door_number", [parameter(_request.params.facilityId)]);
  response.json(result.rows.map(dockRow));
});
app.get("/v1/facilities/:facilityId/appointments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const facilityId = parameter(request.params.facilityId);
  let sql = "SELECT DISTINCT a.* FROM facility_appointments a"; const values: unknown[] = [facilityId];
  if (user.role === "SHIPPER") { sql += " JOIN shipments s ON s.id = ANY(a.shipment_ids) WHERE a.facility_id = $1 AND s.shipper_id = $2"; values.push(user.id); }
  else if (user.role === "FLEET_OPERATOR") { sql += " LEFT JOIN shipments s ON s.id = ANY(a.shipment_ids) LEFT JOIN vehicles v ON v.id::text = a.vehicle_id WHERE a.facility_id = $1 AND (s.fleet_operator_id = $2 OR v.owner_id = $2 OR a.status = 'REQUESTED')"; values.push(user.id); }
  else if (user.role === "DRIVER") { sql += " WHERE a.facility_id = $1 AND a.driver_id = $2"; values.push(user.id); }
  else sql += " WHERE a.facility_id = $1";
  sql += " ORDER BY a.updated_at DESC";
  const result = await pool.query(sql, values); response.json(result.rows.map(appointmentRow));
});
app.post("/v1/facilities/:facilityId/appointments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const input = z.object({ shipmentIds: z.array(z.string().uuid()).min(1).max(50), type: z.enum(["PICKUP", "DELIVERY"]), requestedWindow: z.object({ start: z.string().datetime(), end: z.string().datetime() }), expectedArrival: z.string().datetime(), runId: z.string().uuid().optional(), vehicleId: z.string().max(120).optional(), driverId: z.string().max(160).optional() }).safeParse(request.body);
  if (!input.success || new Date(input.data?.requestedWindow.start ?? 0) >= new Date(input.data?.requestedWindow.end ?? 0)) { response.status(400).json({ error: "Choose shipments and a valid warehouse time window." }); return; }
  const facilityId = parameter(request.params.facilityId); const facility = await pool.query("SELECT id FROM facilities WHERE id = $1", [facilityId]); if (!facility.rowCount) { response.status(404).json({ error: "Facility not found." }); return; }
  for (const shipmentId of input.data.shipmentIds) if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "One or more shipments are unavailable." }); return; }
  const appointmentId = id(); const data = { requestedWindow: input.data.requestedWindow, expectedArrival: input.data.expectedArrival, detentionMinutes: 0, estimatedCost: 0 };
  const created = await pool.query("INSERT INTO facility_appointments (id, facility_id, shipment_ids, run_id, vehicle_id, driver_id, appointment_type, status, data, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,'REQUESTED',$8,$9) RETURNING *", [appointmentId, facilityId, input.data.shipmentIds, input.data.runId ?? null, input.data.vehicleId ?? null, input.data.driverId ?? null, input.data.type, data, user.id]);
  emitLogisticsChange("appointments_changed", appointmentId); response.status(201).json(appointmentRow(created.rows[0]));
});
app.patch("/v1/facilities/:facilityId/appointments/:appointmentId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid appointment update." }); return; }
  const appointmentId = parameter(request.params.appointmentId); const existing = await pool.query("SELECT * FROM facility_appointments WHERE id = $1 AND facility_id = $2", [appointmentId, parameter(request.params.facilityId)]); const row = existing.rows[0]; if (!row) { response.status(404).json({ error: "Appointment not found." }); return; }
  const allowed = user.role === "OPERATIONS_ADMIN" || row.created_by === user.id || row.driver_id === user.id || user.role === "FLEET_OPERATOR"; if (!allowed) { response.status(403).json({ error: "You cannot update this appointment." }); return; }
  const nextStatus = typeof input.data.status === "string" ? input.data.status : row.status; const dockDoorId = typeof input.data.dockDoorId === "string" ? input.data.dockDoorId : row.dock_door_id; const data = { ...row.data, ...input.data };
  const updated = await pool.query("UPDATE facility_appointments SET dock_door_id = $2, status = $3, data = $4, updated_at = NOW() WHERE id = $1 RETURNING *", [appointmentId, dockDoorId, nextStatus, data]);
  if (dockDoorId) await pool.query("UPDATE dock_doors SET status = $2, data = data || jsonb_build_object('currentAppointmentId', $3::text, 'currentVehicleId', $4::text), updated_at = NOW() WHERE id = $1", [dockDoorId, nextStatus === "COMPLETED" || nextStatus === "CANCELLED" ? "AVAILABLE" : nextStatus === "CONFIRMED" ? "RESERVED" : "OCCUPIED", appointmentId, row.vehicle_id ?? ""]);
  if (nextStatus === "COMPLETED" && row.appointment_type === "DELIVERY" && row.shipment_ids.length) {
    await pool.query("UPDATE shipments SET status = 'delivered', data = data || jsonb_build_object('status','delivered'), updated_at = NOW() WHERE id = ANY($1::uuid[]) AND status NOT IN ('cancelled','rto')", [row.shipment_ids]);
    const facilityResult = await pool.query("SELECT data FROM facilities WHERE id = $1", [row.facility_id]); const facilityAddress = json(json(facilityResult.rows[0]?.data).address);
    const dockLocation = { lat: Number(facilityAddress.lat ?? 0), lng: Number(facilityAddress.lng ?? 0), formattedAddress: String(facilityAddress.formattedAddress ?? `${facilityAddress.line1 ?? "Warehouse"}, ${facilityAddress.city ?? ""}`) };
    for (const shipmentId of row.shipment_ids) await pool.query("INSERT INTO tracking_events (id,shipment_id,data) VALUES ($1,$2,$3)", [id(), shipmentId, { status: "delivered", description: "Delivery completed at warehouse dock", location: dockLocation, updatedBy: user.id, role: user.role === "DRIVER" ? "driver" : user.role === "FLEET_OPERATOR" ? "fleet" : "operations" }]);
    emitLogisticsChange("shipments_changed"); emitLogisticsChange("runs_changed");
  }
  emitLogisticsChange("appointments_changed", appointmentId); emitLogisticsChange("facilities_changed", row.facility_id); response.json(appointmentRow(updated.rows[0]));
});

const loadPlanRow = (row: QueryResultRow) => ({ ...row.data, id: row.id, runId: row.run_id ?? undefined, vehicleId: row.vehicle_id, version: row.version, status: row.status, createdAt: row.created_at.toISOString() });
app.get("/v1/load-plans/:vehicleId", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const result = await pool.query("SELECT * FROM load_plans WHERE vehicle_id = $1 AND (owner_id = $2 OR $3 = 'OPERATIONS_ADMIN' OR EXISTS (SELECT 1 FROM truck_runs r WHERE r.id = load_plans.run_id AND r.driver_id = $2)) ORDER BY version DESC", [parameter(request.params.vehicleId), user.id, user.role]); response.json(result.rows.map(loadPlanRow)); });
app.post("/v1/load-plans", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; if (!['FLEET_OPERATOR','OPERATIONS_ADMIN'].includes(user.role)) { response.status(403).json({ error: "Only fleet or operations can save a load plan." }); return; }
  const input = z.object({ runId: z.string().uuid().optional(), vehicleId: z.string().min(1).max(120), status: z.enum(["FEASIBLE","INFEASIBLE","REQUIRES_OVERRIDE"]), placements: z.array(recordSchema).max(1000), axleBalance: z.enum(["BALANCED","FRONT_HEAVY","REAR_HEAVY"]), volumeUtilizationPct: z.number().min(0).max(100), weightUtilizationPct: z.number().min(0).max(100), rehandlingCount: z.number().int().min(0), loadingInstructions: z.array(z.string().max(500)).max(100), generatedBy: z.enum(["AUTO_SOLVER","MANUAL_DISPATCH"]) }).safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid physical load plan." }); return; }
  const next = await pool.query<{ version: number }>("SELECT COALESCE(MAX(version),0)+1 AS version FROM load_plans WHERE vehicle_id = $1", [input.data.vehicleId]); const planId = id(); const created = await pool.query("INSERT INTO load_plans (id,run_id,vehicle_id,owner_id,version,status,data) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *", [planId,input.data.runId ?? null,input.data.vehicleId,user.id,next.rows[0].version,input.data.status,input.data]); emitLogisticsChange("load_plans_changed", planId); response.status(201).json(loadPlanRow(created.rows[0]));
});

const dispatchPlanRow = (row: QueryResultRow) => ({
  ...row.data,
  id: row.id,
  ownerId: row.owner_id,
  status: row.status,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
});
const coordinates = (value: unknown) => {
  const source = json(value);
  return {
    lat: Number(source.lat ?? 0),
    lng: Number(source.lng ?? 0),
    formattedAddress: String(source.formattedAddress ?? source.city ?? "Unknown location"),
    city: String(source.city ?? "Unknown"),
  };
};

function buildPhysicalLoadPlan(vehicleData: Record<string, unknown>, shipmentRows: readonly QueryResultRow[]) {
  const capacity = json(vehicleData.capacity); const cargoBay = json(vehicleData.cargoBay);
  const bayLength = Number(cargoBay.lengthCm || capacity.lengthCm || 600);
  const bayWidth = Number(cargoBay.widthCm || capacity.widthCm || 220);
  const bayHeight = Number(cargoBay.heightCm || capacity.heightCm || 220);
  const payloadKg = Number(capacity.weightKg || 10000);
  const frontLimitKg = Number(cargoBay.frontAxleLimitKg ?? payloadKg * .52);
  const rearLimitKg = Number(cargoBay.rearAxleLimitKg ?? payloadKg * .62);
  type Unit = { shipmentId: string; deliveryOrder: number; unitIndex: number; lengthCm: number; widthCm: number; heightCm: number; weightKg: number };
  const units: Unit[] = [];
  shipmentRows.forEach((shipmentRow, deliveryOrder) => {
    const cargo = json(json(shipmentRow.data).package); const quantity = Math.max(1, Math.min(50, Number(cargo.quantity ?? 1)));
    for (let unitIndex = 0; unitIndex < quantity; unitIndex += 1) units.push({ shipmentId: shipmentRow.id, deliveryOrder, unitIndex, lengthCm: Number(cargo.lengthCm ?? 100), widthCm: Number(cargo.widthCm ?? 100), heightCm: Number(cargo.heightCm ?? 100), weightKg: Number(cargo.weightKg ?? 0) });
  });
  // Delivery groups occupy separate longitudinal zones. Later deliveries are
  // loaded first toward the cab; the first delivery remains at the rear door.
  // This prevents a later stop from blocking an earlier unload (strict LIFO).
  units.sort((first, second) => second.deliveryOrder - first.deliveryOrder || first.unitIndex - second.unitIndex);
  const groups = [...new Set(units.map((unit) => unit.deliveryOrder))].map((deliveryOrder) => units.filter((unit) => unit.deliveryOrder === deliveryOrder));
  const footprintLength = groups.reduce((sum, group) => sum + Math.max(...group.map((unit) => unit.widthCm > bayWidth && unit.lengthCm <= bayWidth ? unit.widthCm : unit.lengthCm), 0), 0);
  let zoneStartCm = Math.max(0, (bayLength - footprintLength) / 2);
  let outOfBounds = !bayLength || !bayWidth || !bayHeight || footprintLength > bayLength;
  const placements: { unitId: string; shipmentId: string; xCm: number; yCm: number; zCm: number; lengthCm: number; widthCm: number; heightCm: number; weightKg: number; orientation: readonly [number, number, number]; sequenceOrder: number }[] = [];
  for (const group of groups) {
    let yCm = 0; let zCm = 0; let layerHeight = 0; let zoneDepthCm = 0;
    for (const unit of group) {
      let lengthCm = unit.lengthCm; let widthCm = unit.widthCm; let rotated = false;
      if (widthCm > bayWidth && lengthCm <= bayWidth) { [lengthCm, widthCm] = [widthCm, lengthCm]; rotated = true; }
      if (yCm + widthCm > bayWidth) { yCm = 0; zCm += layerHeight; layerHeight = 0; }
      if (zoneStartCm + lengthCm > bayLength || yCm + widthCm > bayWidth || zCm + unit.heightCm > bayHeight) outOfBounds = true;
      placements.push({ unitId: `${unit.shipmentId}-unit-${unit.unitIndex + 1}`, shipmentId: unit.shipmentId, xCm: zoneStartCm, yCm, zCm, lengthCm, widthCm, heightCm: unit.heightCm, weightKg: unit.weightKg, orientation: [0, 0, rotated ? 90 : 0] as const, sequenceOrder: units.length - units.indexOf(unit) });
      yCm += widthCm; layerHeight = Math.max(layerHeight, unit.heightCm); zoneDepthCm = Math.max(zoneDepthCm, lengthCm);
    }
    zoneStartCm += zoneDepthCm;
  }
  const totalWeight = placements.reduce((sum, item) => sum + item.weightKg, 0);
  // Static axle reactions derived from the cargo centre of gravity.  Being
  // under an axle limit alone is not enough: the front/rear split must stay
  // within a practical 42–58% band to call the load balanced.
  const frontAxlePositionCm = bayLength * .2; const rearAxlePositionCm = bayLength * .8;
  const centreOfGravityCm = totalWeight ? placements.reduce((sum, item) => sum + (item.xCm + item.lengthCm / 2) * item.weightKg, 0) / totalWeight : bayLength / 2;
  const rearWeight = Math.max(0, Math.min(totalWeight, totalWeight * (centreOfGravityCm - frontAxlePositionCm) / Math.max(1, rearAxlePositionCm - frontAxlePositionCm)));
  const frontWeight = totalWeight - rearWeight;
  const frontShare = totalWeight ? frontWeight / totalWeight : .5;
  const rearShare = totalWeight ? rearWeight / totalWeight : .5;
  const axleBalance = frontWeight > frontLimitKg || frontShare > .58 ? "FRONT_HEAVY" : rearWeight > rearLimitKg || rearShare > .58 ? "REAR_HEAVY" : "BALANCED";
  const volumeCm3 = placements.reduce((sum, item) => sum + item.lengthCm * item.widthCm * item.heightCm, 0);
  const overweight = payloadKg > 0 && totalWeight > payloadKg;
  const status = outOfBounds || overweight ? "INFEASIBLE" : axleBalance === "BALANCED" ? "FEASIBLE" : "REQUIRES_OVERRIDE";
  return {
    status,
    data: {
      placements, axleBalance,
      frontAxleWeightKg: Math.round(frontWeight), rearAxleWeightKg: Math.round(rearWeight), frontAxleLimitKg: frontLimitKg, rearAxleLimitKg: rearLimitKg,
      volumeUtilizationPct: bayLength && bayWidth && bayHeight ? Math.min(100, Math.round(volumeCm3 / (bayLength * bayWidth * bayHeight) * 100)) : 0,
      weightUtilizationPct: payloadKg ? Math.min(100, Math.round(totalWeight / payloadKg * 100)) : 0,
      rehandlingCount: 0,
      loadingInstructions: placements.map((placement, index) => `Step ${index + 1}: load ${placement.unitId} at x ${placement.xCm} cm, y ${placement.yCm} cm; delivery sequence ${placement.sequenceOrder}.`),
      generatedBy: "AUTO_SOLVER",
    },
  } as const;
}
const kmBetween = (first: { lat: number; lng: number }, second: { lat: number; lng: number }) =>
  Math.round(Math.hypot((second.lat - first.lat) * 111, (second.lng - first.lng) * 103));

function buildRunRoute(vehicleData: Record<string, unknown>, shipmentRows: readonly QueryResultRow[]) {
  const firstPickup = shipmentRows[0] ? coordinates(json(shipmentRows[0].data).pickup) : undefined;
  const recordedLocation = coordinates(vehicleData.currentLocation);
  let previous = recordedLocation.lat || recordedLocation.lng ? recordedLocation : firstPickup ?? { lat: 0, lng: 0, formattedAddress: "Truck location", city: "Unknown" };
  let totalDistanceKm = 0;
  const stops: Record<string, unknown>[] = [];
  const addStop = (shipmentRow: QueryResultRow, type: "PICKUP" | "DELIVERY") => {
    const address = coordinates(json(shipmentRow.data)[type === "PICKUP" ? "pickup" : "delivery"]);
    const legDistanceKm = kmBetween(previous, address);
    totalDistanceKm += legDistanceKm;
    stops.push({
      stopId: `${shipmentRow.id}-${type.toLowerCase()}`,
      type,
      shipmentId: shipmentRow.id,
      address,
      legDistanceKm,
      plannedEta: new Date(Date.now() + stops.length * 60 * 60_000).toISOString(),
      status: "PENDING",
    });
    previous = address;
  };
  shipmentRows.forEach((shipmentRow) => addStop(shipmentRow, "PICKUP"));
  shipmentRows.forEach((shipmentRow) => addStop(shipmentRow, "DELIVERY"));
  return { stops, totalDistanceKm };
}

app.get("/v1/dispatch/plans", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (!["FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Dispatch planning is available to fleet and operations users." }); return; }
  const result = user.role === "OPERATIONS_ADMIN"
    ? await pool.query("SELECT * FROM fleet_plans ORDER BY updated_at DESC LIMIT 20")
    : await pool.query("SELECT * FROM fleet_plans WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 20", [user.id]);
  response.json(result.rows.map(dispatchPlanRow));
});

app.post("/v1/dispatch/suggest", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (!["FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Only fleet or operations can generate dispatch suggestions." }); return; }
  const vehicles = user.role === "OPERATIONS_ADMIN"
    ? await pool.query("SELECT * FROM vehicles WHERE status = 'available' AND NOT EXISTS (SELECT 1 FROM truck_runs r WHERE r.vehicle_id = vehicles.id::text AND r.status = 'active') ORDER BY updated_at DESC")
    : await pool.query("SELECT * FROM vehicles WHERE owner_id = $1 AND status = 'available' AND NOT EXISTS (SELECT 1 FROM truck_runs r WHERE r.vehicle_id = vehicles.id::text AND r.status = 'active') ORDER BY updated_at DESC", [user.id]);
  const shipments = await pool.query(`SELECT s.*,
    COALESCE(s.fleet_operator_id, s.data->>'awardedFleetId', (SELECT COALESCE(n.data->>'fleetOperatorId', n.data->>'initiatedBy') FROM negotiations n WHERE n.shipment_id = s.id AND (n.data->>'status' = 'accepted' OR n.data->>'agreedRate' IS NOT NULL) ORDER BY n.updated_at DESC LIMIT 1)) AS awarded_fleet_id
    FROM shipments s WHERE s.status = 'pickup_scheduled' AND NOT EXISTS (SELECT 1 FROM truck_runs r WHERE s.id = ANY(r.shipment_ids) AND r.status = 'active') ORDER BY s.created_at ASC`);
  const remaining = new Map(shipments.rows.map((row) => [String(row.id), row]));
  const vehiclePlans: Record<string, unknown>[] = [];
  for (const vehicleRow of vehicles.rows) {
    const vehicleData = json(vehicleRow.data);
    const capacity = json(vehicleData.capacity);
    const current = coordinates(vehicleData.currentLocation);
    const weightCapacityKg = Number(capacity.weightKg ?? 0);
    const volumeCapacityM3 = Number(capacity.volumeM3 ?? 0);
    let usedWeightKg = 0;
    let usedVolumeM3 = 0;
    const selected: QueryResultRow[] = [];
    const candidates = [...remaining.values()]
      .filter((row) => row.awarded_fleet_id === vehicleRow.owner_id)
      .sort((first, second) => kmBetween(current, coordinates(json(first.data).pickup)) - kmBetween(current, coordinates(json(second.data).pickup)));
    for (const shipmentRow of candidates) {
      const shipmentData = json(shipmentRow.data);
      const cargo = json(shipmentData.package);
      const weightKg = Number(cargo.weightKg ?? 0) * Number(cargo.quantity ?? 1);
      const volumeM3 = Number(cargo.lengthCm ?? 0) * Number(cargo.widthCm ?? 0) * Number(cargo.heightCm ?? 0) * Number(cargo.quantity ?? 1) / 1_000_000;
      if (usedWeightKg + weightKg > weightCapacityKg || usedVolumeM3 + volumeM3 > volumeCapacityM3) continue;
      selected.push(shipmentRow); usedWeightKg += weightKg; usedVolumeM3 += volumeM3; remaining.delete(String(shipmentRow.id));
    }
    if (!selected.length) continue;
    let previous = current;
    let totalDistanceKm = 0;
    const stops = selected.flatMap((shipmentRow) => {
      const data = json(shipmentRow.data); const pickup = coordinates(data.pickup); const delivery = coordinates(data.delivery);
      const firstLeg = kmBetween(previous, pickup); const secondLeg = kmBetween(pickup, delivery); totalDistanceKm += firstLeg + secondLeg; previous = delivery;
      return [
        { stopId: `${shipmentRow.id}-pickup`, type: "PICKUP", shipmentId: shipmentRow.id, address: pickup, legDistanceKm: firstLeg },
        { stopId: `${shipmentRow.id}-delivery`, type: "DELIVERY", shipmentId: shipmentRow.id, address: delivery, legDistanceKm: secondLeg },
      ];
    });
    vehiclePlans.push({
      id: id(), vehicleId: vehicleRow.id, fleetOperatorId: vehicleRow.owner_id, driverId: vehicleRow.driver_id ?? undefined,
      registration: String(vehicleData.registration ?? vehicleRow.id), shipmentIds: selected.map((row) => row.id), stops, totalDistanceKm,
      weightUtilizationPct: weightCapacityKg ? Math.round(usedWeightKg / weightCapacityKg * 100) : 0,
      volumeUtilizationPct: volumeCapacityM3 ? Math.round(usedVolumeM3 / volumeCapacityM3 * 100) : 0,
    });
  }
  const planId = id();
  const data = {
    vehiclePlans,
    unassignedShipmentIds: [...remaining.keys()],
    metrics: { shipmentsConsidered: shipments.rowCount, shipmentsAssigned: vehiclePlans.reduce((sum, plan) => sum + (plan.shipmentIds as unknown[]).length, 0), vehiclesConsidered: vehicles.rowCount, vehiclesUsed: vehiclePlans.length },
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query("INSERT INTO fleet_plans (id, owner_id, status, data) VALUES ($1, $2, 'PLANNED', $3) RETURNING *", [planId, user.id, data]);
    for (const plan of vehiclePlans) await client.query("INSERT INTO vehicle_plans (id, fleet_plan_id, vehicle_id, shipment_ids, data) VALUES ($1, $2, $3, $4, $5)", [plan.id, planId, plan.vehicleId, plan.shipmentIds, plan]);
    await client.query("COMMIT");
    emitLogisticsChange("dispatch_plans_changed", planId);
    response.status(201).json(dispatchPlanRow(created.rows[0]));
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
});

app.post("/v1/dispatch/plans/:planId/confirm", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (!["FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Only fleet or operations can confirm dispatch plans." }); return; }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM fleet_plans WHERE id = $1 FOR UPDATE", [parameter(request.params.planId)]);
    const planRow = found.rows[0];
    if (!planRow || (user.role !== "OPERATIONS_ADMIN" && planRow.owner_id !== user.id)) { await client.query("ROLLBACK"); response.status(404).json({ error: "Dispatch plan not found." }); return; }
    if (planRow.status !== "PLANNED") { await client.query("ROLLBACK"); response.status(409).json({ error: "This dispatch plan is no longer awaiting confirmation." }); return; }
    const plans = await client.query("SELECT * FROM vehicle_plans WHERE fleet_plan_id = $1 ORDER BY created_at", [planRow.id]);
    const createdRuns: { id: string; vehicleId: string; shipmentIds: readonly string[] }[] = [];
    for (const vehiclePlan of plans.rows) {
      const vehicle = await client.query("SELECT * FROM vehicles WHERE id = $1 FOR UPDATE", [vehiclePlan.vehicle_id]);
      const vehicleRow = vehicle.rows[0];
      if (!vehicleRow || vehicleRow.status !== "available") throw new Error(`Vehicle ${vehiclePlan.vehicle_id} is no longer available.`);
      const active = await client.query("SELECT 1 FROM truck_runs WHERE vehicle_id = $1 AND status = 'active'", [vehiclePlan.vehicle_id]);
      if (active.rowCount) throw new Error(`Vehicle ${json(vehicleRow.data).registration ?? vehiclePlan.vehicle_id} already has an active run.`);
      const shipmentRows = await client.query("SELECT * FROM shipments WHERE id = ANY($1::uuid[]) FOR UPDATE", [vehiclePlan.shipment_ids]);
      if (shipmentRows.rowCount !== vehiclePlan.shipment_ids.length || shipmentRows.rows.some((row) => row.status !== "pickup_scheduled")) throw new Error("One or more suggested shipments are no longer ready to dispatch.");
      for (const shipmentRow of shipmentRows.rows) {
        const awarded = await client.query("SELECT 1 FROM negotiations WHERE shipment_id = $1 AND (data->>'status' = 'accepted' OR data->>'agreedRate' IS NOT NULL OR data->>'fleetOperatorId' = $2) LIMIT 1", [shipmentRow.id, vehicleRow.owner_id]);
        if (!awarded.rowCount && shipmentRow.fleet_operator_id !== vehicleRow.owner_id && shipmentRow.awarded_fleet_id !== vehicleRow.owner_id) throw new Error(`Shipment ${shipmentRow.awb_number} is not awarded to this fleet.`);
      }
      const runId = id(); const planData = json(vehiclePlan.data);
      const runStops = Array.isArray(planData.stops) ? planData.stops.map((value, index) => ({ ...json(value), plannedEta: new Date(Date.now() + index * 60 * 60_000).toISOString(), status: "PENDING" })) : [];
      await client.query("INSERT INTO truck_runs (id, fleet_operator_id, vehicle_id, driver_id, shipment_ids, status, data) VALUES ($1,$2,$3,$4,$5,'active',$6)", [runId, vehicleRow.owner_id, vehicleRow.id, vehicleRow.driver_id, vehiclePlan.shipment_ids, { ...planData, stops: runStops, fleetPlanId: planRow.id, shipmentCount: vehiclePlan.shipment_ids.length }]);
      const physicalPlan = buildPhysicalLoadPlan(json(vehicleRow.data), shipmentRows.rows);
      if (physicalPlan.status === "INFEASIBLE") throw new Error(`The physical cargo geometry exceeds ${json(vehicleRow.data).registration ?? vehicleRow.id}. Generate a new dispatch bundle.`);
      const nextVersion = await client.query<{ version: number }>("SELECT COALESCE(MAX(version),0)+1 AS version FROM load_plans WHERE vehicle_id = $1", [vehicleRow.id]);
      await client.query("INSERT INTO load_plans (id,run_id,vehicle_id,owner_id,version,status,data) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id(), runId, vehicleRow.id, vehicleRow.owner_id, nextVersion.rows[0].version, physicalPlan.status, physicalPlan.data]);
      await client.query("UPDATE shipments SET fleet_operator_id = $2::text, driver_id = $3::text, status = 'pickup_confirmed', data = data || jsonb_build_object('status','pickup_confirmed','assignment',COALESCE(data->'assignment','{}'::jsonb) || jsonb_build_object('fleetOperatorId',$2::text,'vehicleId',$4::text,'driverId',$3::text,'runId',$5::text)), updated_at = NOW() WHERE id = ANY($1::uuid[])", [vehiclePlan.shipment_ids, vehicleRow.owner_id, vehicleRow.driver_id, vehicleRow.id, runId]);
      await client.query("UPDATE vehicles SET status = 'on_trip', data = data || jsonb_build_object('status','on_trip'), updated_at = NOW() WHERE id = $1", [vehicleRow.id]);
      createdRuns.push({ id: runId, vehicleId: vehicleRow.id, shipmentIds: vehiclePlan.shipment_ids });
    }
    await client.query("UPDATE fleet_plans SET status = 'CONFIRMED', updated_at = NOW() WHERE id = $1", [planRow.id]);
    await client.query("COMMIT");
    emitLogisticsChange("dispatch_plans_changed", planRow.id); emitLogisticsChange("runs_changed"); emitLogisticsChange("shipments_changed"); emitLogisticsChange("vehicles_changed"); emitLogisticsChange("load_plans_changed");
    response.json({ id: planRow.id, status: "CONFIRMED", runs: createdRuns });
  } catch (error) { await client.query("ROLLBACK"); response.status(409).json({ error: error instanceof Error ? error.message : "Dispatch confirmation failed." }); } finally { client.release(); }
});

async function liveOpportunities() {
  const shipments = await pool.query("SELECT status, data, created_at FROM shipments WHERE created_at >= NOW() - INTERVAL '30 days'"); const vehicles = await pool.query("SELECT status, data FROM vehicles");
  const corridors = new Map<string, { originCity: string; destinationCity: string; active: number; completed: number; total: number; value: number; distance: number; currentSevenDays: number; previousSevenDays: number }>();
  const sevenDaysAgo = Date.now() - 7 * 86_400_000; const fourteenDaysAgo = Date.now() - 14 * 86_400_000;
  shipments.rows.forEach((row) => {
    const pickup = json(json(row.data).pickup); const delivery = json(json(row.data).delivery); const originCity = String(pickup.city ?? "Unknown"); const destinationCity = String(delivery.city ?? "Unknown"); if (originCity === "Unknown" || destinationCity === "Unknown") return;
    const key = `${originCity}_${destinationCity}`.toUpperCase().replace(/[^A-Z0-9]+/g,"_"); const item = corridors.get(key) ?? { originCity, destinationCity, active: 0, completed: 0, total: 0, value: 0, distance: 0, currentSevenDays: 0, previousSevenDays: 0 };
    item.total += 1; if (row.status === "delivered") item.completed += 1; else if (!["cancelled","rto"].includes(row.status)) item.active += 1;
    item.value += Number(json(json(row.data).pricing).estimatedCost ?? 0); item.distance += Math.max(1, kmBetween(coordinates(pickup), coordinates(delivery)));
    const createdAt = new Date(row.created_at).getTime(); if (createdAt >= sevenDaysAgo) item.currentSevenDays += 1; else if (createdAt >= fourteenDaysAgo) item.previousSevenDays += 1;
    corridors.set(key,item);
  });
  const availableVehicles = vehicles.rows.filter((row) => row.status === "available");
  return [...corridors.entries()].map(([idValue,item]) => {
    const exactSupply = availableVehicles.filter((row) => { const route = json(json(row.data).route); return String(json(route.start).name ?? "").toLowerCase() === item.originCity.toLowerCase() && String(json(route.end).name ?? "").toLowerCase() === item.destinationCity.toLowerCase(); }).length;
    const availableTruckSupply = exactSupply || Math.max(1, Math.round(availableVehicles.length / Math.max(1,corridors.size)));
    const fillProbability = Math.max(.2, Math.min(.98, item.active / Math.max(1,item.active + availableTruckSupply))); const historicalCompletionRate = item.completed / Math.max(1,item.total);
    const sevenDayVolumeChangePct = item.previousSevenDays ? Math.round((item.currentSevenDays-item.previousSevenDays)/item.previousSevenDays*100) : item.currentSevenDays ? 100 : 0;
    return { id:idValue, originCity:item.originCity, destinationCity:item.destinationCity, activeDemandLoads:item.active, availableTruckSupply, fillProbability, confidence:item.total >= 10 ? "HIGH" : item.total >= 4 ? "MODERATE" : "LOW", recommendedRatePerKm:Math.max(32,Math.min(95,item.value / Math.max(1,item.distance))), trend:sevenDayVolumeChangePct > 10 ? "SURGING" : sevenDayVolumeChangePct < -10 ? "DECLINING" : "STABLE", historicalCompletionRate, sevenDayVolumeChangePct, updatedAt:now() };
  });
}
app.get("/v1/opportunities", async (_request: AuthedRequest, response) => { const items = await liveOpportunities(); response.json(items); });
app.get("/v1/opportunities/:corridorId", async (request: AuthedRequest, response) => { const items = await liveOpportunities(); const item = items.find((entry) => entry.id === parameter(request.params.corridorId)); if (!item) { response.status(404).json({ error: "Corridor not found." }); return; } response.json(item); });
app.get("/v1/route-intents", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (!["FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Route intents are available to Fleet Operators and operations only." }); return; }
  const result = user.role === "OPERATIONS_ADMIN"
    ? await pool.query("SELECT * FROM route_intents ORDER BY updated_at DESC LIMIT 200")
    : await pool.query("SELECT * FROM route_intents WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 200", [user.id]);
  response.json(result.rows.map((row) => ({ ...row.data, id: row.id, ownerId: row.owner_id, vehicleId: row.vehicle_id, corridorId: row.corridor_id, originCity: row.origin_city, destinationCity: row.destination_city, status: row.status, validUntil: row.valid_until.toISOString(), createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() })));
});
app.post("/v1/opportunities/:corridorId/prepare", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "FLEET_OPERATOR" && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only a Fleet Operator can prepare a return corridor." }); return; }
  const input = z.object({ vehicleId: z.string().uuid(), validHours: z.number().int().min(1).max(168).default(48) }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "Choose an available vehicle and a valid intent duration." }); return; }
  const vehicle = await pool.query("SELECT * FROM vehicles WHERE id = $1 AND ($2::boolean OR owner_id = $3)", [input.data.vehicleId, user.role === "OPERATIONS_ADMIN", user.id]);
  if (!vehicle.rowCount) { response.status(404).json({ error: "Vehicle not found." }); return; }
  if (vehicle.rows[0].status !== "available") { response.status(409).json({ error: "Only an available vehicle can prepare a return corridor." }); return; }
  const opportunities = await liveOpportunities(); const corridorId = parameter(request.params.corridorId);
  const corridor = opportunities.find((item) => item.id === corridorId);
  if (!corridor) { response.status(404).json({ error: "Corridor not found." }); return; }
  const intentId = id(); const validUntil = new Date(Date.now() + input.data.validHours * 3_600_000);
  const created = await pool.query(`INSERT INTO route_intents (id,owner_id,vehicle_id,corridor_id,origin_city,destination_city,status,valid_until,data)
    VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',$7,$8)
    ON CONFLICT (owner_id,vehicle_id,corridor_id) WHERE status = 'ACTIVE'
    DO UPDATE SET valid_until = EXCLUDED.valid_until, data = EXCLUDED.data, updated_at = NOW()
    RETURNING *`, [intentId, vehicle.rows[0].owner_id, input.data.vehicleId, corridor.id, corridor.originCity, corridor.destinationCity, validUntil, { matchedShipmentIds: [], source: "opportunity_intelligence" }]);
  const row = created.rows[0]; emitLogisticsChange("opportunities_changed", corridor.id);
  response.status(201).json({ ...row.data, id: row.id, ownerId: row.owner_id, vehicleId: row.vehicle_id, corridorId: row.corridor_id, originCity: row.origin_city, destinationCity: row.destination_city, status: row.status, validUntil: row.valid_until.toISOString(), createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() });
});

app.get("/v1/impact/:userId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const requested = parameter(request.params.userId); if (requested !== user.id && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "You cannot view another account's impact ledger." }); return; }
  const all = requested === "all" && user.role === "OPERATIONS_ADMIN"; const ledgers = all ? await pool.query("SELECT * FROM impact_ledgers ORDER BY created_at DESC") : await pool.query("SELECT * FROM impact_ledgers WHERE user_id = $1 ORDER BY created_at DESC", [requested]); const commercial = all ? await pool.query("SELECT data FROM commercial_records WHERE kind = 'rate_confirmation'") : await pool.query("SELECT DISTINCT cr.id, cr.data FROM commercial_records cr LEFT JOIN shipments s ON s.id = cr.shipment_id WHERE cr.kind = 'rate_confirmation' AND (cr.owner_id = $1 OR s.shipper_id = $1)", [requested]); const values = ledgers.rows.map((row) => json(row.data)); const baselineDistanceKm = values.reduce((sum,item) => sum + Number(item.baselineDistanceKm ?? 0),0); const actualDistanceKm = values.reduce((sum,item) => sum + Number(item.actualDistanceKm ?? 0),0); const emptyKmReduced = values.reduce((sum,item) => sum + Number(item.emptyKmReduced ?? 0),0); const spend = commercial.rows.reduce((sum,row) => sum + Number(json(row.data).amount ?? 0),0); const onTime = values.filter((item) => item.onTime === true).length;
  response.json({ entries: ledgers.rows.map((row) => ({ ...row.data,id:row.id,userId:row.user_id,runId:row.run_id ?? undefined,createdAt:row.created_at.toISOString() })), summary: { baselineDistanceKm,actualDistanceKm,emptyKmReduced,emptyKmReductionPct:baselineDistanceKm ? emptyKmReduced/baselineDistanceKm*100 : 0,carbonKgAvoided:emptyKmReduced*0.82,carrierContribution:values.reduce((sum,item)=>sum+Number(item.carrierContribution ?? 0),0),totalSpend:spend,onTimeDeliveryPct:values.length ? onTime/values.length*100 : 0,completedRuns:values.length } });
});

app.get("/v1/shipments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const values: unknown[] = []; let where = "";
  if (user.role === "SHIPPER") { values.push(user.id); where = "WHERE shipper_id = $1"; }
  else if (user.role === "FLEET_OPERATOR") {
    where = "WHERE fleet_operator_id = $1 OR status = 'manifested' OR (status = 'pickup_scheduled' AND EXISTS (SELECT 1 FROM negotiations n WHERE n.shipment_id = shipments.id AND n.data->>'type' = 'price' AND n.data->>'initiatedBy' = $1 AND n.data->>'status' = 'accepted'))";
    values.push(user.id);
  }
  else if (user.role === "DRIVER") { values.push(user.id); where = "WHERE driver_id = $1"; }
  const result = await pool.query(`SELECT * FROM shipments ${where} ORDER BY created_at DESC LIMIT 100`, values);
  response.json(result.rows.map(shipment));
});
app.post("/v1/shipments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "SHIPPER" && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only a shipper can create a shipment." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid shipment." }); return; }
  const shipmentId = id();
  const count = await pool.query<{ next: string }>("SELECT COUNT(*) + 1 AS next FROM shipments");
  const awb = `LMS${String(count.rows[0].next).padStart(10, "0")}`;
  const status = typeof input.data.status === "string" ? input.data.status : "manifested";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query("INSERT INTO shipments (id, awb_number, shipper_id, status, data) VALUES ($1, $2, $3, $4, $5) RETURNING *", [shipmentId, awb, user.id, status, input.data]);
    const pickup = json(input.data.pickup); const delivery = json(input.data.delivery);
    const originCity = String(pickup.city ?? "").trim(); const destinationCity = String(delivery.city ?? "").trim();
    if (originCity && destinationCity) {
      const matches = await client.query(`SELECT * FROM route_intents
        WHERE status = 'ACTIVE' AND valid_until > NOW()
          AND LOWER(origin_city) = LOWER($1) AND LOWER(destination_city) = LOWER($2)
        FOR UPDATE`, [originCity, destinationCity]);
      for (const routeIntent of matches.rows) {
        const previous = Array.isArray(json(routeIntent.data).matchedShipmentIds) ? json(routeIntent.data).matchedShipmentIds as unknown[] : [];
        await client.query("UPDATE route_intents SET data = data || jsonb_build_object('matchedShipmentIds',$2::jsonb,'lastMatchedAt',$3::text), updated_at = NOW() WHERE id = $1", [routeIntent.id, JSON.stringify([...previous, shipmentId]), now()]);
        await client.query("INSERT INTO notifications (id,recipient_id,read,data) VALUES ($1,$2,false,$3)", [id(), routeIntent.owner_id, { recipientId: routeIntent.owner_id, type: "route_intent_match", shipmentId, routeIntentId: routeIntent.id, title: "Return corridor load matched", body: `${awb} matches ${originCity} → ${destinationCity} for your prepared vehicle.` }]);
      }
    }
    await client.query("COMMIT");
    emitLogisticsChange("shipments_changed", shipmentId); emitLogisticsChange("opportunities_changed"); emitLogisticsChange("notifications_changed");
    response.status(201).json(shipment(created.rows[0]));
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
});
app.patch("/v1/shipments/:shipmentId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); const existing = await canAccessShipment(user, shipmentId); if (!existing) { response.status(404).json({ error: "Shipment not found." }); return; }
  const patch = recordSchema.safeParse(request.body); if (!patch.success) { response.status(400).json({ error: "Invalid shipment update." }); return; }
  const data = { ...existing.data, ...patch.data, assignment: { ...(existing.data.assignment ?? {}), ...(patch.data.assignment as object ?? {}) } };
  const assignment = data.assignment as { fleetOperatorId?: string; driverId?: string };
  const status = typeof data.status === "string" ? data.status : existing.status;
  const updated = await pool.query("UPDATE shipments SET data = $2, status = $3, fleet_operator_id = $4, driver_id = $5, updated_at = NOW() WHERE id = $1 RETURNING *", [existing.id, data, status, assignment.fleetOperatorId ?? null, assignment.driverId ?? null]);
  emitLogisticsChange("shipments_changed", shipmentId); emitLogisticsChange("opportunities_changed");
  response.json(shipment(updated.rows[0]));
});

app.get("/v1/shipments/:shipmentId/negotiations", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const result = await pool.query("SELECT * FROM negotiations WHERE shipment_id = $1 ORDER BY created_at ASC", [shipmentId]);
  response.json(result.rows.map((row) => ({ ...row.data, id: row.id, shipmentId: row.shipment_id, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() })));
});
app.post("/v1/shipments/:shipmentId/negotiations", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid quote." }); return; }
  if (input.data.type === "price" && user.role !== "FLEET_OPERATOR" && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only a Fleet Operator can submit a price quote." }); return; }
  const data = input.data.type === "price"
    ? { ...input.data, initiatedBy: user.id, initiatedByRole: "fleet", status: "pending" }
    : input.data;
  if (data.type === "price" && typeof data.vehicleId === "string") {
    const existing = await pool.query(
      "SELECT id FROM negotiations WHERE shipment_id = $1 AND data->>'type' = 'price' AND data->>'initiatedBy' = $2 AND data->>'vehicleId' = $3 AND data->>'status' = 'pending' ORDER BY created_at DESC LIMIT 1",
      [shipmentId, user.id, data.vehicleId],
    );
    if (existing.rowCount) {
      const updated = await pool.query("UPDATE negotiations SET data = $2, updated_at = NOW() WHERE id = $1 RETURNING *", [existing.rows[0].id, data]);
      emitLogisticsChange("shipments_changed", shipmentId); emitLogisticsChange("notifications_changed");
      response.json({ ...updated.rows[0].data, id: updated.rows[0].id, shipmentId, createdAt: updated.rows[0].created_at.toISOString(), updatedAt: updated.rows[0].updated_at.toISOString() });
      return;
    }
  }
  const negotiationId = id(); const created = await pool.query("INSERT INTO negotiations (id, shipment_id, data) VALUES ($1, $2, $3) RETURNING *", [negotiationId, shipmentId, data]);
  emitLogisticsChange("shipments_changed", shipmentId); emitLogisticsChange("notifications_changed");
  response.status(201).json({ ...created.rows[0].data, id: negotiationId, shipmentId, createdAt: created.rows[0].created_at.toISOString() });
});
app.patch("/v1/shipments/:shipmentId/negotiations/:negotiationId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); const negotiationId = parameter(request.params.negotiationId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const patch = negotiationResponseSchema.safeParse(request.body); if (!patch.success) { response.status(400).json({ error: "Invalid quote update." }); return; }
  const existing = await pool.query("SELECT n.*, s.shipper_id, s.fleet_operator_id FROM negotiations n JOIN shipments s ON s.id = n.shipment_id WHERE n.id = $1 AND n.shipment_id = $2", [negotiationId, shipmentId]);
  if (!existing.rowCount) { response.status(404).json({ error: "Quote not found." }); return; }
  const current = json(existing.rows[0].data);
  const mayRespond = user.role === "OPERATIONS_ADMIN" || existing.rows[0].shipper_id === user.id || current.initiatedBy === user.id || (current.type === "pickup_time" && existing.rows[0].fleet_operator_id === user.id);
  if (!mayRespond) { response.status(403).json({ error: "Only the shipper, proposing fleet, or operations can respond to this negotiation." }); return; }
  const data = { ...current, ...patch.data, respondedAt: now() };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query("UPDATE negotiations SET data = $3, updated_at = NOW() WHERE id = $1 AND shipment_id = $2 RETURNING *", [negotiationId, shipmentId, data]);
    if (current.type === "price" && patch.data.status === "accepted") await client.query("UPDATE shipments SET status = 'pickup_scheduled', data = data || jsonb_build_object('status', 'pickup_scheduled'), updated_at = NOW() WHERE id = $1", [shipmentId]);
    if (current.type === "pickup_time" && patch.data.status === "accepted") {
      const confirmedWindow = String(patch.data.counterValue ?? current.counterValue ?? current.proposedValue);
      await client.query("UPDATE shipments SET status = 'pickup_confirmed', data = data || jsonb_build_object('status', 'pickup_confirmed', 'timing', COALESCE(data->'timing', '{}'::jsonb) || jsonb_build_object('confirmedPickupWindow', $2)), updated_at = NOW() WHERE id = $1", [shipmentId, confirmedWindow]);
    }
    await client.query("COMMIT");
    emitLogisticsChange("shipments_changed", shipmentId); emitLogisticsChange("notifications_changed"); emitLogisticsChange("dispatch_plans_changed");
    response.json({ ...updated.rows[0].data, id: updated.rows[0].id, shipmentId: updated.rows[0].shipment_id, updatedAt: updated.rows[0].updated_at.toISOString() });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
});

app.get("/v1/shipments/:shipmentId/tracking", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const result = await pool.query("SELECT * FROM tracking_events WHERE shipment_id = $1 ORDER BY created_at ASC", [shipmentId]);
  response.json(result.rows.map((row) => ({ ...row.data, id: row.id, timestamp: row.created_at.toISOString() })));
});
app.post("/v1/shipments/:shipmentId/tracking", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); const currentShipment = await canAccessShipment(user, shipmentId); if (!currentShipment) { response.status(404).json({ error: "Shipment not found." }); return; }
  if (!["DRIVER", "FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Only operations, fleet, or the assigned driver can update tracking." }); return; }
  const input = trackingEventSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid tracking event." }); return; }
  const currentStatus = currentShipment.status as (typeof shipmentStatuses)[number];
  if (!trackingTransitions[currentStatus]?.includes(input.data.status)) { response.status(409).json({ error: `Invalid shipment transition: ${currentStatus} → ${input.data.status}.` }); return; }
  const role = user.role === "DRIVER" ? "driver" : user.role === "FLEET_OPERATOR" ? "fleet" : "operations";
  const data = { ...input.data, updatedBy: user.id, role };
  const eventId = id(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = await client.query("INSERT INTO tracking_events (id, shipment_id, data) VALUES ($1, $2, $3) RETURNING *", [eventId, shipmentId, data]);
    // PostgreSQL cannot infer a parameter's JSON type when it is reused for
    // both the text status column and jsonb_build_object. Cast the JSON value
    // explicitly so every valid driver transition is persisted atomically.
    await client.query("UPDATE shipments SET status = $2, data = data || jsonb_build_object('status', $2::text), updated_at = NOW() WHERE id = $1", [shipmentId, input.data.status]);
    const chatChanges = await insertSystemMessagesForShipment(client, currentShipment, input.data.status, systemStatusMessages[input.data.status] ?? input.data.description);
    await client.query("COMMIT");
    chatChanges.forEach((change) => emitChatChange(change.users, change.chatId));
    emitLogisticsChange("shipments_changed", shipmentId);
    emitLogisticsChange("runs_changed");
    response.status(201).json({ ...created.rows[0].data, id: eventId, timestamp: created.rows[0].created_at.toISOString() });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
});
app.get("/v1/shipments/:shipmentId/appointments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const result = await pool.query("SELECT * FROM warehouse_appointments WHERE shipment_id = $1 ORDER BY created_at ASC", [shipmentId]);
  response.json(result.rows.map((row) => ({ ...row.data, id: row.id, shipmentId: row.shipment_id, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() })));
});
app.post("/v1/shipments/:shipmentId/appointments", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid warehouse appointment." }); return; }
  const appointmentId = id(); const created = await pool.query("INSERT INTO warehouse_appointments (id, shipment_id, data) VALUES ($1, $2, $3) RETURNING *", [appointmentId, shipmentId, input.data]);
  emitLogisticsChange("appointments_changed", appointmentId);
  response.status(201).json({ ...created.rows[0].data, id: appointmentId, shipmentId, createdAt: created.rows[0].created_at.toISOString(), updatedAt: created.rows[0].updated_at.toISOString() });
});
app.patch("/v1/shipments/:shipmentId/appointments/:appointmentId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid warehouse appointment update." }); return; }
  const updated = await pool.query("UPDATE warehouse_appointments SET data = data || $3::jsonb, updated_at = NOW() WHERE id = $1 AND shipment_id = $2 RETURNING *", [parameter(request.params.appointmentId), shipmentId, JSON.stringify(input.data)]);
  if (!updated.rowCount) { response.status(404).json({ error: "Warehouse appointment not found." }); return; }
  emitLogisticsChange("appointments_changed", parameter(request.params.appointmentId));
  response.json({ ...updated.rows[0].data, id: updated.rows[0].id, shipmentId, createdAt: updated.rows[0].created_at.toISOString(), updatedAt: updated.rows[0].updated_at.toISOString() });
});
app.get("/v1/shipments/:shipmentId/pod", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId);
  if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const result = await pool.query("SELECT * FROM pod_evidence WHERE shipment_id = $1 ORDER BY created_at DESC", [shipmentId]);
  response.json(result.rows.map((row) => ({ ...row.data, id: row.id, shipmentId: row.shipment_id, capturedBy: row.captured_by, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() })));
});
app.post("/v1/shipments/:shipmentId/pod/otp/request", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId); const shipmentRow = await canAccessShipment(user, shipmentId);
  if (!shipmentRow || !["DRIVER", "FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const declaredValue = Number(json(json(shipmentRow.data).package).declaredValue ?? 0);
  if (declaredValue < 100_000) { response.json({ required: false }); return; }
  const code = String(crypto.randomInt(100_000, 1_000_000)); const salt = crypto.randomBytes(16).toString("hex"); const codeHash = crypto.createHash("sha256").update(`${salt}:${code}`).digest("hex"); const expiresAt = new Date(Date.now() + 10 * 60_000);
  await pool.query(`INSERT INTO pod_otp_challenges (shipment_id,requested_by,code_hash,salt,expires_at,verified_at,attempts)
    VALUES ($1,$2,$3,$4,$5,NULL,0) ON CONFLICT (shipment_id) DO UPDATE SET requested_by=EXCLUDED.requested_by,code_hash=EXCLUDED.code_hash,salt=EXCLUDED.salt,expires_at=EXCLUDED.expires_at,verified_at=NULL,attempts=0,created_at=NOW()`, [shipmentId, user.id, codeHash, salt, expiresAt]);
  await pool.query("INSERT INTO notifications (id,recipient_id,read,data) VALUES ($1,$2,false,$3)", [id(), shipmentRow.shipper_id, { recipientId: shipmentRow.shipper_id, type: "shipment_update", shipmentId, title: "Delivery OTP", body: `${code} is the one-time delivery code for ${shipmentRow.awb_number}. It expires in 10 minutes.` }]);
  emitLogisticsChange("notifications_changed", shipmentRow.shipper_id); response.json({ required: true, expiresAt: expiresAt.toISOString() });
});
app.post("/v1/shipments/:shipmentId/pod/otp/verify", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId);
  if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; }
  const input = z.object({ code: z.string().regex(/^\d{6}$/) }).safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Enter the six-digit delivery code." }); return; }
  const challenge = await pool.query("SELECT * FROM pod_otp_challenges WHERE shipment_id = $1", [shipmentId]); const row = challenge.rows[0];
  if (!row || row.expires_at < new Date() || row.attempts >= 5) { response.status(409).json({ error: "The delivery code has expired. Request a new code." }); return; }
  const supplied = crypto.createHash("sha256").update(`${row.salt}:${input.data.code}`).digest(); const expected = Buffer.from(row.code_hash, "hex");
  await pool.query("UPDATE pod_otp_challenges SET attempts = attempts + 1 WHERE shipment_id = $1", [shipmentId]);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) { response.status(400).json({ error: "The delivery code is incorrect." }); return; }
  await pool.query("UPDATE pod_otp_challenges SET verified_at = NOW() WHERE shipment_id = $1", [shipmentId]); response.json({ verified: true });
});
app.post("/v1/shipments/:shipmentId/pod", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId); const shipmentRow = await canAccessShipment(user, shipmentId);
  if (!shipmentRow || !["DRIVER", "FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(404).json({ error: "Shipment not found." }); return; }
  if (shipmentRow.status !== "delivered") { response.status(409).json({ error: "Proof of delivery can be saved only after delivery is confirmed." }); return; }
  const input = z.object({ recipientName: z.string().trim().min(2).max(120), deliveryNote: z.string().trim().max(500).optional(), acknowledgement: z.string().trim().max(300).optional(), signatureDataUrl: z.string().startsWith("data:image/").max(700_000).optional(), photoDataUrl: z.string().startsWith("data:image/").max(1_200_000).optional(), location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), formattedAddress: z.string().trim().min(1).max(300) }) }).refine((value) => Boolean(value.signatureDataUrl || value.photoDataUrl), { message: "A recipient signature or delivery photo is required." }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid proof of delivery." }); return; }
  const declaredValue = Number(json(json(shipmentRow.data).package).declaredValue ?? 0);
  if (declaredValue >= 100_000) { const verified = await pool.query("SELECT 1 FROM pod_otp_challenges WHERE shipment_id = $1 AND verified_at IS NOT NULL AND expires_at > NOW()", [shipmentId]); if (!verified.rowCount) { response.status(409).json({ error: "Verify the recipient OTP before saving POD for this high-value shipment." }); return; } }
  const evidenceId = id(); const capturedAt = now(); const evidenceHash = crypto.createHash("sha256").update(JSON.stringify({ shipmentId, capturedBy: user.id, capturedAt, ...input.data })).digest("hex");
  const evidence = { ...input.data, capturedAt, evidenceHash, hashAlgorithm: "SHA-256", otpVerified: declaredValue >= 100_000 };
  const created = await pool.query("INSERT INTO pod_evidence (id, shipment_id, captured_by, data) VALUES ($1, $2, $3, $4) RETURNING *", [evidenceId, shipmentId, user.id, evidence]);
  response.status(201).json({ ...created.rows[0].data, id: evidenceId, shipmentId, capturedBy: user.id, createdAt: created.rows[0].created_at.toISOString() });
});
app.get("/v1/shipments/:shipmentId/commercial", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId); if (!await canAccessShipment(user, shipmentId)) { response.status(404).json({ error: "Shipment not found." }); return; } const result = await pool.query("SELECT * FROM commercial_records WHERE shipment_id = $1 ORDER BY created_at ASC", [shipmentId]); response.json(result.rows.map((row) => ({ ...row.data, id: row.id, kind: row.kind, shipmentId: row.shipment_id, ownerId: row.owner_id, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() }))); });
app.post("/v1/shipments/:shipmentId/commercial", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const shipmentId = parameter(request.params.shipmentId); const shipmentRow = await canAccessShipment(user, shipmentId); if (!shipmentRow) { response.status(404).json({ error: "Shipment not found." }); return; } const input = z.object({ kind: z.enum(["invoice", "payment", "dispute"]), data: recordSchema }).safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid commercial record." }); return; } if (input.data.kind === "invoice" && !["FLEET_OPERATOR", "OPERATIONS_ADMIN"].includes(user.role)) { response.status(403).json({ error: "Only the assigned Fleet Operator or operations can issue an invoice." }); return; } if (input.data.kind === "invoice" && shipmentRow.status !== "delivered") { response.status(409).json({ error: "An invoice can be issued only after delivery." }); return; } if (input.data.kind === "invoice") { const existingInvoice = await pool.query("SELECT id FROM commercial_records WHERE shipment_id = $1 AND kind = 'invoice' LIMIT 1", [shipmentId]); if (existingInvoice.rowCount) { response.status(409).json({ error: "An invoice has already been issued for this shipment." }); return; } } if (input.data.kind === "payment" && user.id !== shipmentRow.shipper_id && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only the Shipper or operations can record a payment." }); return; } if (input.data.kind === "dispute" && user.id !== shipmentRow.shipper_id && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only the Shipper or operations can open a commercial dispute." }); return; } const recordId = id(); const created = await pool.query("INSERT INTO commercial_records (id, owner_id, shipment_id, kind, data) VALUES ($1, $2, $3, $4, $5) RETURNING *", [recordId, user.id, shipmentId, input.data.kind, input.data.data]); const recipientId = input.data.kind === "invoice" ? shipmentRow.shipper_id : input.data.kind === "payment" ? shipmentRow.fleet_operator_id : shipmentRow.fleet_operator_id; if (recipientId && recipientId !== user.id) { const amount = typeof input.data.data.amount === "number" ? `₹${input.data.data.amount.toLocaleString("en-IN")}` : "the shipment"; const title = input.data.kind === "invoice" ? "New freight invoice" : input.data.kind === "payment" ? "Payment recorded" : "Commercial dispute opened"; const body = input.data.kind === "invoice" ? `${amount} invoice issued for shipment ${shipmentRow.awb_number}.` : input.data.kind === "payment" ? `${amount} payment recorded for shipment ${shipmentRow.awb_number}.` : `A commercial review was opened for shipment ${shipmentRow.awb_number}.`; await pool.query("INSERT INTO notifications (id, recipient_id, read, data) VALUES ($1, $2, false, $3)", [id(), recipientId, { recipientId, type: "commercial_update", shipmentId, title, body }]); } emitLogisticsChange("commercial_changed", shipmentId); emitLogisticsChange("notifications_changed"); emitLogisticsChange("impact_changed"); response.status(201).json({ ...created.rows[0].data, id: recordId, kind: created.rows[0].kind, shipmentId, ownerId: user.id, createdAt: created.rows[0].created_at.toISOString() }); });
app.get("/v1/runs", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const query = user.role === "OPERATIONS_ADMIN" ? "SELECT * FROM truck_runs ORDER BY started_at DESC" : user.role === "DRIVER" ? "SELECT * FROM truck_runs WHERE driver_id = $1 ORDER BY started_at DESC" : "SELECT * FROM truck_runs WHERE fleet_operator_id = $1 ORDER BY started_at DESC"; const result = await pool.query(query, user.role === "OPERATIONS_ADMIN" ? [] : [user.id]); response.json(result.rows.map((row) => ({ id: row.id, fleetOperatorId: row.fleet_operator_id, vehicleId: row.vehicle_id, driverId: row.driver_id, shipmentIds: row.shipment_ids, status: row.status, ...row.data, startedAt: row.started_at?.toISOString(), completedAt: row.completed_at?.toISOString() }))); });
app.patch("/v1/runs/:runId/gps", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const input = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), speedKmh: z.number().min(0).max(220), heading: z.number().min(0).max(360) }).safeParse(request.body);
  if (!input.success) { response.status(400).json({ error: "A valid GPS position, speed, and heading are required." }); return; }
  const runId = parameter(request.params.runId); const found = await pool.query("SELECT * FROM truck_runs WHERE id = $1", [runId]); const row = found.rows[0];
  if (!row || (user.role !== "OPERATIONS_ADMIN" && row.fleet_operator_id !== user.id && row.driver_id !== user.id)) { response.status(404).json({ error: "Truck run not found." }); return; }
  if (row.status !== "active") { response.status(409).json({ error: "GPS can be updated only for an active run." }); return; }
  const currentGps = { ...input.data, updatedAt: now() };
  await pool.query("UPDATE truck_runs SET data = data || jsonb_build_object('currentGps', $2::jsonb) WHERE id = $1", [runId, JSON.stringify(currentGps)]);
  if (isUuid(row.vehicle_id)) await pool.query("UPDATE vehicles SET data = data || jsonb_build_object('currentLocation', $2::jsonb), updated_at = NOW() WHERE id = $1", [row.vehicle_id, JSON.stringify({ lat: input.data.lat, lng: input.data.lng, updatedAt: currentGps.updatedAt })]);
  emitLogisticsChange("runs_changed", runId); emitLogisticsChange("vehicles_changed", row.vehicle_id);
  response.json({ id: runId, currentGps });
});
app.post("/v1/runs", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; if (user.role !== "FLEET_OPERATOR") { response.status(403).json({ error: "Only the Fleet Operator can create a truck run." }); return; } const input = z.object({ vehicleId: z.string().uuid(), driverId: z.string().trim().min(1).max(160).optional(), shipmentIds: z.array(z.string().uuid()).min(1).max(50) }).safeParse(request.body); if (!input.success || new Set(input.data.shipmentIds).size !== input.data.shipmentIds.length) { response.status(400).json({ error: "Choose one or more unique shipments and a saved fleet truck." }); return; } if (input.data.driverId) { const driver = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'DRIVER'", [input.data.driverId]); if (!driver.rowCount) { response.status(400).json({ error: "The assigned driver account was not found." }); return; } } const client = await pool.connect(); try { await client.query("BEGIN"); const vehicle = await client.query("SELECT id, status FROM vehicles WHERE id = $1 AND owner_id = $2 FOR UPDATE", [input.data.vehicleId, user.id]); if (!vehicle.rowCount) { await client.query("ROLLBACK"); response.status(404).json({ error: "This truck is no longer in your fleet. Select a saved truck and try again." }); return; } if (vehicle.rows[0].status !== "available") { await client.query("ROLLBACK"); response.status(409).json({ error: "This truck is not currently available for a new run." }); return; } const existing = await client.query("SELECT id FROM truck_runs WHERE fleet_operator_id = $1 AND vehicle_id = $2 AND status = 'active' FOR UPDATE", [user.id, input.data.vehicleId]); if (existing.rowCount) { await client.query("ROLLBACK"); response.status(409).json({ error: "This truck already has an active run. Complete or cancel it before creating another run." }); return; } const shipments = await client.query("SELECT * FROM shipments WHERE id = ANY($1::uuid[]) FOR UPDATE", [input.data.shipmentIds]); if (shipments.rowCount !== input.data.shipmentIds.length) { await client.query("ROLLBACK"); response.status(404).json({ error: "One or more selected shipments were not found." }); return; } for (const shipmentRow of shipments.rows) { if (shipmentRow.status !== "pickup_scheduled") { await client.query("ROLLBACK"); response.status(409).json({ error: `Shipment ${shipmentRow.awb_number} is not ready to plan.` }); return; } const winner = await client.query("SELECT 1 FROM negotiations WHERE shipment_id = $1 AND data->>'type' = 'price' AND data->>'initiatedBy' = $2 AND data->>'status' = 'accepted' LIMIT 1", [shipmentRow.id, user.id]); if (!winner.rowCount) { await client.query("ROLLBACK"); response.status(403).json({ error: `This fleet has not been awarded shipment ${shipmentRow.awb_number}.` }); return; } } const runId = id(); await client.query("INSERT INTO truck_runs (id, fleet_operator_id, vehicle_id, driver_id, shipment_ids, status, data) VALUES ($1, $2, $3, $4, $5, 'active', $6)", [runId, user.id, input.data.vehicleId, input.data.driverId ?? null, input.data.shipmentIds, { shipmentCount: input.data.shipmentIds.length }]); await client.query("UPDATE shipments SET fleet_operator_id = $2, driver_id = $3, status = 'pickup_confirmed', data = data || jsonb_build_object('status', 'pickup_confirmed','assignment',COALESCE(data->'assignment','{}'::jsonb) || jsonb_build_object('fleetOperatorId',$2::text,'vehicleId',$4::text,'runId',$5::text,'driverId',$3::text)),updated_at=NOW() WHERE id=ANY($1::uuid[])", [input.data.shipmentIds,user.id,input.data.driverId ?? null,input.data.vehicleId,runId]); await client.query("UPDATE vehicles SET status='on_trip',data=data || jsonb_build_object('status','on_trip'),updated_at=NOW() WHERE id=$1 AND owner_id=$2", [input.data.vehicleId,user.id]); await client.query("COMMIT"); emitLogisticsChange("runs_changed",runId); emitLogisticsChange("vehicles_changed",input.data.vehicleId); emitLogisticsChange("shipments_changed",runId); response.status(201).json({ id:runId,vehicleId:input.data.vehicleId,driverId:input.data.driverId,shipmentIds:input.data.shipmentIds,status:"active" }); } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); } });
app.post("/v1/runs/:runId/plan", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (!['FLEET_OPERATOR', 'OPERATIONS_ADMIN'].includes(user.role)) { response.status(403).json({ error: "Only fleet or operations can generate a trip and loading plan." }); return; }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM truck_runs WHERE id = $1 FOR UPDATE", [parameter(request.params.runId)]);
    const run = found.rows[0];
    if (!run || (user.role !== "OPERATIONS_ADMIN" && run.fleet_operator_id !== user.id)) { await client.query("ROLLBACK"); response.status(404).json({ error: "Truck run not found." }); return; }
    if (run.status !== "active") { await client.query("ROLLBACK"); response.status(409).json({ error: "A detailed plan can be generated only for an active truck run." }); return; }
    const vehicleResult = await client.query("SELECT * FROM vehicles WHERE id = $1 FOR UPDATE", [run.vehicle_id]);
    const vehicle = vehicleResult.rows[0];
    if (!vehicle) { await client.query("ROLLBACK"); response.status(404).json({ error: "The truck assigned to this run was not found." }); return; }
    const shipments = await client.query("SELECT * FROM shipments WHERE id = ANY($1::uuid[]) ORDER BY created_at ASC", [run.shipment_ids]);
    if (shipments.rowCount !== run.shipment_ids.length) { await client.query("ROLLBACK"); response.status(409).json({ error: "One or more run shipments are no longer available for planning." }); return; }
    const physicalPlan = buildPhysicalLoadPlan(json(vehicle.data), shipments.rows);
    if (physicalPlan.status === "INFEASIBLE") { await client.query("ROLLBACK"); response.status(409).json({ error: `The cargo does not fit within ${json(vehicle.data).registration ?? vehicle.id}. Update package dimensions or split the run.` }); return; }
    const route = buildRunRoute(json(vehicle.data), shipments.rows);
    const nextVersion = await client.query<{ version: number }>("SELECT COALESCE(MAX(version),0)+1 AS version FROM load_plans WHERE vehicle_id = $1", [vehicle.id]);
    const planId = id();
    const created = await client.query("INSERT INTO load_plans (id,run_id,vehicle_id,owner_id,version,status,data) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *", [planId, run.id, vehicle.id, run.fleet_operator_id, nextVersion.rows[0].version, physicalPlan.status, physicalPlan.data]);
    await client.query("UPDATE truck_runs SET data = data || $2::jsonb WHERE id = $1", [run.id, JSON.stringify({ ...route, physicalPlanId: planId, physicalPlanVersion: nextVersion.rows[0].version })]);
    await client.query("COMMIT");
    emitLogisticsChange("runs_changed", run.id); emitLogisticsChange("load_plans_changed", planId);
    response.status(201).json({ runId: run.id, route, loadPlan: loadPlanRow(created.rows[0]) });
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
});

app.post("/v1/runs/:runId/complete", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  const runId = parameter(request.params.runId); const found = await pool.query("SELECT * FROM truck_runs WHERE id = $1", [runId]); const row = found.rows[0];
  if (!row || (user.role !== "OPERATIONS_ADMIN" && row.fleet_operator_id !== user.id && row.driver_id !== user.id)) { response.status(404).json({ error: "Truck run not found." }); return; }
  if (row.status !== "active") { response.status(409).json({ error: "This truck run is already closed." }); return; }
  const shipments = await pool.query("SELECT id, awb_number, shipper_id, status, data FROM shipments WHERE id = ANY($1::uuid[])", [row.shipment_ids]);
  const unfinished = shipments.rows.filter((shipmentRow) => shipmentRow.status !== "delivered").map((shipmentRow) => shipmentRow.awb_number);
  if (unfinished.length) { response.status(409).json({ error: `Deliver every shipment before closing this run: ${unfinished.join(", ")}.` }); return; }
  const unclearedDocks = await pool.query("SELECT id FROM facility_appointments WHERE (run_id = $1 OR shipment_ids && $2::uuid[]) AND status NOT IN ('COMPLETED','CANCELLED','MISSED') LIMIT 1", [row.id, row.shipment_ids]);
  if (unclearedDocks.rowCount) { response.status(409).json({ error: "Complete or clear every linked warehouse appointment before closing this run." }); return; }
  const runData = json(row.data); const totalDistanceKm = Number(runData.totalDistanceKm ?? 0); const emptyRunningDistanceKm = Number(runData.emptyRunningDistanceKm ?? 0); const revenue = Number(runData.revenue ?? 0); const carrierCost = Number(runData.carrierCost ?? 0);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE truck_runs SET status = 'completed', completed_at = NOW(), data = data || jsonb_build_object('currentGps', COALESCE(data->'currentGps','{}'::jsonb) || jsonb_build_object('speedKmh',0,'updatedAt',$2::text)) WHERE id = $1", [row.id, now()]);
    if (isUuid(row.vehicle_id)) await client.query("UPDATE vehicles SET status = 'available', data = data || jsonb_build_object('status','available'), updated_at = NOW() WHERE id = $1", [row.vehicle_id]);
    const impactData = { baselineDistanceKm: totalDistanceKm + emptyRunningDistanceKm, actualDistanceKm: totalDistanceKm, emptyKmReduced: Math.max(0, emptyRunningDistanceKm), carbonKgAvoided: Math.max(0, emptyRunningDistanceKm) * .82, carrierContribution: revenue - carrierCost, totalSpend: revenue, onTime: true };
    await client.query("INSERT INTO impact_ledgers (id,user_id,run_id,data) VALUES ($1,$2,$3,$4)", [id(), row.fleet_operator_id, row.id, impactData]);
    const shipperIds = [...new Set(shipments.rows.map((shipmentRow) => String(shipmentRow.shipper_id)))];
    for (const shipperId of shipperIds) await client.query("INSERT INTO impact_ledgers (id,user_id,run_id,data) VALUES ($1,$2,$3,$4)", [id(), shipperId, row.id, { ...impactData, carrierContribution: 0, totalSpend: shipments.rows.filter((shipmentRow) => shipmentRow.shipper_id === shipperId).reduce((sum, shipmentRow) => sum + Number(json(json(shipmentRow.data).pricing).agreedPrice ?? json(json(shipmentRow.data).pricing).estimatedCost ?? 0), 0) }]);
    for (const shipmentRow of shipments.rows) {
      const amount = Number(json(json(shipmentRow.data).pricing).agreedPrice ?? json(json(shipmentRow.data).pricing).estimatedCost ?? 0);
      await client.query("INSERT INTO commercial_records (id,owner_id,shipment_id,kind,data) VALUES ($1,$2,$3,'rate_confirmation',$4)", [id(), row.fleet_operator_id, shipmentRow.id, { runId: row.id, amount, settlementStatus: "PAYABLE", generatedAt: now(), description: `Final carrier settlement prepared for ${shipmentRow.awb_number}` }]);
      await client.query("INSERT INTO notifications (id,recipient_id,read,data) VALUES ($1,$2,false,$3)", [id(), shipmentRow.shipper_id, { recipientId: shipmentRow.shipper_id, type: "payment_received", shipmentId: shipmentRow.id, title: "Carrier settlement ready", body: `The completed run has prepared a ₹${amount.toLocaleString("en-IN")} carrier settlement for ${shipmentRow.awb_number}.` }]);
    }
    if (row.driver_id) await client.query("UPDATE drivers SET status = 'available', data = data || jsonb_build_object('status','available'), updated_at = NOW() WHERE id = $1", [row.driver_id]);
    await client.query("COMMIT");
    emitLogisticsChange("runs_changed", row.id); emitLogisticsChange("vehicles_changed", row.vehicle_id); emitLogisticsChange("impact_changed", row.fleet_operator_id); emitLogisticsChange("opportunities_changed"); emitLogisticsChange("notifications_changed"); emitLogisticsChange("commercial_changed");
    response.json({ id: row.id, status: "completed", vehicleId: row.vehicle_id });
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
});
app.post("/v1/runs/:runId/complete-deprecated", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const run = await pool.query("SELECT * FROM truck_runs WHERE id = $1", [parameter(request.params.runId)]); const row = run.rows[0]; if (!row) { response.status(404).json({ error: "Truck run not found." }); return; } response.status(410).json({ error: "Use the current run completion workflow." }); });
app.post("/v1/runs/legacy-complete", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const input = z.object({ vehicleId: z.string().trim().min(1).max(120), shipmentIds: z.array(z.string().uuid()).min(1).max(50) }).safeParse(request.body); if (!input.success || new Set(input.data.shipmentIds).size !== input.data.shipmentIds.length) { response.status(400).json({ error: "Choose the delivered shipments for one truck." }); return; } const shipments = await pool.query("SELECT * FROM shipments WHERE id = ANY($1::uuid[])", [input.data.shipmentIds]); if (shipments.rowCount !== input.data.shipmentIds.length) { response.status(404).json({ error: "One or more shipments were not found." }); return; } const invalid = shipments.rows.find((shipmentRow) => { const assignment = json(json(shipmentRow.data).assignment); const mayAccess = user.role === "OPERATIONS_ADMIN" || shipmentRow.fleet_operator_id === user.id || shipmentRow.driver_id === user.id; return shipmentRow.status !== "delivered" || assignment.vehicleId !== input.data.vehicleId || typeof assignment.runId === "string" || !mayAccess; }); if (invalid) { response.status(409).json({ error: "This older assignment cannot be released until all of its delivered shipments belong to the same truck." }); return; } const docks = await pool.query("SELECT shipment_id, data->>'status' AS status FROM warehouse_appointments WHERE shipment_id = ANY($1::uuid[]) AND data->>'appointmentType' = 'DELIVERY'", [input.data.shipmentIds]); if (docks.rows.some((dock) => dock.status !== "COMPLETED")) { response.status(409).json({ error: "Complete every delivery dock booking before releasing this truck." }); return; } const fleetOwnerId = shipments.rows[0].fleet_operator_id; const driverId = shipments.rows[0].driver_id; const runId = id(); const client = await pool.connect(); try { await client.query("BEGIN"); await client.query("INSERT INTO truck_runs (id, fleet_operator_id, vehicle_id, driver_id, shipment_ids, status, data, completed_at) VALUES ($1, $2, $3, $4, $5, 'completed', $6, NOW())", [runId, fleetOwnerId, input.data.vehicleId, driverId, input.data.shipmentIds, { migratedLegacyAssignment: true, shipmentCount: input.data.shipmentIds.length }]); await client.query("UPDATE shipments SET data = data || jsonb_build_object('assignment', COALESCE(data->'assignment', '{}'::jsonb) || jsonb_build_object('runId', $2::text)), updated_at = NOW() WHERE id = ANY($1::uuid[])", [input.data.shipmentIds, runId]); if (isUuid(input.data.vehicleId)) await client.query("UPDATE vehicles SET status = 'available', data = data || jsonb_build_object('status', 'available'), updated_at = NOW() WHERE id = $1 AND owner_id = $2", [input.data.vehicleId, fleetOwnerId]); await client.query("COMMIT"); response.json({ id: runId, status: "completed", vehicleId: input.data.vehicleId }); } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); } });
app.get("/v1/notifications", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const result = await pool.query("SELECT * FROM notifications WHERE recipient_id = $1 ORDER BY created_at DESC LIMIT 100", [user.id]); response.json(result.rows.map((row) => ({ ...row.data, id: row.id, recipientId: row.recipient_id, read: row.read, createdAt: row.created_at.toISOString() }))); });
app.post("/v1/notifications", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const input = recordSchema.safeParse(request.body); if (!input.success || typeof input.data.recipientId !== "string") { response.status(400).json({ error: "A notification recipient is required." }); return; } const notificationId = id(); const created = await pool.query("INSERT INTO notifications (id, recipient_id, read, data) VALUES ($1, $2, $3, $4) RETURNING *", [notificationId, input.data.recipientId, Boolean(input.data.read), input.data]); emitLogisticsChange("notifications_changed", input.data.recipientId); response.status(201).json({ ...created.rows[0].data, id: notificationId, createdAt: created.rows[0].created_at.toISOString() }); });
app.patch("/v1/notifications/:notificationId", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const input = z.object({ read: z.boolean() }).safeParse(request.body); if (!input.success) { response.status(400).json({ error: "A read state is required." }); return; } const updated = await pool.query("UPDATE notifications SET read = $3 WHERE id = $1 AND recipient_id = $2 RETURNING *", [parameter(request.params.notificationId), user.id, input.data.read]); if (!updated.rowCount) { response.status(404).json({ error: "Notification not found." }); return; } emitLogisticsChange("notifications_changed", user.id); response.json({ ...updated.rows[0].data, id: updated.rows[0].id, read: updated.rows[0].read, createdAt: updated.rows[0].created_at.toISOString() }); });

app.get("/v1/vehicles", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const rows = user.role === "OPERATIONS_ADMIN" ? await pool.query("SELECT * FROM vehicles ORDER BY updated_at DESC") : user.role === "DRIVER" ? await pool.query("SELECT * FROM vehicles WHERE driver_id = $1 ORDER BY updated_at DESC", [user.id]) : await pool.query("SELECT * FROM vehicles WHERE owner_id = $1 ORDER BY updated_at DESC", [user.id]); response.json(rows.rows.map((row) => ({ ...row.data, id: row.id, ownerId: row.owner_id, driverId: row.driver_id, status: row.status, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() }))); });
app.post("/v1/vehicles", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; if (user.role !== "FLEET_OPERATOR") { response.status(403).json({ error: "Only a fleet operator can add a vehicle." }); return; } const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid vehicle." }); return; } const vehicleId = id(); const created = await pool.query("INSERT INTO vehicles (id, owner_id, driver_id, status, data) VALUES ($1, $2, $3, $4, $5) RETURNING *", [vehicleId, user.id, typeof input.data.driverId === "string" ? input.data.driverId : null, typeof input.data.status === "string" ? input.data.status : "available", input.data]); emitLogisticsChange("vehicles_changed", vehicleId); response.status(201).json({ ...created.rows[0].data, id: vehicleId, ownerId: user.id, createdAt: created.rows[0].created_at.toISOString() }); });
app.patch("/v1/vehicles/:vehicleId", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const vehicleId = parameter(request.params.vehicleId); const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid vehicle update." }); return; } const ownership = user.role === "OPERATIONS_ADMIN" ? "id = $1" : "id = $1 AND owner_id = $2"; const current = await pool.query(`SELECT * FROM vehicles WHERE ${ownership}`, user.role === "OPERATIONS_ADMIN" ? [vehicleId] : [vehicleId, user.id]); if (!current.rowCount) { response.status(404).json({ error: "Vehicle not found." }); return; } const data = { ...current.rows[0].data, ...input.data }; const updated = await pool.query("UPDATE vehicles SET data = $2, driver_id = $3, status = $4, updated_at = NOW() WHERE id = $1 RETURNING *", [vehicleId, data, typeof data.driverId === "string" ? data.driverId : null, typeof data.status === "string" ? data.status : current.rows[0].status]); emitLogisticsChange("vehicles_changed", vehicleId); response.json({ ...updated.rows[0].data, id: vehicleId, ownerId: updated.rows[0].owner_id, createdAt: updated.rows[0].created_at.toISOString(), updatedAt: updated.rows[0].updated_at.toISOString() }); });
app.delete("/v1/vehicles/:vehicleId", async (request: AuthedRequest, response) => { const user = await requireUser(request, response); if (!user) return; const deleted = await pool.query("DELETE FROM vehicles WHERE id = $1 AND owner_id = $2 RETURNING id", [parameter(request.params.vehicleId), user.id]); if (!deleted.rowCount) { response.status(404).json({ error: "Vehicle not found." }); return; } response.status(204).end(); });

app.get("/v1/rates", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "FLEET_OPERATOR" && user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Rate cards are available to fleet operators only." }); return; }
  const rows = user.role === "OPERATIONS_ADMIN"
    ? await pool.query("SELECT * FROM rate_cards ORDER BY created_at DESC")
    : await pool.query("SELECT * FROM rate_cards WHERE fleet_operator_id = $1 ORDER BY created_at DESC", [user.id]);
  response.json(rows.rows.map((row) => ({ ...row.data, id: row.id, fleetOperatorId: row.fleet_operator_id, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString() })));
});
app.post("/v1/rates", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "FLEET_OPERATOR") { response.status(403).json({ error: "Only a fleet operator can create a rate card." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid rate card." }); return; }
  const rateId = id(); const created = await pool.query("INSERT INTO rate_cards (id, fleet_operator_id, data) VALUES ($1, $2, $3) RETURNING *", [rateId, user.id, { ...input.data, fleetOperatorId: user.id }]);
  emitLogisticsChange("rates_changed", rateId);
  response.status(201).json({ ...created.rows[0].data, id: rateId, fleetOperatorId: user.id, createdAt: created.rows[0].created_at.toISOString(), updatedAt: created.rows[0].updated_at.toISOString() });
});
app.patch("/v1/rates/:rateId", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "FLEET_OPERATOR") { response.status(403).json({ error: "Only a fleet operator can update a rate card." }); return; }
  const input = recordSchema.safeParse(request.body); if (!input.success) { response.status(400).json({ error: "Invalid rate card update." }); return; }
  const updated = await pool.query("UPDATE rate_cards SET data = data || $3::jsonb, updated_at = NOW() WHERE id = $1 AND fleet_operator_id = $2 RETURNING *", [parameter(request.params.rateId), user.id, JSON.stringify(input.data)]);
  if (!updated.rowCount) { response.status(404).json({ error: "Rate card not found." }); return; }
  emitLogisticsChange("rates_changed", parameter(request.params.rateId));
  response.json({ ...updated.rows[0].data, id: updated.rows[0].id, fleetOperatorId: updated.rows[0].fleet_operator_id, createdAt: updated.rows[0].created_at.toISOString(), updatedAt: updated.rows[0].updated_at.toISOString() });
});

app.post("/v1/admin/seed", async (request: AuthedRequest, response) => {
  const user = await requireUser(request, response); if (!user) return;
  if (user.role !== "OPERATIONS_ADMIN") { response.status(403).json({ error: "Only Operations Admin can seed production verification data." }); return; }
  const child = spawn("npm", ["run", "db:seed"], { cwd: process.cwd(), env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  let output = ""; let failure = "";
  child.stdout.on("data", (chunk) => { output = `${output}${String(chunk)}`.slice(-20_000); });
  child.stderr.on("data", (chunk) => { failure = `${failure}${String(chunk)}`.slice(-10_000); });
  child.on("error", (error) => response.status(500).json({ error: error.message }));
  child.on("close", async (code) => {
    if (response.headersSent) return;
    if (code !== 0) { response.status(500).json({ error: failure || "Production seed failed." }); return; }
    const counts = await pool.query(`SELECT (SELECT COUNT(*) FROM users) users,(SELECT COUNT(*) FROM facilities) facilities,(SELECT COUNT(*) FROM dock_doors) docks,(SELECT COUNT(*) FROM vehicles) vehicles,(SELECT COUNT(*) FROM shipments) shipments,(SELECT COUNT(*) FROM facility_appointments) appointments,(SELECT COUNT(*) FROM truck_runs) runs,(SELECT COUNT(*) FROM load_plans) load_plans,(SELECT COUNT(*) FROM tracking_events) tracking`);
    ["facilities_changed","appointments_changed","shipments_changed","vehicles_changed","runs_changed","load_plans_changed","opportunities_changed","impact_changed","notifications_changed","rates_changed","commercial_changed"].forEach((kind) => emitLogisticsChange(kind as LogisticsEventKind));
    response.json({ status: "ok", records: counts.rows[0], output: output.trim().split("\n").slice(-20).join("\n") });
  });
});

app.use((error: unknown, request: Request, response: Response, next: NextFunction) => {
  void next;
  console.error(`Local API request failed: ${request.method} ${request.path}`, error);

  if (response.headersSent) return;

  const detail = error instanceof Error && error.message.trim()
    ? error.message
    : "The local API could not complete this request.";

  response.status(500).json({
    error: request.path === "/v1/runs"
      ? `Unable to create the truck run: ${detail}`
      : "The local API could not complete this request.",
  });
});

migrate().then(startDatabaseEventListener).then(() => app.listen(port, "127.0.0.1", () => console.log(`LastMileSaathi API listening on http://127.0.0.1:${port}`))).catch((error) => { console.error("Database migration failed", error); process.exitCode = 1; });
