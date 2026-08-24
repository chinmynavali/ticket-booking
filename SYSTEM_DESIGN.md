# System Design Document: Stagecraft Booking Engine

## Overview
Stagecraft is a production-grade ticket booking system engineered to handle high-concurrency ticketing scenarios (e.g., ticket drops). It is built with Next.js (App Router), Prisma, PostgreSQL, and Socket.io. The architecture focuses on correctness, consistency, and a seamless user experience under load.

## 1. Concurrency Management & Seat Holding

The most critical challenge in a ticketing system is preventing double-booking when multiple users attempt to select the same seat simultaneously.

### Strategy: Pessimistic Locking with Serializable Transactions
We rely on PostgreSQL's robust transaction isolation and row-level locking capabilities. 

*   **`SELECT FOR UPDATE`**: When a user attempts to hold a seat, the system begins a transaction and selects the `ShowSeat` row using `FOR UPDATE SKIP LOCKED`. This explicitly locks the row at the database level. If another transaction has already locked this row, `SKIP LOCKED` causes the query to immediately ignore it, preventing lock contention and timeouts.
*   **Serializable Isolation Level**: The booking confirmation process operates under the `Serializable` isolation level. This is the strictest level, ensuring that concurrent transactions behave as if they were executed sequentially. This prevents phantom reads and write skew during the critical phase of converting a `Hold` to a `Booking`.
*   **Atomic Updates**: The hold creation inserts a record into `SeatHold` and updates the `ShowSeat` status to `HELD` in a single atomic transaction. 

### Why Pessimistic Locking over Optimistic Concurrency Control (OCC)?
While OCC (using version columns) is generally preferred for read-heavy apps, ticket drops are highly contested write-heavy events on specific records (seats). OCC would lead to a massive volume of transaction rollbacks and retries on the application server, wasting CPU and causing poor user experience. Pessimistic locking handles this contention efficiently at the database engine level.

## 2. Background Jobs & Idempotency

The system features two primary background processes triggered via cron (simulated locally via a custom Node.js server loop):

1.  **Hold Expiry (`expireOverdueHolds`)**: Releases seats where the hold TTL (10 minutes) has elapsed.
2.  **Offer Expiry (`expireOverdueOffers`)**: Revokes waitlist offers where the 1-hour acceptance window has closed.

### Idempotency
Cron jobs are inherently unreliable (they can fire twice or miss a beat). Therefore, our expiry jobs are designed to be idempotent.
*   The hold expiry job queries `SeatHold` for records where `expiresAt < NOW()` and `showSeat.status == 'HELD'`.
*   If a hold expired but was somehow already processed or converted to a booking, the query ignores it. Running the job 10 times in a second will yield the same result as running it once, without corrupting state.

## 3. Realtime Architecture (Socket.io)

We provide a realtime seat map to users so they can see seats being held or booked by others instantly, reducing the frustration of clicking a seat only to find out it was taken.

### The Hybrid Approach
*   **Socket.io via Custom Next.js Server**: We wrap Next.js with a custom Node HTTP server to attach a Socket.io instance on the same port. Clients subscribe to an `event:{eventId}` room.
*   **Decoupled Emission**: The core booking engine functions (`hold.ts`, `confirm.ts`, `expire.ts`) do *not* depend on Socket.io. We provide a `socket-emitter.ts` utility that gracefully fails if the socket server is offline.
*   **Resilience**: The realtime aspect is an *enhancement*, not the source of truth. If the WebSocket connection drops, the frontend falls back to the state provided during the initial page load, and the server-side pessimistic locks still prevent any illegal state transitions.

## 4. The Waitlist Engine

To maximize revenue and user satisfaction for sold-out events, we implement an automated, FIFO waitlist system.

*   **Trigger**: The waitlist assignment (`triggerWaitlistCheck`) is triggered asynchronously whenever a confirmed booking is cancelled, or a hold expires without purchase.
*   **FIFO Assignment**: The system finds the oldest `WAITING` entry for the specific `categoryId` and creates a `WaitlistOffer`.
*   **Token-Based Acceptance**: The offer generates a unique, cryptographically secure token. The user must `POST /api/waitlist/offer/:token/accept` within 1 hour. This converts the offer directly into a confirmed booking.
*   **Escalation**: If the user misses the window, the `expireOverdueOffers` cron job marks the offer `EXPIRED` and immediately re-triggers the waitlist check to find the *next* person in line.

## 5. Security & RBAC

*   **Authentication**: NextAuth.js (v4) with Credentials/bcrypt for local demonstration.
*   **Authorization**: Server-side Role-Based Access Control (`lib/rbac.ts`). We never trust client-side role claims. Every protected API route retrieves the session directly from the server memory/JWT and verifies the `role` enum (`ADMIN`, `ORGANISER`, `CUSTOMER`).
*   **IDOR Prevention**: Routes like `GET /api/bookings/:id` strictly verify that `booking.userId === session.user.id`.

## 6. Database Schema Design (Prisma)

The schema is highly normalized to support complex ticketing rules.

*   **`Venue` -> `Seat`**: Defines the physical layout of the building independently of any event.
*   **`Event` -> `ShowSeat`**: An event instantiates a `ShowSeat` for every physical `Seat`. This allows different events in the same venue to have entirely different pricing and availability status.
*   **Indexing**: Critical paths are indexed. For instance, `SeatHold` has an index on `expiresAt` to ensure the cron job can quickly find overdue holds without a full table scan. `WaitlistEntry` has a compound index on `[eventId, categoryId, status, createdAt]` to optimize the FIFO queue extraction.
