# Real time Auctions using Socket.io (learning + Implementing)

## A. Learning path (while building #1)

1. WebSocket vs HTTP — persistent duplex; why polling is worse for auctions
2. Socket.io basics — connect, emit, on, rooms, disconnect
3. Attach to Express — http.Server + Server from socket.io (your current this.app.listen)
4. Rooms — one room per auction:${id} so you don’t broadcast globally
5. Auth — JWT on handshake; never trust client role from payload alone
6. Write path — DB commit first, then emit (never emit then fail write)
7. FE — connect once (AuthContext), join on detail mount, leave on unmount
8. Failure modes — refresh recovers via REST; socket drop shouldn’t break bidding
9. That’s enough for resume + interview: you can explain rooms, auth, and “REST for mutation / WS for fan-out.”

## B. Implementation order for #1 (when you start coding)

- [x] Install socket.io + socket.io-client
- [x] Attach Socket.io to existing server; log connections
- [x] JWT auth middleware on socket
- [x] join / leave room handlers
- [x] Emit bid:update from placeBid after successful transaction
- [x] FE: connect + join on PublicAuctionDetailPage; update high bid / min bid live
- [x] Same on browse cards (join visible auction ids)
- [x] Emit on auction end from scheduler
- [ ] Manual test: two browsers, bid in A, see update in B without refresh

## C. #2 Concurrency hardening

- [x] Re-check `end_at` inside `FOR UPDATE` lock on placeBid
- [x] Soft-close: bid in last 2 min extends `end_at` by 2 min (emit + FE timers)
- [x] `finalizeAuctionEnd`: end auction + create transaction in one DB transaction

### Key files added/updated
- `backend/src/realtime/auction-socket.js` — auth, rooms, emit helpers
- `backend/src/app.js` — shared http.Server + initAuctionSocket
- `backend/src/services/auction-service.js` — emit after bid commit + soft-close
- `backend/src/services/transaction-service.js` — atomic finalize + emit auction:ended
- `backend/src/repositories/auction-repository.js` — extendEndAt / end on connection
- `backend/src/repositories/transaction-repository.js` — create/find on connection
- `frontend/src/services/socket.js` — shared client
- `frontend/src/hooks/useAuctionRoom.js` — join/leave lifecycle
- `frontend/src/context/AuthContext.jsx` — connect/disconnect with JWT
- Detail + browse auction pages — live UI updates (+ soft-close end_at)