/**
 * Auction realtime layer (Socket.io)
 *
 * Learning map (from the plan):
 * - A.3 Attach io to the shared HTTP server
 * - A.4 Rooms: one room per auction → "auction:42"
 * - A.5 JWT on handshake (Express auth middleware does NOT run on sockets)
 * - A.6 Emit ONLY after DB commit (callers must invoke emit helpers after success)
 *
 * Pattern: REST writes the bid; Socket.io fans out the result to watchers.
 */

const UserService = require('../services/user-service');
const UserRepository = require('../repositories/user-repository');

/** @type {import('socket.io').Server | null} */
let io = null;

/**
 * Room name helper — must match join and emit exactly.
 * @param {number|string} auctionId
 */
function auctionRoom(auctionId) {
  return `auction:${auctionId}`;
}

/**
 * Wire Socket.io onto the existing HTTP server (created with http.createServer(app)).
 * Call this once from App after `new Server(httpServer)`.
 *
 * @param {import('socket.io').Server} socketServer
 */
function initAuctionSocket(socketServer) {
  io = socketServer;

  // A.5 — Handshake auth. Runs before "connection".
  // Client must pass the same JWT used for REST: io(URL, { auth: { token } })
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Unauthorized. No token provided.'));
      }

      // Same verify path as REST (JWT_SECRET)
      const decoded = UserService.verifyJWT(token);
      const user = await UserRepository.findById(decoded.userId);

      if (!user) {
        return next(new Error('Unauthorized. User not found.'));
      }
      if (!user.is_active) {
        return next(new Error('Unauthorized. Account is deactivated.'));
      }

      // Identity comes from JWT + DB — NEVER from client emit payloads (A.5)
      socket.data.user = {
        userId: user.id,
        email: user.email,
        role: user.role
      };

      next();
    } catch (err) {
      next(new Error(err.message || 'Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    console.log(
      `Socket connected: ${socket.id} (userId=${user?.userId}, role=${user?.role})`
    );

    /**
     * A.4 — Client asks to watch one auction.
     * Payload only needs auctionId; user comes from socket.data.user.
     */
    socket.on('auction:join', (payload = {}) => {
      const auctionId = Number(payload.auctionId);
      if (!Number.isFinite(auctionId) || auctionId <= 0) {
        return;
      }
      const room = auctionRoom(auctionId);
      socket.join(room);
      console.log(`Socket ${socket.id} joined ${room}`);
    });

    socket.on('auction:leave', (payload = {}) => {
      const auctionId = Number(payload.auctionId);
      if (!Number.isFinite(auctionId) || auctionId <= 0) {
        return;
      }
      const room = auctionRoom(auctionId);
      socket.leave(room);
      console.log(`Socket ${socket.id} left ${room}`);
    });

    socket.on('disconnect', (reason) => {
      console.log(`Socket disconnected: ${socket.id} (${reason})`);
    });
  });
}

/**
 * Safe accessor for services that need to emit.
 * Returns null if sockets were never initialized (should not happen in normal start).
 */
function getIO() {
  return io;
}

/**
 * A.6 helper — notify everyone in the auction room after a successful bid write.
 * Never throws into the bid business path (same idea as fire-and-forget emails).
 *
 * @param {object} payload
 * @param {number} payload.auctionId
 * @param {number} payload.current_high_bid
 * @param {number} payload.minimum_next_bid
 * @param {number} [payload.bid_count]
 * @param {string|Date} [payload.end_at]
 * @param {number} [payload.bidder_id] — who placed the bid (optional; not "you are high bidder" for whole room)
 */
function emitBidUpdate(payload) {
  try {
    if (!io) {
      console.warn('[auction-socket] emitBidUpdate skipped: io not initialized');
      return;
    }
    const auctionId = Number(payload.auctionId);
    if (!Number.isFinite(auctionId)) return;

    io.to(auctionRoom(auctionId)).emit('bid:update', {
      auctionId,
      current_high_bid: payload.current_high_bid,
      minimum_next_bid: payload.minimum_next_bid,
      bid_count: payload.bid_count ?? null,
      end_at: payload.end_at ?? null,
      soft_close_extended: Boolean(payload.soft_close_extended),
      bidder_id: payload.bidder_id ?? null
    });
  } catch (err) {
    console.error('[auction-socket] emitBidUpdate failed:', err.message);
  }
}

/**
 * Notify watchers that an auction ended (cron or seller early-end).
 * @param {object} payload
 * @param {number} payload.auctionId
 * @param {string} payload.status — e.g. "ended"
 * @param {string} [payload.outcome] — sold | reserve_not_met | no_sale
 */
function emitAuctionEnded(payload) {
  try {
    if (!io) {
      console.warn('[auction-socket] emitAuctionEnded skipped: io not initialized');
      return;
    }
    const auctionId = Number(payload.auctionId);
    if (!Number.isFinite(auctionId)) return;

    io.to(auctionRoom(auctionId)).emit('auction:ended', {
      auctionId,
      status: payload.status || 'ended',
      outcome: payload.outcome ?? null
    });
  } catch (err) {
    console.error('[auction-socket] emitAuctionEnded failed:', err.message);
  }
}

module.exports = {
  initAuctionSocket,
  getIO,
  emitBidUpdate,
  emitAuctionEnded,
  auctionRoom
};
