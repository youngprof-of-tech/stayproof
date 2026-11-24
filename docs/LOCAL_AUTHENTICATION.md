# Local authentication modes

StayProof supports two explicit local-development modes. Both use the real Better Auth session and the persistent local D1 database. Neither resets `.wrangler` data on startup.

## Immediate local onboarding

Run:

```sh
npm run dev:local
```

The bootstrap creates or repairs ignored `.dev.vars`, generates private secrets when missing, sets the exact `http://127.0.0.1:5173` origin, defaults `LOCAL_AUTH_FAST_PATH=true`, applies only pending local migrations, builds assets and starts the same-origin Worker.

In this mode, Better Auth creates the user as email-verified and issues its normal session cookie. The frontend confirms the session through `/api/auth/get-session` before showing protected organization onboarding. Logout and later password sign-in use the ordinary authentication endpoints.

The fast path activates only when all of these server-side conditions hold:

- `LOCAL_AUTH_FAST_PATH=true`;
- the bootstrap-only `LOCAL_D1_ISOLATED=true` marker;
- `APP_ENV=development`;
- configured and request origins are exactly `http://127.0.0.1:5173`;
- the Worker is using the local D1 binding started by `dev:local`.

The browser cannot enable the mode. A query parameter, request body or frontend state has no influence. A malformed flag or a requested fast path outside this exact environment returns HTTP 503 with a generic invalid-configuration response.

## Full local verification

Edit the ignored `.dev.vars`:

```dotenv
LOCAL_AUTH_FAST_PATH=false
```

Restart `npm run dev:local`. Registration then creates an unverified account, protected APIs remain unavailable, and the verification message appears in the local inbox:

`http://127.0.0.1:5173/api/auth/dev-inbox`

This mode covers verification, resend, password recovery, expired tokens and replay rejection without sending data to Resend. Changing modes does not remove users, organizations, properties, inventory or cleaning records.

## Deployed environments

Staging and production omit `LOCAL_AUTH_FAST_PATH`. They require HTTPS, real email delivery, verification before protected access, Turnstile on registration/recovery routes and database-backed rate limiting. If a deployed or production environment receives `LOCAL_AUTH_FAST_PATH=true`, authentication fails closed. The local inbox remains unavailable.
