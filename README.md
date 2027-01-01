# HSH NIGHTMARE

## HSHO Game Admin Panel

- Open `https://<your-api-host>/admin`.
- Set `ADMIN_KEY` in the server environment (use a long unique secret). The same key is entered in the panel; it is sent only to the same-origin `/admin/api/*` endpoints.
- The panel reads game logs and hit events from MongoDB and can update player `coin`, `amethyst`, `amulet`, and `role` fields directly in MongoDB.
- Keep `ADMIN_KEY` private. Do not commit `.env` or expose the key in screenshots. Use HTTPS and restrict access at the hosting/network layer where possible.
- The panel intentionally does not expose arbitrary MongoDB queries or full inventory editing.
