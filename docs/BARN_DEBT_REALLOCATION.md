# إحلال العنبر

Administrators can redistribute a barn's entire positive debt among 1–100 existing or new barns belonging to the same client. Open the barn, choose **إحلال العنبر**, enter allocations, review, and confirm.

## Accounting rules

- The source balance becomes zero at commit. Later invoices, payments, cancellations, or opening-debt edits can change it normally.
- Existing destination balances increase by their allocations; new barns start with zero opening debt and receive an allocation.
- Allocations must exactly match the fresh source debt. Four decimal places are supported.
- Invoices, payments, inventory, profit, cash, and the client's total debt are not changed. Transfers are separate, paired accounting movements—not payments or sales.
- Statements and PDFs show incoming/outgoing transfers. Date-filtered opening balances include earlier transfers. Barn billing cycles include their own transfers and carry them into the next cycle.
- Audit records retain the actor, timestamp, notes, names, amounts, and destination before/after balances. Saved transfers cannot be edited or deleted; referenced barns cannot be deleted.

## Reliability and permissions

Both Node and Edge APIs enforce administrator permissions for creation/history. PostgreSQL validates ownership and exact amounts, creates new barns and the transfer in one transaction, and rolls everything back on failure.

An idempotency UUID identifies each operation. Retrying the same request returns its original result; changing a reused request is rejected. The browser preserves uncertain requests in session storage so network failures or reloads can be recovered without another transfer.

Transfers and barn-cycle changes briefly acquire table-level write locks covering barns, invoices, payments, cycles, and transfers. Ordinary reads continue. This also coordinates with existing writers that do not use advisory locks. This conservative approach serializes writes during the short transaction and should be load-tested before high-volume use. The isolated PGlite tests do not simulate multiple PostgreSQL sessions.

## Deployment order

Implementation does not itself deploy or modify production data.

1. Back up the database and apply `supabase/migrations/20260921180000_barn_debt_reallocations.sql` to the correct Supabase project.
2. Deploy the updated Edge API (including `debt_reallocation.js`), or restart the updated Node API where used.
3. Build and publish the frontend using this project's existing FTP deployment settings. Its public site is **https://elm7l.rf.gd/**.
4. Verify administrator access and existing balance/statement screens before using the feature with real accounts.

The updated APIs depend on the migration. Do not publish the frontend/API first. After real transfers exist, do not roll back to code that ignores transfer movements; retain the ledger and roll forward with a fix.

## Local verification

```sh
npm run test:barn-reallocation
npm run test:unit
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
# In another terminal; this specific suite intercepts all API traffic:
STAGING_MODE=true npx playwright test tests/e2e/barn-reallocation.spec.ts --reporter=list
```

The database suite uses an isolated in-memory PostgreSQL engine, applies the actual migration, and exercises shared logic plus both backend implementations. The browser suite mocks every API request and blocks external network access. Neither suite needs production credentials.
