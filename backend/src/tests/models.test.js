import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import User from '../models/User.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Location from '../models/Location.js';

const ids = {
  user: new mongoose.Types.ObjectId(),
  hospital: new mongoose.Types.ObjectId(),
  driver: new mongoose.Types.ObjectId(),
  ambulance: new mongoose.Types.ObjectId(),
  booking: new mongoose.Types.ObjectId()
};

const validHospital = (overrides = {}) => new Hospital({
  name: 'City General Hospital',
  ownerUser: ids.user,
  address: '12 Main Road',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411001',
  contactPhone: '+912012345678',
  latitude: 18.5204,
  longitude: 73.8567,
  ...overrides
});

const indexOptions = (model, name) => model.schema.indexes().find(([, options]) => options.name === name)?.[1];

describe('core database models', () => {
  beforeEach(() => {
    jest.spyOn(User, 'exists').mockResolvedValue({ _id: ids.user });
    jest.spyOn(Hospital, 'exists').mockResolvedValue({ _id: ids.hospital });
    jest.spyOn(Driver, 'exists').mockResolvedValue({ _id: ids.driver });
    jest.spyOn(Ambulance, 'exists').mockResolvedValue({ _id: ids.ambulance });
    jest.spyOn(Booking, 'exists').mockResolvedValue({ _id: ids.booking });
  });

  afterEach(() => jest.restoreAllMocks());

  test('validates a Hospital and requires an existing HOSPITAL owner', async () => {
    await expect(validHospital().validate()).resolves.toBeUndefined();

    User.exists.mockResolvedValueOnce(null);
    const invalidOwner = await validHospital().validate().catch((error) => error);
    expect(invalidOwner.errors.ownerUser).toBeDefined();
  });

  test('rejects missing Hospital fields, invalid coordinates, and approval values', async () => {
    const missing = await new Hospital().validate().catch((error) => error);
    expect(missing.errors.name).toBeDefined();
    expect(missing.errors.ownerUser).toBeDefined();
    expect(missing.errors.latitude).toBeDefined();

    const invalid = await validHospital({ latitude: 91, approvalStatus: 'LIVE' }).validate().catch((error) => error);
    expect(invalid.errors.latitude).toBeDefined();
    expect(invalid.errors.approvalStatus).toBeDefined();
  });

  test('validates Driver User role and default profile state without storing credentials', async () => {
    const driver = new Driver({ user: ids.user, displayName: 'Sam Driver' });
    await expect(driver.validate()).resolves.toBeUndefined();
    expect(driver.licenceVerificationStatus).toBe('NOT_SUBMITTED');
    expect(driver.employmentStatus).toBe('INACTIVE');
    expect(Driver.schema.path('password')).toBeUndefined();
    expect(Driver.schema.path('user').options.select).toBe(false);
    expect(Driver.schema.path('licenceVerificationStatus').options.select).toBe(false);

    User.exists.mockResolvedValueOnce(null);
    const invalid = await new Driver({ user: ids.user, displayName: 'Sam Driver' }).validate().catch((error) => error);
    expect(invalid.errors.user).toBeDefined();
  });

  test('validates Ambulance category, facilities, references, and status combinations', async () => {
    const ambulance = new Ambulance({
      registrationNumber: 'mh-12-ab-1234',
      hospital: ids.hospital,
      category: 'BLS',
      facilities: ['OXYGEN', 'FIRST_AID'],
      operationalStatus: 'READY',
      availabilityStatus: 'AVAILABLE',
      isActive: true
    });
    await expect(ambulance.validate()).resolves.toBeUndefined();
    expect(ambulance.registrationNumber).toBe('MH-12-AB-1234');

    const invalidEnum = await new Ambulance({
      registrationNumber: 'A-1', hospital: ids.hospital, category: 'BASIC', facilities: ['LASER']
    }).validate().catch((error) => error);
    expect(invalidEnum.errors.category).toBeDefined();
    expect(Object.keys(invalidEnum.errors).some((path) => path.startsWith('facilities'))).toBe(true);

    const invalidCombination = await new Ambulance({
      registrationNumber: 'A-2', hospital: ids.hospital, category: 'BLS',
      operationalStatus: 'MAINTENANCE', availabilityStatus: 'AVAILABLE', isActive: true
    }).validate().catch((error) => error);
    expect(invalidCombination.errors.availabilityStatus).toBeDefined();

    Hospital.exists.mockResolvedValueOnce(null);
    const missingHospital = await new Ambulance({
      registrationNumber: 'A-3', hospital: ids.hospital, category: 'BLS'
    }).validate().catch((error) => error);
    expect(missingHospital.errors.hospital).toBeDefined();
  });

  test('validates Booking references, GeoJSON pickup, default status, and reservation key', async () => {
    const booking = new Booking({
      user: ids.user,
      ambulance: ids.ambulance,
      destinationHospital: ids.hospital,
      requestedCategory: 'BLS',
      pickup: {
        description: '12 River Street',
        location: { type: 'Point', coordinates: [73.8567, 18.5204] }
      }
    });
    await booking.validate();
    expect(booking.status).toBe('PENDING');
    expect(booking.bookingReference).toMatch(/^MA-[A-F0-9]{12}$/);
    expect(booking.activeAmbulance).toEqual(ids.ambulance);

    const invalidCoordinates = await new Booking({
      user: ids.user, ambulance: ids.ambulance, destinationHospital: ids.hospital,
      requestedCategory: 'BLS', status: 'FINISHED',
      pickup: { description: 'Invalid coordinate', location: { type: 'Point', coordinates: [181, 91] } }
    }).validate().catch((error) => error);
    expect(invalidCoordinates.errors.status).toBeDefined();
    expect(invalidCoordinates.errors['pickup.location.coordinates']).toBeDefined();

    const terminal = new Booking({
      user: ids.user, ambulance: ids.ambulance, destinationHospital: ids.hospital,
      requestedCategory: 'BLS', status: 'CANCELLED',
      pickup: { description: '12 River Street', location: { type: 'Point', coordinates: [73.8567, 18.5204] } }
    });
    await terminal.validate();
    expect(terminal.activeAmbulance).toBeUndefined();
  });

  test('validates Location GeoJSON structure, coordinate ranges, and references', async () => {
    const location = new Location({
      ambulance: ids.ambulance,
      driver: ids.driver,
      location: { type: 'Point', coordinates: [73.8567, 18.5204] }
    });
    await expect(location.validate()).resolves.toBeUndefined();
    expect(location.recordedAt).toBeInstanceOf(Date);

    const invalid = await new Location({
      ambulance: ids.ambulance,
      driver: ids.driver,
      location: { type: 'LineString', coordinates: [73.8567, 18.5204] }
    }).validate().catch((error) => error);
    expect(invalid.errors['location.type']).toBeDefined();

    const invalidRange = await new Location({
      ambulance: ids.ambulance,
      driver: ids.driver,
      location: { type: 'Point', coordinates: [-181, 95] }
    }).validate().catch((error) => error);
    expect(invalidRange.errors['location.coordinates']).toBeDefined();
  });

  test('declares unique identity and booking reservation indexes', () => {
    expect(indexOptions(Hospital, 'hospital_facility_unique')).toMatchObject({ unique: true });
    expect(indexOptions(Driver, 'driver_user_unique')).toMatchObject({ unique: true });
    expect(indexOptions(Driver, 'driver_ambulance_unique')).toMatchObject({ unique: true, sparse: true });
    expect(indexOptions(Ambulance, 'ambulance_registration_unique')).toMatchObject({ unique: true });
    expect(indexOptions(Ambulance, 'ambulance_driver_unique')).toMatchObject({ unique: true, sparse: true });
    expect(indexOptions(Booking, 'booking_reference_unique')).toMatchObject({ unique: true });
    expect(indexOptions(Booking, 'one_active_booking_per_ambulance')).toMatchObject({ unique: true, sparse: true });
    expect(indexOptions(Booking, 'booking_idempotency_unique')).toMatchObject({ unique: true });
    expect(indexOptions(Location, 'location_geo')).toBeDefined();
    expect(Location.schema.indexes().some(([keys]) => keys.location === '2dsphere')).toBe(true);
  });
});
