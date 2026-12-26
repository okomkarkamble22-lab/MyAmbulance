// Starts the HTTP server and prepares database, socket, and dispatch sweeper integrations.
import http from 'http';
import app from './app.js';
import environment from './config/environment.js';
import { validateEnvironment } from './config/environment.js';
import { connectDatabase } from './config/db.js';
import { initializeSocket } from './sockets/socket.js';
import { startDispatchSweeper, stopDispatchSweeper } from './jobs/bookingCleanup.js';

const server = http.createServer(app);
initializeSocket(server);

const startServer = async () => {
  try {
    validateEnvironment(environment);
    await connectDatabase();
    startDispatchSweeper();
    server.listen(environment.port, () => {
      console.log(`MyAmbulance backend listening on port ${environment.port}`);
    });
  } catch (error) {
    console.error(`Unable to start server: ${error.message}`);
    process.exitCode = 1;
  }
};

process.once('SIGINT', () => { stopDispatchSweeper(); server.close(); });
process.once('SIGTERM', () => { stopDispatchSweeper(); server.close(); });

startServer();
