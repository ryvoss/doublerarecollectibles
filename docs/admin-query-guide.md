# Admin query development

The lazy authenticated Admin app owns its QueryClient. A confirmed logout, protected HTTP 401, or identity/session change clears both caches and cancels reads. A new session gets a new client. Keep Admin data in memory and preserve the server's private no-store policy.

## Read a resource

Use the definitions in [adminQueries.ts](../src/client/queries/adminQueries.ts). They pair normalized keys with the API path, response type, freshness policy and abortable `adminFetch` read. Reuse a definition whenever the response shape and scope match. Separate complete Show history, open sale options and active visit state because the endpoints return different projections. Include IDs and canonical filters in scope keys. Table sorting and instant client filters stay local when they only affect presentation.

```tsx
const inventory = useQuery(adminQuery.inventory());
const ledger = useQuery(adminQuery.ledger<AccountingReport>(range, from, to));
```

Use pending state for a first load, fetching state for a small refresh indicator, and a scoped retry for a read error. Keep data available when fetching the same key. If the user changes a date range, show cached data for that exact range or a placeholder. Keep local state for filters, active tabs, modals, and unsaved draft inputs. Initialize a draft from a server value at the start of editing and preserve dirty fields on subsequent reads.

## After a successful write

Preserve the existing `adminFetch` write and authorization path. Use `useMutation` for pending/error state or keep an existing guarded submit handler. Disable duplicate submission. The mutation can succeed even when the subsequent read fails. Keep write feedback separate from query errors, and offer a retry that only reruns the read.

```tsx
const invalidate = useAdminInvalidation();
const save = useMutation({
  mutationFn: saveExpenseWithAdminFetch,
  onSuccess: () => invalidate("accounting", "funds", "position"),
});
```

When the response carries a complete authoritative value, use `setConfirmedAdminData` with the existing query definition's key. It cancels a competing read and rejects attempts to write to a retired session cache. Updates and invalidations must follow server confirmation. Financial records, stock, FIFO, commitments, and finalized results always come from the server. Use the matrix in the [Phase 2 report](admin-performance-phase-2.md) to scope additional reads.

## Choose a freshness policy

Operational values start at 15 seconds, record lists at 45 seconds, reference options at 120 seconds and reports at 60 seconds. Inactive queries are collected after five minutes. A stale mounted query revalidates while keeping its cached data. An inactive invalidated query waits until observed. Focus and reconnect do not automatically revalidate business queries. A throttled authentication check on return is separate.

The snapshot-history GET writes today's snapshot. Use its dedicated definition, which permits an explicit interval load and retry. Do not prefetch it or include it in broad invalidations.

Remove any old effect or subscriber when moving a resource to TanStack Query. One definition should own the network read for each shape and scope.
