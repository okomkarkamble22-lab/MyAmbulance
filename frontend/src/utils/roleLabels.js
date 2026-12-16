const roleLabels = Object.freeze({
  PATIENT: 'User',
  DRIVER: 'Ambulance driver',
  HOSPITAL: 'Hospital',
  ADMIN: 'Admin'
});

const getRoleLabel = (role) => roleLabels[role] || 'User';

export default getRoleLabel;
