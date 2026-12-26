import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import { USER_ROLES } from '../models/User.js';

/**
 * Resolves verified role-scoped room identifiers during socket authentication
 * so rooms can be joined synchronously inside the connection handler with no
 * race conditions against immediate client emits or server broadcasts.
 */
export const resolveRoleRoomMetadata = async (user) => {
  const metadata = { driverId: null, hospitalIds: [] };
  if (!user?._id) return metadata;

  if (user.role === USER_ROLES.DRIVER) {
    try {
      const driverQuery = Driver.findOne({ user: user._id });
      const driver = typeof driverQuery?.select === 'function'
        ? await driverQuery.select('_id')
        : await driverQuery;
      if (driver?._id) metadata.driverId = driver._id.toString();
    } catch {
      // Supplementary room metadata; handlers re-verify DB access directly.
    }
    return metadata;
  }

  if (user.role === USER_ROLES.HOSPITAL) {
    try {
      const query = Hospital.find({ ownerUser: user._id });
      const hospitals = typeof query?.select === 'function'
        ? await query.select('_id').lean()
        : await query;
      if (Array.isArray(hospitals)) {
        metadata.hospitalIds = hospitals
          .filter((hospital) => hospital?._id)
          .map((hospital) => hospital._id.toString());
      }
    } catch {
      // Supplementary room metadata; handlers re-verify DB access directly.
    }
  }

  return metadata;
};

/**
 * Joins server-controlled notification rooms synchronously on connect.
 */
export const joinRoleRooms = (socket) => {
  const { user } = socket;
  if (!user?._id) return;

  socket.join(`user:${user._id.toString()}`);

  if (user.role === USER_ROLES.ADMIN) {
    socket.join('admin');
  } else if (user.role === USER_ROLES.DRIVER && socket.driverId) {
    socket.join(`driver:${socket.driverId}`);
  } else if (user.role === USER_ROLES.HOSPITAL && Array.isArray(socket.hospitalIds)) {
    for (const hospitalId of socket.hospitalIds) {
      socket.join(`hospital:${hospitalId}`);
    }
  }
};

const registerNotificationSocket = (io) => io;
export default registerNotificationSocket;
