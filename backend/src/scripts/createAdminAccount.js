import mongoose from 'mongoose';
import environment from '../config/environment.js';
import { connectDatabase } from '../config/db.js';
import User, { USER_ROLES } from '../models/User.js';

const databaseName = (uri) => {
  try { return decodeURIComponent(new URL(uri).pathname.replace(/^\/+/, '').split('/')[0] || ''); } catch { return ''; }
};

const createAdmin = async () => {
  const dbName = databaseName(environment.mongoUri);
  if (!/_test$/i.test(dbName)) throw new Error('Refusing to create an admin outside a database ending in _test');
  await connectDatabase();
  const email = process.env.ADMIN_EMAIL || 'admin1@gmail.com';
  const password = process.env.ADMIN_PASSWORD || 'Pass@123';
  let user = await User.findOne({ email }).select('+password');
  if (!user) user = new User({ email });
  user.name = 'MyAmbulance Admin';
  user.email = email;
  user.role = USER_ROLES.ADMIN;
  user.isActive = true;
  user.isVerified = true;
  user.password = password;
  await user.save();
  console.log(`Admin account ready: ${email} (${dbName})`);
};

if (process.argv[1]?.endsWith('createAdminAccount.js')) {
  createAdmin().catch((error) => { console.error(`Admin creation failed: ${error.message}`); process.exitCode = 1; }).finally(async () => { if (mongoose.connection.readyState !== 0) await mongoose.disconnect(); });
}

export default createAdmin;
