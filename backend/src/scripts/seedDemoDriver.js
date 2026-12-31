import mongoose from 'mongoose';
import User from '../models/User.js';
import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Location from '../models/Location.js';

const email = 'test.demo.driver@myambulance.test';
const registrationNumber = 'DEMO-PUNE-002';
const description = 'Demo vehicle · simulated Pune location';

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri || new URL(uri).pathname !== '/myambulance_test') {
    throw new Error('Set MONGODB_URI to myambulance_test');
  }
  const password = process.env.TEST_DEMO_DRIVER_PASSWORD;
  if (!password || password.length < 8) throw new Error('Set TEST_DEMO_DRIVER_PASSWORD (at least 8 characters)');
  await mongoose.connect(uri, { dbName: 'myambulance_test' });
  const operator = await Hospital.findOne({ name: 'MyAmbulance Test Hospital', approvalStatus: 'APPROVED', isActive: true });
  if (!operator) throw new Error('Approved test hospital required');
  let user = await User.findOne({ email });
  if (user && user.role !== 'DRIVER') throw new Error('Demo account role conflict');
  if (!user) user = await User.create({ email, password, name: 'Demo Driver Two', role: 'DRIVER', isVerified: true, isActive: true });
  else if (process.argv.includes('--set-password')) {
    user.password = password;
    await user.save();
  }
  let driver = await Driver.findOne({ user: user._id });
  if (!driver) driver = await Driver.create({ user: user._id, displayName: 'Demo Driver Two', licenceVerificationStatus: 'VERIFIED', employmentStatus: 'ACTIVE' });
  let vehicle = await Ambulance.findOne({ registrationNumber });
  if (vehicle && (!vehicle.assignedDriver?.equals(driver._id) || !vehicle.hospital.equals(operator._id))) throw new Error('Demo vehicle assignment conflict');
  if (!vehicle) vehicle = await Ambulance.create({ registrationNumber, description, assignedDriver: driver._id, hospital: operator._id, category: 'BLS', facilities: ['OXYGEN', 'FIRST_AID', 'STRETCHER'], operationalStatus: 'READY', availabilityStatus: 'UNAVAILABLE', isActive: true });
  if (!driver.assignedAmbulance) await Driver.updateOne({ _id: driver._id }, { $set: { assignedAmbulance: vehicle._id } }, { runValidators: true });
  else if (!driver.assignedAmbulance.equals(vehicle._id)) throw new Error('Demo driver already assigned');
  if (!await Location.exists({ ambulance: vehicle._id })) {
    await Location.create({ ambulance: vehicle._id, driver: driver._id, source: 'DEMO', location: { type: 'Point', coordinates: [73.857, 18.516] } });
    await Ambulance.updateOne({ _id: vehicle._id, availabilityStatus: 'UNAVAILABLE' }, { $set: { availabilityStatus: 'AVAILABLE' } });
  }
  console.log('Demo driver and vehicle present in myambulance_test.');
}

try { await seed(); }
catch (error) { console.error(error instanceof mongoose.Error ? 'Could not save demo fixture' : error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
