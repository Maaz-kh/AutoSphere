/**
 * Shared Socket.io client (A.7)
 *
 * - ONE connection for the whole logged-in app (not per page)
 * - JWT via handshake.auth.token (A.5) — same token as REST Bearer
 * - Pages only join/leave rooms; they must NOT create their own io()
 *
 * Pattern reminder:
 *   Place bid  → HTTP POST /auctions/:id/bids
 *   Live sync  → listen for "bid:update" / "auction:ended"
 */

import { io } from 'socket.io-client';

/**
 * Socket server origin (no /api suffix).
 * Prefer VITE_SOCKET_URL; else derive host from VITE_API_BASE_URL; else localhost.
 *
 * Note: your .env may point REST at a remote HF Space. Sockets only work if that
 * host also runs this Socket.io server — for local learning use localhost:3000.
 */
function resolveSocketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) {
    return import.meta.env.VITE_SOCKET_URL.replace(/\/$/, '');
  }

  const apiBase = import.meta.env.VITE_API_BASE_URL;
  if (apiBase) {
    try {
      const url = new URL(apiBase, window.location.origin);
      // strip trailing /api if present
      const path = url.pathname.replace(/\/api\/?$/, '') || '';
      return `${url.origin}${path}`.replace(/\/$/, '') || url.origin;
    } catch {
      // fall through
    }
  }

  return 'http://localhost:3000';
}

const SOCKET_URL = resolveSocketUrl();

// autoConnect: false → wait until we have a JWT (A.5 / A.7)
export const socket = io(SOCKET_URL, {
  autoConnect: false,
  auth: {}
});

/**
 * Connect after login / page load with stored token.
 * Login uses full page redirect, so a fresh connect with auth.token is enough.
 */
export function connectSocket(token) {
  if (!token) return;

  socket.auth = { token };

  if (!socket.connected) {
    socket.connect();
  }
}

/**
 * Disconnect on logout so the next user does not inherit rooms/identity.
 */
export function disconnectSocket() {
  if (socket.connected) {
    socket.disconnect();
  }
}

export function getSocketUrl() {
  return SOCKET_URL;
}
