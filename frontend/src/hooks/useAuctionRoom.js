/**
 * Subscribe the shared socket to one auction room while this page is mounted (A.4 + A.7).
 *
 * - join on mount / when auctionId changes
 * - leave + remove listeners on unmount
 * - re-join on socket "connect" (reconnect creates a new socket.id; rooms are lost)
 */

import { useEffect } from 'react';
import { socket } from '../services/socket';

/**
 * @param {string|number|null|undefined} auctionId
 * @param {object} handlers
 * @param {(payload: object) => void} [handlers.onBidUpdate]
 * @param {(payload: object) => void} [handlers.onAuctionEnded]
 */
export function useAuctionRoom(auctionId, { onBidUpdate, onAuctionEnded } = {}) {
  useEffect(() => {
    const id = Number(auctionId);
    if (!Number.isFinite(id) || id <= 0) return undefined;

    const join = () => {
      socket.emit('auction:join', { auctionId: id });
    };

    const handleBidUpdate = (payload) => {
      if (!payload || Number(payload.auctionId) !== id) return;
      onBidUpdate?.(payload);
    };

    const handleAuctionEnded = (payload) => {
      if (!payload || Number(payload.auctionId) !== id) return;
      onAuctionEnded?.(payload);
    };

    // If already connected, join now; also join on every (re)connect
    if (socket.connected) {
      join();
    }
    socket.on('connect', join);
    socket.on('bid:update', handleBidUpdate);
    socket.on('auction:ended', handleAuctionEnded);

    return () => {
      socket.emit('auction:leave', { auctionId: id });
      socket.off('connect', join);
      socket.off('bid:update', handleBidUpdate);
      socket.off('auction:ended', handleAuctionEnded);
    };
    // Handlers are expected to be stable (useCallback) or inline is ok if deps include auctionId only;
    // we intentionally depend only on auctionId so remounting on parent re-renders is avoided.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auctionId]);
}
