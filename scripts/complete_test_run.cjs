const { Pool } = require('pg');
const crypto = require('crypto');

const pool = new Pool({
  connectionString: 'postgresql://lastmilesaathi:local-development-only@127.0.0.1:5432/lastmilesaathi'
});

async function completeRun() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('🚚 Finding active truck run to deliver shipments and update impact ledger...');

    const runRes = await client.query("SELECT * FROM truck_runs WHERE status = 'active' ORDER BY started_at DESC LIMIT 1");
    if (!runRes.rows.length) {
      console.log('No active truck run found.');
      await client.query('ROLLBACK');
      return;
    }

    const run = runRes.rows[0];
    console.log(`Active run: ${run.id} for vehicle ${run.vehicle_id} with ${run.shipment_ids.length} shipments.`);

    // 1. Mark each shipment delivered and add e-POD record
    for (const shipmentId of run.shipment_ids) {
      const shipRes = await client.query("SELECT * FROM shipments WHERE id = $1", [shipmentId]);
      const shipment = shipRes.rows[0];

      const podHash = crypto.createHash('sha256').update(`${shipment.awb_number}-DELIVERED-${Date.now()}`).digest('hex');

      await client.query(
        `UPDATE shipments SET status = 'delivered', data = data || jsonb_build_object('status','delivered','deliveredAt',NOW()::text), updated_at = NOW() WHERE id = $1`,
        [shipmentId]
      );

      const podData = {
        shipmentId,
        runId: run.id,
        signerName: 'Suresh Sharma (Receiving Manager)',
        signatureUrl: 'https://lastmilesaathi.local/signatures/sample-sig.png',
        notes: 'Delivered in good condition, seal verified intact.',
        podHash,
        deliveredAt: new Date().toISOString()
      };

      await client.query(
        `INSERT INTO pod_evidence (id, shipment_id, captured_by, data, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())
         ON CONFLICT (id) DO NOTHING`,
        [crypto.randomUUID(), shipmentId, run.driver_id || 'EyRPmDenpHVSEjWr5PocGTn52dI2', podData]
      );
      console.log(`✅ Shipment ${shipment.awb_number} marked DELIVERED with e-POD hash: ${podHash.slice(0, 16)}...`);
    }

    // 2. Complete any dock appointments for this run
    await client.query(
      "UPDATE facility_appointments SET status = 'COMPLETED', updated_at = NOW() WHERE (run_id = $1 OR shipment_ids && $2::uuid[]) AND status NOT IN ('COMPLETED','CANCELLED')",
      [run.id, run.shipment_ids]
    );

    // 3. Close the truck run and calculate live impact
    const runData = typeof run.data === 'string' ? JSON.parse(run.data) : run.data;
    const actualDistanceKm = Number(runData.totalDistanceKm || 1517);
    const emptyKmReduced = 420; // 420 km empty return converted to consolidated backhaul
    const baselineDistanceKm = actualDistanceKm + emptyKmReduced;
    const revenue = 71500; // Sum of the 4 shipment rates
    const carrierCost = 48000;
    const carrierContribution = revenue - carrierCost;
    const carbonKgAvoided = emptyKmReduced * 0.82;

    await client.query(
      `UPDATE truck_runs SET status = 'completed', completed_at = NOW(), data = data || jsonb_build_object('currentGps', jsonb_build_object('speedKmh', 0, 'updatedAt', NOW()::text)) WHERE id = $1`,
      [run.id]
    );

    await client.query(
      `UPDATE vehicles SET status = 'available', data = data || jsonb_build_object('status','available'), updated_at = NOW() WHERE id = $1`,
      [run.vehicle_id]
    );

    // Insert Impact Ledger entry for Fleet Operator
    const impactData = {
      baselineDistanceKm,
      actualDistanceKm,
      emptyKmReduced,
      carbonKgAvoided,
      carrierContribution,
      totalSpend: revenue,
      onTime: true,
      deliveredShipmentCount: run.shipment_ids.length
    };

    await client.query(
      `INSERT INTO impact_ledgers (id, user_id, run_id, data, created_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [crypto.randomUUID(), run.fleet_operator_id, run.id, impactData]
    );

    // Insert Impact Ledger entry for Shipper
    const shipperId = 'zukZlDHWNDZkZGErubp8yhmV3WW2';
    await client.query(
      `INSERT INTO impact_ledgers (id, user_id, run_id, data, created_at)
       VALUES ($1, $2, $3, $4, NOW())`,
      [crypto.randomUUID(), shipperId, run.id, { ...impactData, carrierContribution: 0 }]
    );

    // Generate commercial records (rate confirmations)
    for (const shipmentId of run.shipment_ids) {
      await client.query(
        `INSERT INTO commercial_records (id, owner_id, shipment_id, kind, data, created_at)
         VALUES ($1, $2, $3, 'rate_confirmation', $4, NOW())`,
        [
          crypto.randomUUID(),
          run.fleet_operator_id,
          shipmentId,
          { runId: run.id, amount: 17875, settlementStatus: 'PAYABLE', description: 'Consolidated backhaul settlement ready' }
        ]
      );
    }

    await client.query('COMMIT');
    console.log(`🎉 Run ${run.id} CLOSED successfully!`);
    console.log(`📊 Impact metrics recorded:`);
    console.log(`   - Baseline Distance: ${baselineDistanceKm} km`);
    console.log(`   - Actual Distance: ${actualDistanceKm} km`);
    console.log(`   - Empty km Converted: ${emptyKmReduced} km`);
    console.log(`   - Carbon Avoided: ${carbonKgAvoided.toFixed(1)} kg CO2e`);
    console.log(`   - Carrier Contribution: ₹${carrierContribution.toLocaleString('en-IN')}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Run completion error:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

completeRun();
