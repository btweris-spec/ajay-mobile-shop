# AJAY MOBILE SHOP

Premium mobile spare-parts compatibility storefront and secure catalog admin.

- Public storefront: `/`
- Admin dashboard: `/admin` (private sign-in required)
- Full source catalog seed: `src/data/compatibility.json`
- Original uploaded catalog metadata: `data.json` (retained unchanged)

## Local development

Use Node.js 24 or newer. Configure the variables in `docs/admin-dashboard.md`, then run `npm run dev`.

## Production

Railway builds the root `Dockerfile`. Attach a persistent Volume at `/data` and configure the private service variables described in `docs/admin-dashboard.md`. Catalog updates are saved to SQLite and become visible without a redeploy.

Checks: `npm run check` and `npm run test:admin`.
