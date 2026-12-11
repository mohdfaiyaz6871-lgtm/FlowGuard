# FlowGuard — Project Plan & Architecture Documentation

## 1. Project Overview
**FlowGuard** is a real-time queue management and counter allocation web application built with React, Vite, Tailwind CSS, Node.js, Express, MongoDB/Mongoose, Socket.IO, JWT, and bcrypt. It helps service centres organize walk-in visitors across multiple counters, estimate approximate wait times from configured service durations, and broadcast live queue updates to public displays without exposing visitor identity or private tokens.

## 2. Problem Statement
Walk-in service centres (campus offices, clinics, civic desks, banks, and event booths) often suffer from:
- Uneven queues where visitors pick lines blindly without knowing counter workload or supported services.
- Lack of live visibility for waiting visitors, leading to crowding around desks and missed turns.
- Manual, error-prone token calling where two desks risk calling the same ticket or losing track of skipped/cancelled visitors.
- Uncontrolled administrative changes when front-desk staff and system administrators share unrestricted controls.

## 3. Proposed Solution
FlowGuard centralizes walk-in check-in, deterministic workload-based counter assignment, atomic daily token sequencing, role-based staff operations, and real-time public queue boards:
- Visitors check in for a service and receive an automatically assigned counter, sequential daily ticket code, queue position, and approximate wait estimate.
- Staff operate a focused Counter Desk to call, serve, skip, complete, or cancel tickets safely with atomic state transitions.
- Administrators control service-day opening/closing, services, counters, and staff accounts, while Super Administrators govern location configuration and administrator privileges.
- Public Queue Boards display only ticket numbers, counter names, and current statuses over Socket.IO with automatic REST resynchronization on reconnect.

## 4. Objectives
1. Eliminate uneven counter lines via deterministic lowest-workload counter allocation.
2. Prevent duplicate daily ticket numbers and double-calling race conditions using atomic MongoDB updates.
3. Enforce strict role-based access control (Super Admin, Admin, Staff) on both API and UI layers.
4. Provide real-time synchronized updates across staff desks and public displays while keeping REST + MongoDB as the source of truth.
5. Protect visitor and system privacy on public endpoints (no visitor names, private tokens, internal database IDs, or JWTs exposed on the public board).

## 5. Target Audience
- **Visitors / Customers:** Walk-in users checking in without logging in and tracking their ticket on the public queue board or check-in confirmation view.
- **Counter Staff (`operator`):** Front-desk operators managing their assigned counter availability and serving visitors sequentially.
- **Operations Administrators (`admin`):** Floor supervisors opening/closing service days, monitoring counter workloads, configuring services/counters, and managing Staff accounts.
- **Super Administrators (`super_admin`):** System owners managing centre identity/timezone settings, administrator/staff governance, and platform health.

## 6. Functional & Non-Functional Requirements

### Functional Requirements
- **FR-1 Public Check-In:** Visitors can view active services and service-day status, select a service, and receive a ticket when the service day is open and an eligible open counter exists.
- **FR-2 Atomic Token Generation:** Daily sequence numbers increment atomically per `(locationId, localDate)` service day (`G-001`, `A-002`, etc.) with a random `publicToken`.
- **FR-3 Workload-Based Allocation:** Assigns each ticket to an open supporting counter with the lowest estimated workload (`waiting` + `called` + `serving` duration sum), breaking ties by fewer waiting tickets, oldest `lastAssignedAt`, then lowest counter number.
- **FR-4 Queue Position & Wait Estimation:** Computes `queuePosition` ahead of a waiting ticket in call order and estimates wait as `ceil(workloadMinutes)`.
- **FR-5 Ticket Lifecycle Actions:** Enforces `waiting → called → serving → completed`, `called → waiting` (skip), and `waiting|called|serving → cancelled`, recording actor and timestamps.
- **FR-6 Service-Day Lifecycle:** Admins/Super Admins can open, check, and close the current day based on location timezone without creating duplicate days for the same date.
- **FR-7 Role-Based Authentication & Account Management:** JWT + bcrypt authentication with no public staff registration; Super Admins manage Admins/Staff and location config; Admins manage Staff, services, and counters.
- **FR-8 Real-Time Sync & Public Board:** Authenticated `/staff` and public `/board` Socket.IO namespaces push post-write updates and reload REST snapshots on reconnect.

### Non-Functional Requirements
- **Security & Privacy:** Password hashes (`select: false` + `toJSON` redaction) are never serialized; public board payloads omit internal IDs, tokens, JWTs, and visitor PII; all secrets live in environment variables.
- **Concurrency & Reliability:** Conditional `findOneAndUpdate` prevents invalid/concurrent ticket transitions and double `call-next`; referenced services/counters are disabled/closed rather than deleted.
- **Responsiveness & Accessibility:** Mobile-to-expo-TV responsive layouts, high-contrast daylight palette, and `@media (prefers-reduced-motion: reduce)` support.
- **Portability:** Environment-driven configuration (`MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `VITE_API_URL`) ready for Vercel, Render, and MongoDB Atlas.

## 7. Use Cases
1. **UC-01 Visitor Check-In:** Visitor opens `/check-in` -> selects "General Inquiry" -> backend verifies open `ServiceDay`, selects lowest-workload open counter, increments sequence atomically -> displays ticket code, counter name, queue position, and approximate wait.
2. **UC-02 Counter Call & Serve:** Staff signs in at `/login` -> routed to `/workspace` -> clicks **Call next ticket** -> ticket moves `waiting → called` -> **Start serving** (`called → serving`) -> **Complete** (`serving → completed`).
3. **UC-03 Skip & Cancel:** Staff skips an absent visitor (`called → waiting` with `skippedAt` recorded so non-skipped visitors go first) or cancels a ticket after inline confirmation (`→ cancelled`).
4. **UC-04 Live Queue Display:** Public monitor opens `/board` -> receives `board:updated` Socket.IO notification whenever a ticket is created/called/served/completed -> reloads sanitized `GET /api/v1/board` snapshot.
5. **UC-05 Operations & Governance:** Admin opens/closes the service day and manages services/counters/staff at `/admin`; Super Admin edits location name/timezone and manages Admin accounts at `/super-admin`.

## 8. System Architecture
```text
+---------------------------+        HTTPS / REST        +--------------------------------+
|  React + Vite + Tailwind  | -------------------------> |  Node.js + Express API (/v1)   |
|  (Vercel / localhost:5173)| <------------------------- |  Auth, RBAC, Allocation, CRUD  |
+---------------------------+                            +--------------------------------+
             ^                                                            |
             | Socket.IO (/staff JWT + /board public)                     v
             +-------------------------------------------  +------------------------------+
                                                           |  MongoDB + Mongoose Atlas    |
                                                           |  Users, Locations, Services, |
                                                           |  Counters, ServiceDays,      |
                                                           |  Tickets + Compound Indexes  |
                                                           +------------------------------+
```

## 9. Application Workflow
1. **System Bootstrap:** Super Admin / Admin verifies service day is **Open** and eligible counters are **Open**.
2. **Check-In:** Visitor creates a ticket on `/check-in` -> backend allocates counter and emits `ticket:updated` + `board:updated`.
3. **Queue Progression:** Staff calls next ticket on `/workspace`, serves the visitor, and completes the ticket -> public `/board` and Admin `/admin` counts update in real time.
4. **End of Day / Recovery:** Admin closes the service day (`Close day`); if network drops, Socket.IO shows a disconnected/reconnecting banner and refreshes REST state automatically upon reconnection.

## 10. Future Enhancements
- Multi-branch location selector and location-scoped routing for multi-site organizations.
- Historical analytics (actual handle time vs. configured averages, peak hour throughput reports).
- Optional SMS/email or QR-code mobile status notifications when a ticket moves to `called`.
- Redis Socket.IO adapter for multi-instance horizontal backend scaling.
