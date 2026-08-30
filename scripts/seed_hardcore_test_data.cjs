const { Pool } = require('pg');
const crypto = require('crypto');

const pool = new Pool({
  connectionString: 'postgresql://lastmilesaathi:local-development-only@127.0.0.1:5432/lastmilesaathi'
});

const SHIPPER_ID = 'zukZlDHWNDZkZGErubp8yhmV3WW2'; // shipper.test@lastmilesaathi.local
const FLEET_ID = 'sOiEpff6lrOi8V4xaivoD8vUQh82';   // fleet.test@lastmilesaathi.local
const DRIVER_ID = 'EyRPmDenpHVSEjWr5PocGTn52dI2'; // driver.test@lastmilesaathi.local
const OPS_ID = 'MRIFki8hEPUpYCelflaikYWZ2Kg1';    // ops.test@lastmilesaathi.local

const TEST_SHIPMENTS = [
  {
    awb: 'LMS0000000801',
    shipper: 'Bhilai Steel & Casting Ltd',
    commodity: 'Machined Steel Flanges',
    cargoClass: 'general',
    weightKg: 2400,
    volumeM3: 6.5,
    pickup: {
      city: 'Bhilai',
      line1: 'Industrial Growth Centre, Borai, Bhilai',
      state: 'Chhattisgarh',
      pincode: '491001',
      lat: 21.2144,
      lng: 81.3806,
      formattedAddress: 'Bhilai Industrial Growth Centre, Borai, Chhattisgarh'
    },
    delivery: {
      city: 'Bhandara',
      line1: 'MIDC Industrial Area, Bhandara',
      state: 'Maharashtra',
      pincode: '441904',
      lat: 21.1714,
      lng: 79.6528,
      formattedAddress: 'MIDC Industrial Area, Bhandara, Maharashtra'
    },
    rate: 18500,
    packages: [
      { id: 'pkg-1', packageType: 'PALLET', quantity: 4, lengthCm: 120, widthCm: 100, heightCm: 110, weightKg: 600, stackable: true, maxStackWeightKg: 1200, orientationPolicy: 'UPRIGHT_ONLY' }
    ]
  },
  {
    awb: 'LMS0000000802',
    shipper: 'Raipur Precision Gears',
    commodity: 'Automotive Transmission Gears',
    cargoClass: 'fragile',
    weightKg: 1800,
    volumeM3: 5.2,
    pickup: {
      city: 'Raipur',
      line1: 'Urla Industrial Complex, Raipur',
      state: 'Chhattisgarh',
      pincode: '492003',
      lat: 21.2989,
      lng: 81.5977,
      formattedAddress: 'Urla Industrial Complex, Raipur, Chhattisgarh'
    },
    delivery: {
      city: 'Nagpur',
      line1: 'Butibori Industrial Area, Nagpur',
      state: 'Maharashtra',
      pincode: '441122',
      lat: 20.9238,
      lng: 78.9866,
      formattedAddress: 'Butibori Industrial Area, Nagpur, Maharashtra'
    },
    rate: 16200,
    packages: [
      { id: 'pkg-2', packageType: 'CRATE', quantity: 3, lengthCm: 100, widthCm: 90, heightCm: 80, weightKg: 600, stackable: true, maxStackWeightKg: 1000, orientationPolicy: 'UPRIGHT_ONLY' }
    ]
  },
  {
    awb: 'LMS0000000803',
    shipper: 'Durg Electrical Enclosures',
    commodity: 'Industrial Control Panels',
    cargoClass: 'general',
    weightKg: 1500,
    volumeM3: 8.0,
    pickup: {
      city: 'Durg',
      line1: 'Light Industrial Area, Bhilai-Durg',
      state: 'Chhattisgarh',
      pincode: '491001',
      lat: 21.1904,
      lng: 81.2849,
      formattedAddress: 'Light Industrial Area, Durg, Chhattisgarh'
    },
    delivery: {
      city: 'Nagpur',
      line1: 'Hingna Industrial Estate, Nagpur',
      state: 'Maharashtra',
      pincode: '440016',
      lat: 21.1077,
      lng: 78.9877,
      formattedAddress: 'Hingna Industrial Estate, Nagpur, Maharashtra'
    },
    rate: 14800,
    packages: [
      { id: 'pkg-3', packageType: 'PALLET', quantity: 2, lengthCm: 140, widthCm: 110, heightCm: 130, weightKg: 750, stackable: false, orientationPolicy: 'UPRIGHT_ONLY' }
    ]
  },
  {
    awb: 'LMS0000000804',
    shipper: 'Rajnandgaon Agro Logistics',
    commodity: 'Processed Soybean Meal',
    cargoClass: 'food',
    weightKg: 3200,
    volumeM3: 9.5,
    pickup: {
      city: 'Rajnandgaon',
      line1: 'Agro Industrial Processing Zone, Rajnandgaon',
      state: 'Chhattisgarh',
      pincode: '491441',
      lat: 21.0974,
      lng: 81.0392,
      formattedAddress: 'Agro Industrial Zone, Rajnandgaon, Chhattisgarh'
    },
    delivery: {
      city: 'Nagpur',
      line1: 'Kalamna Wholesale Market, Nagpur',
      state: 'Maharashtra',
      pincode: '440035',
      lat: 21.1733,
      lng: 79.1415,
      formattedAddress: 'Kalamna Market, Nagpur, Maharashtra'
    },
    rate: 22000,
    packages: [
      { id: 'pkg-4', packageType: 'BAGS_PALLETIZED', quantity: 4, lengthCm: 120, widthCm: 100, heightCm: 120, weightKg: 800, stackable: true, maxStackWeightKg: 1600, orientationPolicy: 'UPRIGHT_ONLY' }
    ]
  }
];

async function seedData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('🌱 Seeding realistic test shipments & awarded negotiations for testing...');

    // 1. Ensure test fleet vehicle exists
    const vehicleId = 'e79de758-12bf-4c75-8f1f-1301f8e7ad87';
    const vehicleData = {
      make: 'Saathi Fast Cargo',
      type: 'open-truck',
      registration: 'CG 04 LM 8899',
      status: 'available',
      ownerId: FLEET_ID,
      driverId: DRIVER_ID,
      capacity: {
        weightKg: 10000,
        volumeM3: 30,
        lengthCm: 600,
        widthCm: 220,
        heightCm: 220
      },
      currentLocation: {
        lat: 21.2514,
        lng: 81.6296,
        city: 'Raipur',
        state: 'Chhattisgarh',
        formattedAddress: 'Raipur Industrial Area, Chhattisgarh'
      },
      route: {
        start: {
          lat: 21.2514,
          lng: 81.6296,
          name: 'Raipur, Chhattisgarh',
          address: { city: 'Raipur', state: 'Chhattisgarh', formattedAddress: 'Raipur, Chhattisgarh' }
        },
        end: {
          lat: 21.1458,
          lng: 79.0882,
          name: 'Nagpur, Maharashtra',
          address: { city: 'Nagpur', state: 'Maharashtra', formattedAddress: 'Nagpur, Maharashtra' }
        },
        departAt: Date.now() + 2 * 3600 * 1000,
        finishBy: Date.now() + 18 * 3600 * 1000,
        baseRouteKm: 285,
        maxDetourKm: 60
      }
    };

    await client.query(
      `INSERT INTO vehicles (id, owner_id, driver_id, status, data, updated_at)
       VALUES ($1, $2, $3, 'available', $4, NOW())
       ON CONFLICT (id) DO UPDATE SET owner_id = $2, driver_id = $3, status = 'available', data = $4, updated_at = NOW()`,
      [vehicleId, FLEET_ID, DRIVER_ID, vehicleData]
    );
    console.log(`✅ Fleet vehicle verified: CG 04 LM 8899 (Capacity: 10 t, 30 m³)`);

    // 2. Insert shipments & negotiations
    for (const spec of TEST_SHIPMENTS) {
      const shipmentId = crypto.randomUUID();
      const shipmentData = {
        shipper: spec.shipper,
        commodity: spec.commodity,
        cargoClass: spec.cargoClass,
        pickup: {
          ...spec.pickup,
          country: 'IN',
          contactName: spec.shipper,
          contactPhone: '9893012345'
        },
        delivery: {
          ...spec.delivery,
          country: 'IN',
          contactName: 'Warehouse Logistics Manager',
          contactPhone: '9822054321'
        },
        package: {
          type: 'pallet',
          weightKg: spec.weightKg,
          volumeM3: spec.volumeM3,
          lengthCm: 120,
          widthCm: 100,
          heightCm: 110,
          quantity: 1,
          declaredValue: spec.rate * 8,
          hsn: '73072900',
          cargoUnits: spec.packages
        },
        timing: {
          requestedPickupDate: '2026-08-26',
          requestedPickupSlot: 'morning',
          estimatedDeliveryDate: '2026-08-26'
        },
        pricing: {
          paymentMode: 'credit',
          estimatedCost: spec.rate
        },
        shipperId: SHIPPER_ID,
        awardedFleetId: FLEET_ID,
        driverId: DRIVER_ID,
        status: 'pickup_scheduled'
      };

      // Insert shipment in 'pickup_scheduled' status with awarded_fleet_id set to our test fleet
      await client.query(
        `INSERT INTO shipments (id, shipper_id, fleet_operator_id, driver_id, awb_number, status, data, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'pickup_scheduled', $6, NOW(), NOW())`,
        [shipmentId, SHIPPER_ID, FLEET_ID, DRIVER_ID, spec.awb, shipmentData]
      );

      // Insert matching agreed negotiation record
      const negId = crypto.randomUUID();
      const negData = {
        shipmentId,
        fleetOperatorId: FLEET_ID,
        status: 'accepted',
        agreedRate: spec.rate,
        offers: [
          { id: 'off-1', offeredBy: 'shipper', amount: spec.rate * 0.95, createdAt: new Date().toISOString() },
          { id: 'off-2', offeredBy: 'fleet', amount: spec.rate, status: 'accepted', createdAt: new Date().toISOString() }
        ]
      };

      await client.query(
        `INSERT INTO negotiations (id, shipment_id, data, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW())`,
        [negId, shipmentId, negData]
      );

      console.log(`✅ Ingested shipment ${spec.awb} (${spec.commodity}, ${spec.weightKg} kg, ${spec.pickup.city} -> ${spec.delivery.city}) awarded to fleet!`);
    }

    await client.query('COMMIT');
    console.log('🎉 Full lifecycle test data ingestion complete!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seeding error:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

seedData();
