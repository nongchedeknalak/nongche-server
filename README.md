# HSH NIGHTMARE

## HSHO Game Admin Panel

- Open `https://<your-api-host>/admin`.
- Set `ADMIN_KEY` in the server environment (use a long unique secret). The same key is entered in the panel; it is sent only to the same-origin `/admin/api/*` endpoints.
- The panel reads game logs and hit events from MongoDB and can update player `coin`, `amethyst`, `amulet`, and `role` fields directly in MongoDB.
- Keep `ADMIN_KEY` private. Do not commit `.env` or expose the key in screenshots. Use HTTPS and restrict access at the hosting/network layer where possible.
- The panel intentionally does not expose arbitrary MongoDB queries or full inventory editing.

## Admin Studio login

The web admin panel uses separate MongoDB-backed administrator accounts (it no longer asks the browser for `ADMIN_KEY`). Set these Render environment variables to create the first Owner account on the first admin login:

- `ADMIN_BOOTSTRAP_USER`: initial owner username (3-40 lowercase letters, digits, `.`, `_` or `-`).
- `ADMIN_BOOTSTRAP_PASSWORD`: initial owner password (at least 12 characters). Use a unique password and remove/rotate this variable after the first owner account is created.

Admin passwords are stored as salted scrypt hashes. Sign-in sessions use the existing `JWT_SECRET`; sessions and login/logout/failed-login activity are stored in MongoDB. The activity page marks a session online while it has made an authenticated request in the last 90 seconds. Only Owner accounts can create or disable admin accounts.
