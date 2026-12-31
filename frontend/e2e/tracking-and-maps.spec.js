import { test, expect } from '@playwright/test';

const mockUser = (role) => ({
  id: '507f1f77bcf86cd799439011',
  name: `Test ${role}`,
  email: `${role.toLowerCase()}@example.com`,
  role,
  isActive: true,
  isVerified: true
});

const mockHospital = {
  id: '507f1f77bcf86cd799439021',
  name: 'City Care Hospital',
  city: 'Pune',
  address: '12 MG Road',
  approvalStatus: 'APPROVED',
  latitude: 18.5314,
  longitude: 73.8446
};

const mockBooking = {
  id: '507f1f77bcf86cd799439031',
  bookingReference: 'MA-E2E-0001',
  status: 'IN_PROGRESS',
  requestedCategory: 'BLS',
  destinationHospitalId: mockHospital.id,
  pickup: {
    description: 'Main Gate, Shivajinagar',
    location: { type: 'Point', coordinates: [73.8567, 18.5204] }
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

const fulfillJson = (route, data, status = 200) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify({ success: true, data })
});

const stubExternalTiles = async (page) => {
  // Prevent public tile server hammering during automated tests.
  await page.route('https://*.tile.openstreetmap.org/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    )
  }));
};

test.describe('Leaflet maps and real-time tracking UI', () => {
  test.beforeEach(async ({ page }) => {
    await stubExternalTiles(page);
    await page.route('**/socket.io/**', (route) => route.abort());
  });

  test('Patient BookingPage renders interactive Leaflet map and ambulance search markers', async ({ page }) => {
    await page.route('**/api/auth/me', (route) => fulfillJson(route, { user: mockUser('PATIENT') }));
    await page.route('**/api/hospitals**', (route) => fulfillJson(route, { items: [mockHospital] }));
    await page.route('**/api/ambulances/search**', (route) => fulfillJson(route, {
      items: [{
        id: '507f1f77bcf86cd799439041',
        category: 'BLS',
        facilities: ['OXYGEN'],
        distanceKm: 1.4,
        location: { latitude: 18.526, longitude: 73.852, recordedAt: new Date().toISOString() },
        hospital: mockHospital
      }]
    }));

    await page.goto('/patient/book');
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom out' })).toBeVisible();

    await page.getByLabel('Pickup description').fill('FC Road Entrance');
    await page.getByLabel('Latitude').fill('18.5204');
    await page.getByLabel('Longitude').fill('73.8567');
    await page.getByLabel('Destination hospital').selectOption(mockHospital.id);
    await page.getByRole('button', { name: /find available ambulances/i }).click();

    await expect(page.getByText('BLS Ambulance')).toBeVisible();
    await expect(page.getByText(/1\.4 km straight-line away/i)).toBeVisible();
    await expect(page.locator('.map-marker-ambulance')).toBeVisible();
    await expect(page.locator('.map-marker-hospital')).toBeVisible();
    await expect(page.locator('.map-marker-pickup')).toBeVisible();
  });

  test('BookingDetailsPage shows polling fallback, stale alert, and OSRM route/ETA', async ({ page }) => {
    const staleTimestamp = new Date(Date.now() - 120_000).toISOString();
    await page.route('**/api/auth/me', (route) => fulfillJson(route, { user: mockUser('PATIENT') }));
    await page.route(`**/api/bookings/${mockBooking.id}`, (route) => fulfillJson(route, { booking: mockBooking }));
    await page.route(`**/api/hospitals/${mockHospital.id}`, (route) => fulfillJson(route, { hospital: mockHospital }));
    await page.route(`**/api/tracking/bookings/${mockBooking.id}/location`, (route) => fulfillJson(route, {
      location: {
        latitude: 18.5245,
        longitude: 73.8512,
        accuracy: 18,
        speed: 8.5,
        recordedAt: staleTimestamp,
        isStale: true
      }
    }));
    await page.route('https://router.project-osrm.org/route/v1/driving/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ routes: [{ distance: 4200, duration: 600, geometry: { coordinates: [[73.8512, 18.5245], [73.8567, 18.5204]] } }] })
    }));

    await page.goto(`/patient/bookings/${mockBooking.id}`);
    await expect(page.getByText(mockBooking.bookingReference)).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByTestId('ambulance-coords')).toHaveText('18.52450, 73.85120');
    await expect(page.getByTestId('location-freshness')).toContainText(/stale/i);
    await expect(page.getByTestId('connection-status')).toContainText(/polling fallback/i);
    await expect(page.getByText(/Road route distance:/i)).toBeVisible();
    await expect(page.getByText(/Estimated arrival:/i)).toBeVisible();
    await expect(page.locator('.map-marker-ambulance.map-marker-stale')).toBeVisible();
  });

  test('DriverDashboardPage handles Geolocation permission failure and displays active trip map', async ({ page }) => {
    await page.addInitScript(() => {
      const deniedError = { code: 1, message: 'User denied Geolocation' };
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          watchPosition: (_ok, err) => { setTimeout(() => err(deniedError), 10); return 1; },
          getCurrentPosition: (_ok, err) => setTimeout(() => err(deniedError), 10),
          clearWatch: () => {}
        }
      });
    });

    await page.route('**/api/auth/me', (route) => fulfillJson(route, { user: mockUser('DRIVER') }));
    await page.route('**/api/drivers/me', (route) => fulfillJson(route, {
      driver: {
        id: '507f1f77bcf86cd799439051',
        displayName: 'Driver One',
        employmentStatus: 'ACTIVE',
        licenceVerificationStatus: 'VERIFIED',
        assignedAmbulance: { id: '507f1f77bcf86cd799439041', registrationNumber: 'MH12AB1234', category: 'BLS' }
      }
    }));
    await page.route('**/api/bookings**', (route) => fulfillJson(route, { items: [mockBooking] }));
    await page.route(`**/api/hospitals/${mockHospital.id}`, (route) => fulfillJson(route, { hospital: mockHospital }));

    await page.goto('/driver');
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByText(/Location permission denied/i)).toBeVisible();
    await expect(page.locator('.map-marker-pickup')).toBeVisible();
    await expect(page.locator('.map-marker-hospital')).toBeVisible();
  });

  test('AdminDashboardPage renders overview, live monitor, and avoids horizontal overflow', async ({ page }) => {
    await page.route('**/api/auth/me', (route) => fulfillJson(route, { user: mockUser('ADMIN') }));
    await page.route('**/api/admin/overview', (route) => fulfillJson(route, {
      overview: { users: 12, drivers: 4, hospitals: 3, ambulances: 5, bookings: 8, activeBookings: 2, completedBookings: 5, cancelledBookings: 1 }
    }));
    await page.route('**/api/hospitals**', (route) => fulfillJson(route, { items: [mockHospital] }));
    await page.route('**/api/admin/drivers', (route) => fulfillJson(route, { items: [] }));
    await page.route('**/api/bookings**', (route) => fulfillJson(route, { items: [mockBooking] }));

    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
    await expect(page.getByText('Live operations monitor')).toBeVisible();
    await expect(page.getByText(mockHospital.name)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});
