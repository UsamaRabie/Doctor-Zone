# Doctor-Zone regression suite

Checks the API, the roles and the pages of this repo against a throwaway
database. Nothing here touches a real database, a real account or the network
beyond localhost.

```
./setup.sh        # dependencies + backend build + production frontend build
./run_suite.sh    # every check, one summary line per file
```

`./run_suite.sh analytics` runs only the files whose name contains that word.
`./run_suite.sh --verbose` also prints every PASS/FAIL line. Full output of each
file stays in `/tmp/dz-<file>.out`, the seed log in `/tmp/dz-<file>-seed.log`.

Each file gets its own fresh environment: a throwaway MongoDB
(`mongodb-memory-server`, port 27099), `npm run seed`, and the API on :5055.
The browser file also gets the production frontend on :3000. `06` runs
`seedDemo` on top of the base seed because its claims are about the demo story.

Ports and the admin password can be changed with `DZ_API_PORT`, `DZ_WEB_PORT`,
`DZ_MONGO_PORT` and `DZ_ADMIN_PASSWORD`. The frontend bakes the API URL in at
build time, so a different `DZ_API_PORT` needs `DZ_API_URL` at `setup.sh` time
as well. The browser file needs Chrome at `/usr/bin/google-chrome` or `DZ_CHROME`.

## What each file covers

| file | checks |
| --- | --- |
| `api/01-public-and-bookings` | registration and roles, booking a slot, who may change an appointment, one booking wins a contested slot, unique index, earnings counted once, sockets, reviews, public pages not leaking contact details |
| `api/02-schedule-and-slots` | deleting one slot for one date, booking after a change, the profile cannot wipe the schedule, sockets and messaging still work |
| `api/03-roles-matrix` | doctor creates assistants, what an assistant may and may not reach, per-date slot delete and restore, race between delete and book, queue numbers, earnings idempotency, reschedule, schedule changes keeping bookings, removing an assistant |
| `api/04-single-date-slots` | assistant profile shape, hand-added slots for one date, deleting and restoring one of them |
| `api/05-patients-and-assistant` | the patient list and patient file, treatments, another doctor's patients staying closed, what an assistant reads, public stats, deleted-slot list |
| `api/06-seeded-claims` | the narration claims against the demo seed |
| `api/07-auth-sessions` | sign-in for patient, doctor and admin, wrong password, no session, assistant signs in and reaches the desk, removal leaves them 401 on every endpoint and unable to sign in, blocked account |
| `api/08-analytics` | admin dashboard and admin analytics numbers against the database, the specialty chart's doctors and bookings per specialty, doctor dashboard numbers, who may read the reports |
| `ui/09-pages` | public, patient, doctor, assistant and admin pages in headless Chrome, failing on React hydration errors, crash text or a blank body; signing out clears the session and the guard sends a signed-out browser back to the login page |

## Notes

- Two checks in `api/05` were written against the wrong shape and are fixed
  here, not against the app: the patient file returns treatments under
  `patient.treatments`, and a restored slot comes back with a new slot id, so it
  is matched by date and start time rather than by id.
- There is no upload check. The old suite posted a file to a live Cloudinary
  account with the account secret, which does not belong in a repo. A local
  stub would close the gap.
- Slots are judged on the clinic's clock (`TZ=Africa/Cairo`, exported by
  `run_suite.sh`). The API refuses a slot whose time has already passed, so the
  checks only take slots at least an hour away; run the suite at any hour and it
  should behave the same.
