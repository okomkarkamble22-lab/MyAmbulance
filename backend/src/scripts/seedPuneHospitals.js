// Safe, idempotent development seed script for sample hospitals around Pune.
// - Refuses to run in production.
// - Never deletes, drops, resets, or overwrites existing MongoDB documents.
// - Skips hospitals that already exist (case-insensitive facility match).
// - Creates 14 APPROVED & active hospitals (visible in User booking dropdown)
//   plus 2 PENDING hospitals (visible only to ADMIN to preserve approval workflow).
import crypto from 'crypto';
import mongoose from 'mongoose';
import environment from '../config/environment.js';
import { connectDatabase } from '../config/db.js';
import User, { USER_ROLES } from '../models/User.js';
import Hospital from '../models/Hospital.js';
import { HOSPITAL_APPROVAL_STATUS } from '../utils/constants.js';

export const PUNE_SAMPLE_HOSPITALS = Object.freeze([
  {
    slug: 'ruby-hall-clinic-pune',
    name: 'Ruby Hall Clinic',
    address: '40 Sassoon Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    contactPhone: '+91 20 6645 5100',
    publicEmail: 'care@rubyhall.example.org',
    latitude: 18.5333,
    longitude: 73.8772,
    description: 'Multi-specialty tertiary care hospital near Pune Station.',
    services: ['Emergency', 'ICU', 'Trauma Care', 'Cardiology'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'jehangir-hospital-pune',
    name: 'Jehangir Hospital',
    address: '32 Sassoon Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    contactPhone: '+91 20 6681 9966',
    publicEmail: 'info@jehangir.example.org',
    latitude: 18.5301,
    longitude: 73.8764,
    description: 'Acute care and emergency hospital serving central Pune.',
    services: ['Emergency', 'Cardiac Care', 'ICU', 'Diagnostics'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'sahyadri-super-specialty-deccan',
    name: 'Sahyadri Super Speciality Hospital Deccan',
    address: 'Plot No 30-C, Erandwane, Karve Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411004',
    contactPhone: '+91 20 6721 5000',
    publicEmail: 'deccan@sahyadri.example.org',
    latitude: 18.5137,
    longitude: 73.8355,
    description: 'Super-specialty hospital with 24x7 emergency and neurology care.',
    services: ['Emergency', 'Neurology', 'ICU', 'Trauma Care'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'deenanath-mangeshkar-hospital',
    name: 'Deenanath Mangeshkar Hospital',
    address: 'Erandwane, Near Mhatre Bridge',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411004',
    contactPhone: '+91 20 4015 1000',
    publicEmail: 'desk@dmhospital.example.org',
    latitude: 18.5042,
    longitude: 73.8323,
    description: 'Large charitable multi-specialty hospital with emergency dispatch bay.',
    services: ['Emergency', 'NICU', 'ICU', 'Oncology'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'kem-hospital-pune',
    name: 'KEM Hospital Pune',
    address: '489 Rasta Peth, Sardar Moodliar Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411011',
    contactPhone: '+91 20 6603 7300',
    publicEmail: 'help@kem.example.org',
    latitude: 18.5223,
    longitude: 73.8655,
    description: 'Established multi-specialty hospital serving Rasta Peth and Camp.',
    services: ['Emergency', 'NICU', 'Pediatrics', 'ICU'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'manipal-hospital-kharadi',
    name: 'Manipal Hospital Kharadi',
    address: '22/2A Near Nyati Empire, Kharadi Bypass',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411014',
    contactPhone: '+91 20 6765 5555',
    publicEmail: 'kharadi@manipal.example.org',
    latitude: 18.5515,
    longitude: 73.9372,
    description: 'East Pune emergency, cardiac, and critical care center.',
    services: ['Emergency', 'ICU', 'Cardiology', 'Orthopedics'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'manipal-hospital-baner',
    name: 'Manipal Hospital Baner',
    address: 'Pan Card Club Road, Baner',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411045',
    contactPhone: '+91 20 6813 8888',
    publicEmail: 'baner@manipal.example.org',
    latitude: 18.5594,
    longitude: 73.7764,
    description: 'Critical care and emergency hospital serving Baner and Balewadi.',
    services: ['Emergency', 'Trauma Care', 'ICU', 'Maternity'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'jupiter-hospital-baner',
    name: 'Jupiter Hospital Baner',
    address: 'Near Prathamesh Park, Baner Pimple Nilakh Link Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411045',
    contactPhone: '+91 20 2799 2799',
    publicEmail: 'care@jupiterpune.example.org',
    latitude: 18.5679,
    longitude: 73.7888,
    description: 'Tertiary care hospital with advanced trauma and neonatal units.',
    services: ['Emergency', 'NICU', 'Trauma Care', 'Cardiac Care'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'noble-hospital-hadapsar',
    name: 'Noble Hospital Hadapsar',
    address: '153 Magarpatta City Road, Hadapsar',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411013',
    contactPhone: '+91 20 6628 5000',
    publicEmail: 'info@noblehospital.example.org',
    latitude: 18.5046,
    longitude: 73.9267,
    description: 'Multi-specialty hospital near Magarpatta and Hadapsar.',
    services: ['Emergency', 'ICU', 'Orthopedics', 'Dialysis'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'poonahospital-sadashiv-peth',
    name: 'Poona Hospital and Research Centre',
    address: '27 Sadashiv Peth, Near Alka Talkies',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411030',
    contactPhone: '+91 20 6609 6000',
    publicEmail: 'desk@poonahospital.example.org',
    latitude: 18.5067,
    longitude: 73.8442,
    description: 'Central Pune hospital with 24-hour emergency and trauma care.',
    services: ['Emergency', 'ICU', 'General Medicine', 'Cardiology'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'sancheti-hospital-shivajinagar',
    name: 'Sancheti Hospital',
    address: '16 Shivajinagar, Thube Park',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411005',
    contactPhone: '+91 20 2899 9999',
    publicEmail: 'info@sancheti.example.org',
    latitude: 18.5299,
    longitude: 73.8531,
    description: 'Specialized orthopedic, spine, and trauma emergency hospital.',
    services: ['Trauma Care', 'Orthopedics', 'Emergency', 'ICU'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'sahyadri-hospital-nagar-road',
    name: 'Sahyadri Hospital Nagar Road',
    address: 'S. No. 163, Bhosale Nagar, Nagar Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411014',
    contactPhone: '+91 20 6721 3000',
    publicEmail: 'nagarroad@sahyadri.example.org',
    latitude: 18.5568,
    longitude: 73.9082,
    description: 'Emergency and multi-specialty hospital near Viman Nagar.',
    services: ['Emergency', 'ICU', 'Cardiology', 'Diagnostics'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'aditya-birla-memorial-chinchwad',
    name: 'Aditya Birla Memorial Hospital',
    address: 'Aditya Birla Hospital Marg, Chinchwad',
    city: 'Pimpri-Chinchwad',
    state: 'Maharashtra',
    postalCode: '411033',
    contactPhone: '+91 20 3071 7500',
    publicEmail: 'care@abmh.example.org',
    latitude: 18.6251,
    longitude: 73.7753,
    description: 'Quaternary care hospital serving Pimpri-Chinchwad and Wakad.',
    services: ['Emergency', 'ICU', 'NICU', 'Trauma Care'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'surya-mother-child-wakad',
    name: 'Surya Mother and Child Care',
    address: 'Survey No 8, Bhujbal Chowk, Wakad',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411057',
    contactPhone: '+91 20 6791 5400',
    publicEmail: 'care@suryapune.example.org',
    latitude: 18.5989,
    longitude: 73.7618,
    description: 'Specialized maternal, neonatal, and pediatric emergency hospital.',
    services: ['NICU', 'Maternity', 'Pediatrics', 'Emergency'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  },
  {
    slug: 'bharati-hospital-dhankawadi',
    name: 'Bharati Hospital and Research Centre',
    address: 'Pune Satara Road, Dhankawadi',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411043',
    contactPhone: '+91 20 4055 5555',
    publicEmail: 'info@bharatihospital.example.org',
    latitude: 18.4574,
    longitude: 73.8508,
    description: 'Sample pending hospital for Admin approval workflow verification.',
    services: ['Emergency', 'General Medicine', 'ICU'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.PENDING
  },
  {
    slug: 'lifepoint-multispecialty-wakad',
    name: 'Lifepoint Multispeciality Hospital',
    address: '145/1 Mumbai-Pune Highway, Wakad',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411057',
    contactPhone: '+91 20 6726 7000',
    publicEmail: 'desk@lifepoint.example.org',
    latitude: 18.5912,
    longitude: 73.7584,
    description: 'Sample pending hospital for Admin approval workflow verification.',
    services: ['Emergency', 'Cardiology', 'ICU'],
    approvalStatus: HOSPITAL_APPROVAL_STATUS.PENDING
  }
]);

const sanitizeSlug = (slug) => slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

export const seedPuneHospitals = async () => {
  if (environment.nodeEnv === 'production') {
    throw new Error('Refusing to run development hospital seed script in production.');
  }

  let created = 0;
  let skipped = 0;
  let ownersCreated = 0;

  for (const entry of PUNE_SAMPLE_HOSPITALS) {
    const existingHospital = await Hospital.findOne({
      name: entry.name,
      address: entry.address,
      city: entry.city,
      state: entry.state,
      postalCode: entry.postalCode
    }).collation({ locale: 'en', strength: 2 });

    if (existingHospital) {
      skipped += 1;
      continue;
    }

    const ownerEmail = `seed-hospital-${sanitizeSlug(entry.slug)}@myambulance.local`;
    let owner = await User.findOne({ email: ownerEmail });
    if (!owner) {
      owner = await User.create({
        name: `${entry.name} Admin`.slice(0, 100),
        email: ownerEmail,
        phone: entry.contactPhone,
        password: crypto.randomBytes(24).toString('base64url'),
        role: USER_ROLES.HOSPITAL,
        isActive: true,
        isVerified: true
      });
      ownersCreated += 1;
    }

    if (owner.role !== USER_ROLES.HOSPITAL) {
      skipped += 1;
      continue;
    }

    const ownerAlreadyLinked = await Hospital.exists({ ownerUser: owner._id });
    if (ownerAlreadyLinked) {
      skipped += 1;
      continue;
    }

    const isApproved = entry.approvalStatus === HOSPITAL_APPROVAL_STATUS.APPROVED;
    await Hospital.create({
      name: entry.name,
      ownerUser: owner._id,
      description: entry.description,
      address: entry.address,
      city: entry.city,
      state: entry.state,
      postalCode: entry.postalCode,
      contactPhone: entry.contactPhone,
      publicEmail: entry.publicEmail,
      latitude: entry.latitude,
      longitude: entry.longitude,
      services: entry.services,
      approvalStatus: entry.approvalStatus,
      isActive: true,
      ...(isApproved ? { approvedAt: new Date() } : {})
    });
    created += 1;
  }

  return { created, skipped, ownersCreated, totalDefined: PUNE_SAMPLE_HOSPITALS.length };
};

const isDirectExecution = process.argv[1] && process.argv[1].endsWith('seedPuneHospitals.js');
if (isDirectExecution) {
  connectDatabase()
    .then(() => seedPuneHospitals())
    .then((summary) => {
      console.log('Pune hospital seed complete:', JSON.stringify(summary));
    })
    .catch((error) => {
      console.error('Pune hospital seed failed:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });
}
