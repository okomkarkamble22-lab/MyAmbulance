// Creates the four role accounts and one dispatch-ready ambulance in an isolated
// test database. This script deliberately refuses every database name that does
// not end in "_test".
import mongoose from 'mongoose';
import environment from '../config/environment.js';
import { connectDatabase } from '../config/db.js';
import User, { USER_ROLES } from '../models/User.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';

const TEST_ACCOUNTS = Object.freeze({
  admin: { email: 'test.admin@myambulance.test', name: 'Test Admin', role: USER_ROLES.ADMIN, passwordEnv: 'TEST_ADMIN_PASSWORD' },
  driver: { email: 'test.driver@myambulance.test', name: 'Test Driver', role: USER_ROLES.DRIVER, passwordEnv: 'TEST_DRIVER_PASSWORD' },
  patient: { email: 'test.user@myambulance.test', name: 'Test User', role: USER_ROLES.PATIENT, passwordEnv: 'TEST_USER_PASSWORD' },
  hospital: { email: 'test.hospital@myambulance.test', name: 'Test Hospital Account', role: USER_ROLES.HOSPITAL, passwordEnv: 'TEST_HOSPITAL_PASSWORD' }
});

const databaseNameFromUri = (uri) => {
  if (!uri) return '';
  try {
    return decodeURIComponent(new URL(uri).pathname.replace(/^\/+/, '').split('/')[0] || '');
  } catch {
    return '';
  }
};

const assertTestDatabase = () => {
  const configuredName = databaseNameFromUri(environment.mongoUri);
  if (!configuredName || !/_test$/i.test(configuredName)) {
    throw new Error('Refusing to seed: MONGODB_URI database name must end in _test');
  }
  return configuredName;
};

const requiredPasswords = () => Object.fromEntries(Object.values(TEST_ACCOUNTS).map((account) => {
  const password = process.env[account.passwordEnv];
  if (!password || password.length < 8) {
    throw new Error(`${account.passwordEnv} must be set and contain at least 8 characters`);
  }
  return [account.role, password];
}));

const upsertUser = async (account, password) => {
  let user = await User.findOne({ email: account.email }).select('+password');
  if (!user) {
    user = new User({ email: account.email });
  }
  user.name = account.name;
  user.email = account.email;
  user.role = account.role;
  user.isActive = true;
  user.isVerified = true;
  user.password = password;
  await user.save();
  return user;
};

const seed = async () => {
  const databaseName = assertTestDatabase();
  const passwords = requiredPasswords();
  const users = {};
  for (const [key, account] of Object.entries(TEST_ACCOUNTS)) {
    users[key] = await upsertUser(account, passwords[account.role]);
  }

  let hospital = await Hospital.findOne({ ownerUser: users.hospital._id }).select('+ownerUser');
  if (!hospital) {
    hospital = new Hospital({ ownerUser: users.hospital._id });
  }
  Object.assign(hospital, {
    name: 'MyAmbulance Test Hospital',
    address: '1 Test Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    contactPhone: '+912000000000',
    publicEmail: 'hospital@myambulance.test',
    latitude: 18.5204,
    longitude: 73.8567,
    services: ['Emergency', 'ICU'],
    approvalStatus: 'APPROVED',
    isActive: true,
    approvedAt: new Date()
  });
  await hospital.save();

  let driver = await Driver.findOne({ user: users.driver._id }).select('+user +licenceVerificationStatus +assignedAmbulance');
  if (!driver) driver = new Driver({ user: users.driver._id, displayName: 'Test Driver' });
  driver.displayName = 'Test Driver';
  driver.licenceVerificationStatus = 'VERIFIED';
  driver.employmentStatus = 'ACTIVE';
  driver.experienceYears = 5;
  await driver.save();

  let ambulance = await Ambulance.findOne({ registrationNumber: 'TEST-AMB-001' });
  if (!ambulance) ambulance = new Ambulance({ registrationNumber: 'TEST-AMB-001' });
  Object.assign(ambulance, {
    hospital: hospital._id,
    assignedDriver: driver._id,
    category: 'BLS',
    facilities: ['OXYGEN', 'FIRST_AID', 'STRETCHER'],
    operationalStatus: 'READY',
    availabilityStatus: 'AVAILABLE',
    isActive: true,
    description: 'Test-only dispatch ambulance'
  });
  await ambulance.save();

  driver.assignedAmbulance = ambulance._id;
  await driver.save();

  console.log(`Seeded role accounts and dispatch fixture in ${databaseName}.`);
  console.log('Login emails: test.admin@myambulance.test, test.driver@myambulance.test, test.user@myambulance.test, test.hospital@myambulance.test');
};

if (process.argv[1] && process.argv[1].endsWith('seedTestAccounts.js')) {
  const main = async () => {
    assertTestDatabase();
    requiredPasswords();
    await connectDatabase();
    await seed();
  };

  main()
    .catch((error) => {
      console.error(`Test account seed failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
}

export { assertTestDatabase, databaseNameFromUri, seed };
