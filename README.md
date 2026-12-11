# Doctors Zone - منصة حجز المواعيد الطبية

A full-stack medical appointment booking platform built with the MERN stack. Patients can browse doctors, book appointments, leave reviews, and chat in real-time. Doctors can manage schedules, view earnings, and respond to patients. Admins have full oversight of users, doctors, reviews, and analytics.

---

## Features

### Patient
- Browse & search doctors by name, specialty, location, or bio
- View doctor profiles with qualifications, experience, fees, and reviews
- Book appointments with real-time slot availability
- Leave star ratings and reviews for doctors
- Chat with doctors in real-time (Socket.io)
- Mark/unmark doctors as favorites
- Google OAuth login

### Doctor
- Manage working hours and available slots (60-day schedule)
- View and confirm/cancel appointments
- Dashboard with stats: total patients, earnings, upcoming appointments
- Review patient-submitted ratings and comments
- Chat with patients in real-time with typing indicators
- Track earnings history
- Add assistants to the account and remove them at any time
- Delete a single time slot for one date without touching any other date, and restore it later
- Move an appointment to another slot (reschedule)

### Doctor assistant
- A doctor creates the account from their dashboard (name, email, phone, password): a user with the `assistant` role linked to that one doctor
- Sees only that doctor's appointments and day queue, and confirms, rejects, completes or moves them
- No access to another doctor's patients, schedule, earnings or reviews
- No access to the patient's medical file, the doctor's profile or settings, the working schedule, or the earnings
- Gets the doctor's new-request notifications

### Admin
- Dashboard with platform-wide statistics
- Manage doctors (verify, approve, list)
- Manage patients (list, search)
- Manage users (search by name/email, filter by role, block/unblock)
- Review moderation (view all reviews, delete inappropriate ones)
- Analytics page with charts and metrics
- Settings page (profile update, password change)
- Contact info, branding, and developer links

### General
- Arabic (RTL) UI throughout
- Dark mode toggle
- Responsive design (mobile + desktop)
- JWT-based authentication
- Role-based access control (patient / doctor / assistant / admin)
- Real-time notifications for new messages and reviews
- Cloudinary image upload for avatars

---

## Tech Stack

### Frontend
| Library/Tool     | Purpose                    |
| ---------------- | -------------------------- |
| Next.js 14       | React framework (App Router) |
| TypeScript       | Type safety                |
| Tailwind CSS     | Styling                    |
| shadcn/ui        | UI component primitives    |
| Redux Toolkit    | State management           |
| Socket.io-client | Real-time chat             |
| Lucide React     | Icons                      |
| Axios            | HTTP client                |

### Backend
| Library/Tool     | Purpose                     |
| ---------------- | --------------------------- |
| Node.js / Express| REST API server             |
| TypeScript       | Type safety                 |
| MongoDB / Mongoose| Database & ODM             |
| Socket.io        | Real-time messaging         |
| JWT (jsonwebtoken)| Authentication tokens     |
| bcryptjs         | Password hashing            |
| Cloudinary SDK   | Image upload                |
| Multer           | File upload middleware      |
| Google Identity  | OAuth login                 |
| Morgan           | HTTP request logging        |

### DevOps & Tools
| Tool            | Purpose                     |
| --------------- | --------------------------- |
| ts-node-dev     | Dev server with hot-reload  |
| tsx             | Run TypeScript scripts      |

---

## Getting Started

### Prerequisites
- Node.js >= 18
- MongoDB (local or Atlas)
- Cloudinary account
- Google OAuth Client ID

### Installation

```bash
# Clone the repo
git clone https://github.com/UsamaRabie/doctors-zone.git
cd doctors-zone

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill it in. The server now refuses
to start if `MONGODB_URI` or `JWT_SECRET` is missing, instead of falling back to a
built-in secret.

**backend/.env**
```env
PORT=5000
NODE_ENV=development
TZ=Africa/Cairo
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/doctors-zone
JWT_SECRET=<openssl rand -hex 32>
JWT_EXPIRE=30d
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
GOOGLE_CLIENT_ID=your_google_client_id
FRONTEND_URL=http://localhost:3000
SEED_ADMIN_EMAIL=admin@test.com
SEED_ADMIN_PASSWORD=<pick your own>
```

**frontend/.env.local**
```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your_google_client_id
```

### Seed Data

```bash
cd backend
npx tsx src/seed.ts
```

Creates:
- 10 doctors (pass: `123456`)
- 1 patient: `patient@test.com` (pass: `123456`)
- 1 admin: `SEED_ADMIN_EMAIL` (default `admin@test.com`) with the password from
  `SEED_ADMIN_PASSWORD`

The admin password is not in the source at all: a fresh seed refuses to create
the admin unless `SEED_ADMIN_PASSWORD` is set in `backend/.env`. Seeding never
changes the password of an admin that already exists, so running it again
cannot lock you out of an account you already changed.

### Security notes

- `JWT_SECRET` has no fallback. Missing it is a startup error.
- Self sign-up can only create `patient` and `doctor` accounts. Admin accounts
  come from the seed script only.
- Socket.io connections must present the same JWT as the API; the room a socket
  listens in comes from the token, not from the client.
- Appointments can only be changed by the doctor on them, the patient on them,
  or an admin, and a booking is unique per doctor, date and start time at the
  database level.
- Lab files are uploaded to Cloudinary as authenticated assets and are served
  through signed URLs.
- `/api/auth/*` is rate limited to 20 requests per 15 minutes per IP.

### Run

```bash
# Backend (with hot-reload)
cd backend
npx ts-node-dev --respawn src/server.ts

# Frontend
cd frontend
npm run dev
```

Visit `http://localhost:3000`

---

## Project Structure

```
backend/
├── src/
│   ├── config/          # DB connection, Cloudinary config
│   ├── controllers/     # Route handlers
│   ├── middleware/       # Auth, error handling
│   ├── models/          # Mongoose schemas
│   ├── routes/          # Express routers
│   ├── types/           # TypeScript types
│   ├── server.ts        # Entry point
│   └── seed.ts          # Database seeder

frontend/
├── src/
│   ├── app/             # Next.js App Router pages
│   │   ├── admin/       # Admin dashboard (7 pages)
│   │   ├── doctors/     # Doctor listing & detail
│   │   ├── messages/    # Real-time chat
│   │   ├── reviews/     # Doctor reviews
│   │   └── ...          # Other pages
│   ├── components/      # Reusable UI components
│   ├── hooks/           # Custom React hooks
│   ├── lib/             # API client, utils, socket
│   ├── store/           # Redux slices
│   └── types/           # TypeScript interfaces
```

---

## API Endpoints

| Method | Route                    | Description                        |
| ------ | ------------------------ | ---------------------------------- |
| POST   | /api/auth/register       | Register new user                  |
| POST   | /api/auth/login          | Login                              |
| POST   | /api/auth/google         | Google OAuth login                 |
| GET    | /api/auth/me             | Get current user profile           |
| PUT    | /api/auth/profile        | Update profile (name, phone, avatar, password) |
| GET    | /api/doctors             | List doctors (search, filter)      |
| GET    | /api/doctors/me          | Doctor's own profile + reviews     |
| GET    | /api/doctors/:id         | Doctor detail                      |
| GET    | /api/appointments        | User's appointments                |
| POST   | /api/appointments        | Book appointment                   |
| GET    | /api/reviews/doctor/:id  | Doctor reviews                     |
| POST   | /api/reviews             | Create review                      |
| GET    | /api/messages/conversations | List conversations              |
| GET    | /api/messages/:userId    | Get conversation with user         |
| POST   | /api/messages            | Send message                       |
| GET    | /api/notifications       | List notifications                 |
| GET    | /api/admin/dashboard     | Admin dashboard stats              |
| GET    | /api/admin/users         | List all users (admin)             |
| GET    | /api/admin/reviews       | List all reviews (admin)           |
| GET    | /api/admin/analytics     | Admin analytics                    |
| PUT    | /api/admin/users/:id/toggle-status | Block/unblock user       |
| PUT    | /api/admin/doctors/:id/verify | Verify doctor                 |
| GET    | /api/doctors/weekly-view | Doctor or assistant: the week's slots and appointments |
| GET    | /api/doctors/appointments/list | Doctor or assistant: appointments list |
| GET/POST | /api/doctors/assistants | List or create the doctor's assistants |
| PUT/DELETE | /api/doctors/assistants/:id | Update or remove an assistant |
| DELETE | /api/doctors/slots/:day/:slotId | Delete one slot for one date |
| GET    | /api/doctors/slots/deleted | Slots deleted in the next 14 days |
| POST   | /api/doctors/slots/restore | Restore a deleted slot |
| PUT    | /api/appointments/:id/reschedule | Move an appointment to another slot |
| GET    | /api/appointments/queue/:doctorId | Day queue (own position for a patient, full list for the doctor and assistant) |

---

## Screenshots

- **Landing Page**: Hero, stats, features, CTA banner
- **Doctor Listing**: Search, filter, doctor cards
- **Doctor Detail**: Profile, reviews, appointment booking
- **Chat**: Real-time messaging with typing indicators
- **Dashboard**: Doctor/Admin statistics overview
- **Admin Panel**: Users, reviews, doctors management

---


