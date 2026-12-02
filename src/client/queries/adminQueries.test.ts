import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryObserver } from "@tanstack/react-query";
import { adminQuery, AdminReadError } from "./adminQueries";
import { createAdminQueryClient, invalidateAdminQueries, retireAdminQueries, setConfirmedAdminData } from "./queryClient";
import type { FundsSummary } from "./adminTypes";

function balance(sealedBalance: number): FundsSummary {
  return { sealedBalance, totalBusinessFunds: sealedBalance, singlesBalance: 0, singlesCashBalance: 0, singlesDigitalBalance: 0, singlesUnallocatedBalance: 0 };
}

test("same resource and equivalent query scopes reuse in-flight work", async () => {
  const client = createAdminQueryClient();
  try {
    const left = adminQuery.performance<number>(new URLSearchParams("showId=4&from=2026-11-01&to="));
    const right = adminQuery.performance<number>(new URLSearchParams("from=2026-11-01&showId=4"));
    assert.deepEqual(left.queryKey, right.queryKey);
    assert.notDeepEqual(left.queryKey, adminQuery.performance(new URLSearchParams("showId=5&from=2026-11-01")).queryKey);
    assert.deepEqual(adminQuery.ledger("All Time", "2026-11-01").queryKey, adminQuery.ledger("All Time").queryKey);
    let calls = 0;
    const queryFn = async () => ++calls;
    assert.deepEqual(await Promise.all([client.fetchQuery({ ...left, queryFn }), client.fetchQuery({ ...right, queryFn })]), [1, 1]);
    assert.equal(await client.fetchQuery({ ...left, queryFn }), 1);
    assert.equal(calls, 1);
  } finally { retireAdminQueries(client); }
});

test("invalidation refreshes active affected queries and marks inactive queries stale", async () => {
  const client = createAdminQueryClient();
  const ledger = adminQuery.ledger<number>();
  const funds = adminQuery.funds();
  const stock = adminQuery.inventory();
  const orders = adminQuery.orders<number>();
  const history = adminQuery.snapshotHistory<number>("weekly");
  let ledgerReads = 0;
  let fundsReads = 0;
  const observer = new QueryObserver(client, { ...ledger, queryFn: async () => ++ledgerReads });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await client.fetchQuery({ ...ledger, queryFn: async () => ++ledgerReads });
    await client.fetchQuery({ ...funds, queryFn: async () => balance(++fundsReads) });
    client.setQueryData(stock.queryKey, []);
    client.setQueryData(orders.queryKey, 8);
    client.setQueryData(history.queryKey, 9);
    await invalidateAdminQueries(client, ["accounting", "funds", "position"]);
    assert.equal(ledgerReads, 2);
    assert.equal(fundsReads, 1);
    assert.equal(client.getQueryState(funds.queryKey)?.isInvalidated, true);
    assert.equal(client.getQueryState(stock.queryKey)?.isInvalidated, false);
    assert.equal(client.getQueryState(orders.queryKey)?.isInvalidated, false);
    await invalidateAdminQueries(client);
    assert.equal(client.getQueryState(history.queryKey)?.isInvalidated, false);
  } finally { unsubscribe(); retireAdminQueries(client); }
});

test("a confirmed update prevents older reads from overwriting data and retired clients cannot restore it", async () => {
  const old = createAdminQueryClient();
  const replacement = createAdminQueryClient();
  const funds = adminQuery.funds();
  let finish: (data: FundsSummary) => void = () => {};
  let signal: AbortSignal | undefined;
  const pending = old.fetchQuery({ ...funds, queryFn: ({ signal: current }) => {
    signal = current;
    return new Promise(resolve => { finish = resolve; });
  } }).catch(() => undefined);
  setConfirmedAdminData(old, funds.queryKey, balance(5));
  finish(balance(1));
  await pending;
  assert.equal(signal?.aborted, true);
  assert.equal(old.getQueryData(funds.queryKey)?.sealedBalance, 5);
  old.getMutationCache().build(old, { mutationFn: async () => 1 });
  retireAdminQueries(old);
  setConfirmedAdminData(old, funds.queryKey, balance(99));
  assert.equal(old.getQueryData(funds.queryKey), undefined);
  assert.equal(old.getMutationCache().getAll().length, 0);
  assert.equal(replacement.getQueryData(funds.queryKey), undefined);
  retireAdminQueries(replacement);
});

test("authorization failures and financial mutations do not retry", async () => {
  const client = createAdminQueryClient();
  try {
    for (const status of [400, 401, 403, 409]) {
      let attempts = 0;
      const options = adminQuery.order(status);
      await assert.rejects(client.fetchQuery({ ...options, queryFn: async () => {
        attempts++;
        throw new AdminReadError(status, "Rejected");
      } }), /Rejected/);
      assert.equal(attempts, 1);
    }
    let attempts = 0;
    const mutation = client.getMutationCache().build(client, client.defaultMutationOptions({
      mutationFn: async () => { attempts++; throw new Error("Commit status unknown"); },
    }));
    await assert.rejects(mutation.execute(undefined), /Commit status unknown/);
    assert.equal(attempts, 1);
  } finally { retireAdminQueries(client); }
});
