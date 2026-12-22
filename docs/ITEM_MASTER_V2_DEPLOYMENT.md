# Item Master V2 deployment

## Browser deployment

The existing GitHub Pages build uses IndexedDB by default. The master, versions, rules and explicit approvals persist in that browser and origin. Browser data can be cleared or evicted. Each browser has its own database. Distributor workbooks are held in memory. Export a separate copy of important data before clearing browser storage.

## Shared deployment

Use Node.js 24 and a persistent SQLite volume. Run npm ci, then build the frontend with VITE_ITEM_MASTER_API_URL set to the HTTPS API base, including /api/item-mapping. For a same-origin deployment set it to /api/item-mapping. The API is optional and is not provided by GitHub Pages.

The included Dockerfile builds the app and serves the API and static files on port 8080. Build it with docker build -f Dockerfile.item-master -t item-master-v2 . Set ITEM_MASTER_USERS_JSON using a secret manager. It is a JSON object keyed by individual random tokens of at least 24 characters. Each value contains a name and a role of admin, reviewer or viewer. Do not commit tokens or place them in frontend environment variables. Administrators manage master versions and rules. Reviewers approve and reject. Viewers can read the shared master and history.

Mount a persistent volume at /data. Configure a TLS reverse proxy in front of the service and restrict network access to company users. Set HOST=0.0.0.0 inside the container. For a separately hosted frontend, set ITEM_MASTER_ALLOWED_ORIGIN to its exact HTTPS origin and set VITE_ITEM_MASTER_API_URL at build time to the API base. For GitHub Pages, set the repository Actions variable ITEM_MASTER_API_URL to that HTTPS API base. The frontend prompts each user for their assigned token. Tokens are held in memory. Rotate tokens through the server secret configuration and restart the service.

The service stores master versions, approval identities, reasons, authors, timestamps and audit history in SQLite. Distributor files remain in the browser, but saved approval records include the distributor, source name and alias. Treat the database and backups as confidential. Restrict access to the database and service logs. For enterprise SSO, place the service behind an authenticated company gateway and replace the token provisioner with the approved identity integration before broad rollout.

## Backup and recovery

Use the SQLite online backup API or the SQLite CLI .backup command to create a consistent backup while the service is running. Include the complete database, which contains historical snapshots. Do not copy only the main file while WAL writes are active. Encrypt backups, restrict access and test restore into an isolated service instance. Stop the service before replacing the database during recovery. Validate the active version and a sample approval after restore.

## Verification

Run npm test and npm run build. To audit historical workbooks locally, run node scripts/audit-item-mapping.mjs "master.xlsx" "report.xlsx". The audit reports status counts and does not claim accuracy without independently verified labels. Historical reports with mapping decision headers are evaluated without their prior generated codes.
