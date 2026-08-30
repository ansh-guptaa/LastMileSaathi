CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SHIPPER', 'FLEET_OPERATOR', 'DRIVER', 'OPERATIONS_ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_data JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY,
  awb_number TEXT NOT NULL UNIQUE,
  shipper_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL,
  fleet_operator_id TEXT REFERENCES users(id),
  driver_id TEXT REFERENCES users(id),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS shipments_shipper_created_idx ON shipments(shipper_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shipments_fleet_created_idx ON shipments(fleet_operator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shipments_driver_created_idx ON shipments(driver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shipments_status_created_idx ON shipments(status, created_at DESC);

CREATE TABLE IF NOT EXISTS negotiations (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS negotiations_shipment_created_idx ON negotiations(shipment_id, created_at ASC);

CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  driver_id TEXT REFERENCES users(id),
  status TEXT NOT NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vehicles_owner_created_idx ON vehicles(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS truck_runs (
  id UUID PRIMARY KEY,
  fleet_operator_id TEXT NOT NULL REFERENCES users(id),
  vehicle_id TEXT NOT NULL,
  driver_id TEXT REFERENCES users(id),
  shipment_ids UUID[] NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'cancelled')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS truck_runs_one_active_vehicle_idx ON truck_runs(fleet_operator_id, vehicle_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS truck_runs_driver_active_idx ON truck_runs(driver_id, status, started_at DESC);

CREATE TABLE IF NOT EXISTS tracking_events (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tracking_events_shipment_created_idx ON tracking_events(shipment_id, created_at ASC);

CREATE TABLE IF NOT EXISTS warehouse_appointments (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS appointments_shipment_created_idx ON warehouse_appointments(shipment_id, created_at ASC);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  recipient_id TEXT NOT NULL REFERENCES users(id),
  read BOOLEAN NOT NULL DEFAULT FALSE,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx ON notifications(recipient_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  participant_a TEXT NOT NULL REFERENCES users(id),
  participant_b TEXT NOT NULL REFERENCES users(id),
  shipment_ids UUID[] NOT NULL DEFAULT '{}',
  last_message JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (participant_a < participant_b),
  UNIQUE (participant_a, participant_b)
);
CREATE INDEX IF NOT EXISTS chats_participant_a_updated_idx ON chats(participant_a, updated_at DESC);
CREATE INDEX IF NOT EXISTS chats_participant_b_updated_idx ON chats(participant_b, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
  type TEXT NOT NULL CHECK (type IN ('text', 'shipment_update', 'image', 'system')),
  shipment_ref TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_messages_chat_created_idx ON chat_messages(chat_id, created_at ASC);
CREATE INDEX IF NOT EXISTS chat_messages_unread_idx ON chat_messages(chat_id, read, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_snapshots (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- These typed record buckets cover the remaining operational modules while
-- preserving their rich domain-specific fields in JSONB payloads.
CREATE TABLE IF NOT EXISTS drivers (
  id TEXT PRIMARY KEY REFERENCES users(id),
  fleet_operator_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'available',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS rate_cards (
  id UUID PRIMARY KEY,
  fleet_operator_id TEXT NOT NULL REFERENCES users(id),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS commercial_records (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('tender', 'offer', 'rate_confirmation', 'invoice', 'payment', 'dispute')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS compliance_records (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('goods_document', 'readiness', 'eway_draft', 'eway_history', 'dry_run', 'consolidated_eway')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS planning_records (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('route_intent', 'fleet_plan', 'operational_trip', 'load_plan', 'optimization_history', 'benchmark', 'opportunity', 'placement')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS exception_records (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS pod_evidence (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  captured_by TEXT NOT NULL REFERENCES users(id),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS pod_otp_challenges (
  shipment_id UUID PRIMARY KEY REFERENCES shipments(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL REFERENCES users(id),
  code_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS facilities (
  id TEXT PRIMARY KEY,
  owner_id TEXT REFERENCES users(id),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Normalized live logistics modules. These tables intentionally coexist with
-- the legacy JSONB buckets above so existing installations migrate without
-- dropping user data.
ALTER TABLE facilities ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE facilities ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE facilities ADD COLUMN IF NOT EXISTS type TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS facilities_code_unique_idx ON facilities(code) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS facilities_active_idx ON facilities((data->>'isActive'));

CREATE TABLE IF NOT EXISTS dock_doors (
  id UUID PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  door_number TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (facility_id, door_number)
);
CREATE INDEX IF NOT EXISTS dock_doors_facility_status_idx ON dock_doors(facility_id, status);

CREATE TABLE IF NOT EXISTS facility_appointments (
  id UUID PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  dock_door_id UUID REFERENCES dock_doors(id) ON DELETE SET NULL,
  shipment_ids UUID[] NOT NULL DEFAULT '{}',
  run_id UUID REFERENCES truck_runs(id) ON DELETE SET NULL,
  vehicle_id TEXT,
  driver_id TEXT REFERENCES users(id),
  appointment_type TEXT NOT NULL CHECK (appointment_type IN ('PICKUP', 'DELIVERY')),
  status TEXT NOT NULL CHECK (status IN ('REQUESTED', 'CONFIRMED', 'ARRIVED', 'WAITING', 'AT_DOCK', 'LOADING', 'UNLOADING', 'COMPLETED', 'MISSED', 'RESCHEDULE_REQUIRED', 'CANCELLED')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS facility_appointments_facility_updated_idx ON facility_appointments(facility_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS facility_appointments_driver_status_idx ON facility_appointments(driver_id, status);

CREATE TABLE IF NOT EXISTS load_plans (
  id UUID PRIMARY KEY,
  run_id UUID REFERENCES truck_runs(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('FEASIBLE', 'INFEASIBLE', 'REQUIRES_OVERRIDE')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (vehicle_id, version)
);
CREATE INDEX IF NOT EXISTS load_plans_vehicle_created_idx ON load_plans(vehicle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS load_plans_run_created_idx ON load_plans(run_id, created_at DESC);

CREATE TABLE IF NOT EXISTS opportunity_corridors (
  id TEXT PRIMARY KEY,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS opportunity_corridors_updated_idx ON opportunity_corridors(updated_at DESC);

CREATE TABLE IF NOT EXISTS impact_ledgers (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  run_id UUID REFERENCES truck_runs(id) ON DELETE SET NULL,
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS impact_ledgers_user_created_idx ON impact_ledgers(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS fleet_plans (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PLANNED', 'CONFIRMED', 'CANCELLED')),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS fleet_plans_owner_updated_idx ON fleet_plans(owner_id, updated_at DESC);

-- Cached coordinates for the Local Government Directory hierarchy. The
-- uploaded CSV remains authoritative for names/codes; this cache only avoids
-- repeatedly geocoding the same selected subdistrict.
CREATE TABLE IF NOT EXISTS geocoded_locations (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_plans (
  id UUID PRIMARY KEY,
  fleet_plan_id UUID NOT NULL REFERENCES fleet_plans(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL,
  shipment_ids UUID[] NOT NULL DEFAULT '{}',
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vehicle_plans_fleet_plan_idx ON vehicle_plans(fleet_plan_id);

CREATE TABLE IF NOT EXISTS route_intents (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  corridor_id TEXT NOT NULL,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'MATCHED', 'CANCELLED', 'EXPIRED')),
  valid_until TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS route_intents_owner_updated_idx ON route_intents(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS route_intents_match_idx ON route_intents(origin_city, destination_city, status, valid_until);
CREATE UNIQUE INDEX IF NOT EXISTS route_intents_active_vehicle_corridor_idx
  ON route_intents(owner_id, vehicle_id, corridor_id) WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs(created_at DESC);
