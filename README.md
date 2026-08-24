# Stagecraft - Premium Ticket Booking Engine

Stagecraft is a production-grade ticket booking system engineered to handle high-concurrency ticketing scenarios. It features a robust Next.js backend, a responsive React frontend, and a PostgreSQL database utilizing pessimistic locking for race-condition prevention.

## Core Features

- **Concurrency-Safe Core Engine**: Uses `SELECT FOR UPDATE` and `Serializable` transactions to ensure two users cannot book the same seat, even under intense load during ticket drops.
- **Realtime Seat Maps**: Socket.io integration broadcasts seat status changes (Available ↔ Held ↔ Booked) instantly to all viewing clients.
- **Automated Waitlist**: A FIFO waitlist engine automatically assigns newly available seats (from cancellations or expired holds) to the next person in line via secure, time-limited offer tokens.
- **Idempotent Background Jobs**: Robust cron-triggered jobs for expiring holds (10m TTL) and waitlist offers (1h TTL) without risking double-processing.
- **Luxury Aesthetic**: Styled with a bespoke Tailwind CSS v4 theme emphasizing ivory, burgundy, and gold, complete with Playfair Display typography.
- **Role-Based Access Control**: Secure NextAuth session management distinguishing between Customers, Event Organisers, and Admins.

## Technology Stack

- **Framework**: Next.js 15 (App Router)
- **Database**: PostgreSQL 17
- **ORM**: Prisma
- **Realtime**: Socket.io
- **Styling**: Tailwind CSS v4
- **Language**: TypeScript

## Getting Started

### Prerequisites
- Node.js (v24+)
- PostgreSQL (v17+)

### Installation

1. **Clone and Install**
   ```bash
   npm install --legacy-peer-deps
   ```

2. **Database Setup**
   Ensure PostgreSQL is running. Copy the environment file and update the `DATABASE_URL` if necessary.
   On PowerShell, create both env files. Next.js reads `.env.local`; Prisma CLI reads `.env`.
   ```powershell
   Copy-Item .env.example .env
   Copy-Item .env.example .env.local
   ```
   Run the migrations and seed the database with demo data (venues, events, and a waitlist scenario):
   ```powershell
   npx prisma migrate dev
   npm run db:seed
   ```

3. **Start the Development Server**
   We use a custom `server.js` wrapper to support Socket.io on the same port as Next.js, and to run the local cron simulator.
   ```bash
   npm run dev
   ```

4. **Access the App**
   Open `http://localhost:3000` in your browser.

## Demo Accounts (Seeded Data)

The `npm run seed` command provisions the following test accounts (all passwords are `password123`):

- **Customer 1**: `customer1@example.com`
- **Customer 2**: `customer2@example.com`
- **Organiser**: `organiser@stagecraft.com`
- **Admin**: `admin@stagecraft.com`

## API Documentation

### Core Endpoints

**Authentication**
- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` (via NextAuth) - Authenticate a user

**Events & Venues**
- `GET /api/events` - List all published events
- `GET /api/events/:id` - Get event details
- `GET /api/events/:id/seats` - Retrieve interactive seat map with pricing and real-time status

**Booking & Holds (Concurrency Protected)**
- `POST /api/holds` - Request a temporary hold on specific seats (10m TTL). Requires Customer role.
- `DELETE /api/holds/:id` - Release a seat hold early.
- `POST /api/bookings` - Confirm a booking from active holds. Triggers QR code generation and email.
- `POST /api/bookings/:id/cancel` - Cancel a booking, process refund, and automatically trigger waitlist assignment.

**Waitlist**
- `POST /api/waitlist` - Join waitlist for a specific event and category.
- `POST /api/waitlist/offer/:token/accept` - Accept a time-limited waitlist offer.

## Database Schema (Prisma)

The PostgreSQL database is heavily normalized:

- **Users**: Customers, Organisers, Admins (RBAC).
- **Venues & Seats**: Physical layouts independent of events.
- **Events & EventSeatCategories**: Event instances with per-category pricing.
- **ShowSeats**: The actual bookable units (a physical seat tied to a specific event). Tracks status (`AVAILABLE`, `HELD`, `BOOKED`).
- **SeatHolds**: Tracks temporary reservations with an `expiresAt` timestamp.
- **Bookings & BookingSeats**: Confirmed orders. Junction table uses DB-level unique constraints to prevent double-booking.
- **WaitlistEntries & WaitlistOffers**: FIFO queue and secure time-limited offer tracking.

## Architecture & System Design

For a detailed breakdown of the concurrency strategies, seat hold TTL, waitlist auto-assignment flow, and background job idempotency, please read the [System Design Document](SYSTEM_DESIGN.md).
