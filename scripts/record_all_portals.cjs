const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const DOM_DIR = path.resolve(__dirname, '../DOM');
const RECORDINGS_DIR = path.join(DOM_DIR, 'recordings');

if (!fs.existsSync(RECORDINGS_DIR)) {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function recordShipper(browser) {
  console.log('🎬 Recording 1/4: Shipper Portal Walkthrough (Live Impact Ledger & MSME Features)...');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RECORDINGS_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();

  await page.goto('http://localhost:5173/');
  await page.waitForLoadState('networkidle');
  await sleep(1500);

  // Login as Shipper
  await page.fill('input[type="email"]', 'shipper.test@lastmilesaathi.local');
  await page.fill('input[type="password"]', 'TestPassword@123');
  await sleep(1000);
  await page.click('button:has-text("Log in with email")');
  await page.waitForSelector('button:has-text("Marketplace")', { timeout: 15000 });
  await sleep(2500);

  // Dashboard
  await page.click('button:has-text("Dashboard")');
  await sleep(3000);

  // Marketplace
  await page.click('button:has-text("Marketplace")');
  await sleep(3000);

  // Warehouse Scheduling
  await page.click('button:has-text("Warehouse Scheduling")');
  await sleep(3000);

  // Select Raipur facility
  const facilitySelect = page.locator('select').first();
  if (await facilitySelect.isVisible()) {
    await facilitySelect.selectOption({ label: 'Raipur Logistics Park 1 · Raipur' }).catch(() => {});
    await sleep(2500);
  }

  // Quotes & Payments
  await page.click('button:has-text("Quotes & Payments")');
  await sleep(3000);

  // Impact Ledger (Highlighting 21.7% empty-km reduction and carbon avoidance)
  await page.click('button:has-text("Impact")');
  await sleep(4500);

  // My Profile
  await page.click('button:has-text("My Profile")');
  await sleep(2500);

  await page.close();
  await context.close();
  const videoPath = await page.video().path();
  const targetVideo = path.join(DOM_DIR, '01_shipper_portal_walkthrough.webm');
  fs.copyFileSync(videoPath, targetVideo);
  console.log(`✅ Saved Shipper video: ${targetVideo}`);
}

async function recordFleet(browser) {
  console.log('🎬 Recording 2/4: Fleet Operator Portal Walkthrough (Smart Dispatch, Leaflet Map, 3D Load Plan)...');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RECORDINGS_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();

  await page.goto('http://localhost:5173/');
  await sleep(1500);

  // Login as Fleet Operator
  await page.fill('input[type="email"]', 'fleet.test@lastmilesaathi.local');
  await page.fill('input[type="password"]', 'TestPassword@123');
  await sleep(1000);
  await page.click('button:has-text("Log in with email")');
  await page.waitForSelector('button:has-text("Smart Dispatch")', { timeout: 15000 });
  await sleep(2500);

  // Manage Fleets (LGD Cascade)
  await page.click('button:has-text("Manage fleets")');
  await sleep(3500);

  // Fleet & Routes
  await page.click('button:has-text("Fleet & routes")');
  await sleep(3500);

  // Smart Dispatch (Multi-shipment route on Leaflet Map)
  await page.click('button:has-text("Smart Dispatch")');
  await sleep(4000);

  // Load Plan (3D bin packing, axle balance, loading instructions)
  await page.click('button:has-text("Load plan")');
  await sleep(4500);

  // Opportunity Intelligence (27 corridors)
  await page.click('button:has-text("Opportunity intelligence")');
  await sleep(4000);

  // Warehouse Scheduling
  await page.click('button:has-text("Warehouse Scheduling")');
  await sleep(2500);

  // Profile
  await page.click('button:has-text("My Profile")');
  await sleep(2500);

  await page.close();
  await context.close();
  const videoPath = await page.video().path();
  const targetVideo = path.join(DOM_DIR, '02_fleet_operator_portal_walkthrough.webm');
  fs.copyFileSync(videoPath, targetVideo);
  console.log(`✅ Saved Fleet Operator video: ${targetVideo}`);
}

async function recordDriver(browser) {
  console.log('🎬 Recording 3/4: Driver Portal Walkthrough (Assigned Run, Stop Manifest, e-POD)...');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RECORDINGS_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();

  await page.goto('http://localhost:5173/');
  await sleep(1500);

  // Login as Driver
  await page.fill('input[type="email"]', 'driver.test@lastmilesaathi.local');
  await page.fill('input[type="password"]', 'TestPassword@123');
  await sleep(1000);
  await page.click('button:has-text("Log in with email")');
  await page.waitForSelector('button:has-text("Driver")', { timeout: 15000 });
  await sleep(2500);

  // Driver Console Manifest & Leaflet Map
  await page.click('button:has-text("Driver")');
  await sleep(3500);

  // Inspect Shipments Tab
  const shipTab = page.locator('button:has-text("Shipments")');
  if (await shipTab.isVisible()) {
    await shipTab.click();
    await sleep(3500);
  }

  // Warehouse Scheduling
  await page.click('button:has-text("Warehouse Scheduling")');
  await sleep(2500);

  // Chat
  await page.click('button:has-text("Chat")');
  await sleep(2500);

  // Profile
  await page.click('button:has-text("My Profile")');
  await sleep(2000);

  await page.close();
  await context.close();
  const videoPath = await page.video().path();
  const targetVideo = path.join(DOM_DIR, '03_driver_portal_walkthrough.webm');
  fs.copyFileSync(videoPath, targetVideo);
  console.log(`✅ Saved Driver video: ${targetVideo}`);
}

async function recordOperations(browser) {
  console.log('🎬 Recording 4/4: Operations Admin Portal Walkthrough (Dispatch, E-Way, Benchmark, Chat)...');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: RECORDINGS_DIR, size: { width: 1280, height: 720 } }
  });
  const page = await context.newPage();

  await page.goto('http://localhost:5173/');
  await sleep(1500);

  // Login as Ops Admin
  await page.fill('input[type="email"]', 'ops.test@lastmilesaathi.local');
  await page.fill('input[type="password"]', 'TestPassword@123');
  await sleep(1000);
  await page.click('button:has-text("Log in with email")');
  await page.waitForSelector('button:has-text("Dispatch")', { timeout: 15000 });
  await sleep(2500);

  // Dispatch Board
  await page.click('button:has-text("Dispatch")');
  await sleep(3000);

  // Exceptions
  await page.click('button:has-text("Exceptions")');
  await sleep(2500);

  // E-Way Dry Run Compliance
  await page.click('button:has-text("E-way dry run")');
  await sleep(3500);

  // Benchmark Lab
  await page.click('button:has-text("Benchmark lab")');
  await sleep(2500);
  const benchBtn = page.locator('button:has-text("Run benchmark")');
  if (await benchBtn.isVisible()) {
    await benchBtn.click();
    await sleep(4000);
  }

  // Activity Center
  await page.click('button:has-text("Activity center")');
  await sleep(3000);

  // Impact
  await page.click('button:has-text("Impact")');
  await sleep(4000);

  // Chat
  await page.click('button:has-text("Chat")');
  await sleep(2500);
  const contactBtn = page.locator('button:has-text("Ansh Gupta")').first();
  if (await contactBtn.isVisible()) {
    await contactBtn.click();
    await sleep(2500);
  }

  // Profile Settings
  await page.click('button:has-text("My Profile")');
  await sleep(2500);

  await page.close();
  await context.close();
  const videoPath = await page.video().path();
  const targetVideo = path.join(DOM_DIR, '04_operations_admin_portal_walkthrough.webm');
  fs.copyFileSync(videoPath, targetVideo);
  console.log(`✅ Saved Operations Admin video: ${targetVideo}`);
}

async function runAll() {
  console.log('🚀 Starting Full Evaluation Video Recording Suite...');
  const browser = await chromium.launch({ headless: true });

  try {
    await recordShipper(browser);
    await recordFleet(browser);
    await recordDriver(browser);
    await recordOperations(browser);
    console.log('\n🎉 ALL 4 MASTER VIDEOS SUCCESSFULLY RECORDED IN DOM/ FOLDER!');
  } finally {
    await browser.close();
  }
}

runAll().catch((err) => {
  console.error('Recording execution error:', err);
  process.exit(1);
});
