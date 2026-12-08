# Backend tests

The backend test suite uses Jest. Unit tests do not need a database:

```bash
npm test
```

Any database-backed test must use a dedicated, disposable PostgreSQL database. Create a separate database with your PostgreSQL provider or local PostgreSQL tools (for example, `createdb hospital_billing_test`), then configure its connection string in `TEST_DATABASE_URL`. Do not use the application database. A local shell example is:

```bash
export TEST_DATABASE_URL='postgresql://USER:PASSWORD@HOST/hospital_billing_test'
```

Replace the placeholders locally; never commit the real URL. Test helpers load local environment settings, require `TEST_DATABASE_URL`, and stop before connecting if it is missing or points to the same database as `DATABASE_URL`. They do not fall back to `DATABASE_URL`.

To create/update the schema on the dedicated test database, run:

```bash
npm run db:test:push
```

This command uses `drizzle.test.config.ts`, which validates the separate test database URL before Drizzle Kit can connect. Keep the test database URL private and out of Git. The concurrency test planned for Day 2 must only run against this database.

The application also requires `STAFF_DISCOUNT_LIMIT`, a non-negative amount with at most two decimal places (for example, `100.00`). Receptionists and Accountants can apply discounts up to this amount; Admins can exceed it. Set this value in the backend's local environment file and do not commit secrets.
