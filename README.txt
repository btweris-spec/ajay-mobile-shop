AJAY MOBILE SHOP now uses a Next.js 16 storefront and secure catalog administration.

The complete catalog seed is in src/data/compatibility.json. The original root data.json is retained unchanged.
The admin route is /admin. Its SQLite database must live on the Railway Volume mounted at /data.
Use docs/admin-dashboard.md for private environment variables, password hash setup, and backup configuration.
Do not commit credentials or change DNS as part of routine catalog publishing.
