import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

import { accountingApi, PAGE_SIZE } from "../../api/accounting";
import { EntryRows } from "../../components/AccountingPanel";
import Field from "../../components/Field";
import { ACCOUNT_KEYS, accountName } from "../../lib/accounts";

/**
 * The Journal: every entry, newest first, fifty at a time behind Load more.
 * Its filters are the query string rather than state of its own, so refresh,
 * back, a link in from a panel and the same address re-visited all keep them
 * and all re-run the read (AGENTS, URL state).
 */
export default function Journal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const account = searchParams.get("account") ?? "";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const q = searchParams.get("q") ?? "";

  // Two filter changes can reach the page before it has re-rendered from the
  // first one, and setSearchParams builds each next string from the copy this
  // render saw — so the second would drop the first and bring back a filter the
  // first had just cleared. Each write therefore starts from the one before it,
  // and the copy is taken back from the location only once the location has
  // caught up with what was asked for, or when something else moved it — an
  // effect for a location we have already written past must not put the copy
  // back (AGENTS, URL state).
  const draft = useRef(searchParams);
  const asked = useRef<string[]>([]);
  useEffect(() => {
    const here = searchParams.toString();
    const waiting = asked.current;
    if (waiting.length === 0) {
      draft.current = searchParams;
      return;
    }
    const at = waiting.indexOf(here);
    if (at === waiting.length - 1) {
      // The location is the last thing written: caught up.
      waiting.length = 0;
      draft.current = searchParams;
    } else if (at < 0) {
      // Something other than a write moved the location: a link, back, a panel.
      waiting.length = 0;
      draft.current = searchParams;
    }
    // Otherwise this is a write we have already written past landing late —
    // the newest one is still on its way, so the draft stays where it is.
  }, [searchParams]);

  const query = useInfiniteQuery({
    queryKey: ["entries", "journal", { account, from, to, q }],
    queryFn: ({ pageParam }) =>
      accountingApi.entries({
        account: account || undefined,
        from: from || undefined,
        to: to || undefined,
        q: q || undefined,
        limit: PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.has_more ? allPages.length * PAGE_SIZE : undefined,
  });

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(draft.current);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    draft.current = next;
    asked.current.push(next.toString());
    // Typing a search rewrites the line rather than stacking an entry in the
    // history behind it; a chosen filter is a place back can return to.
    setSearchParams(next, { replace: key === "q" });
  };

  const entries = query.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <section className="panel">
      <h2>Journal</h2>
      <div className="journal-filters">
        <Field label="Account">
          <select
            className="filter-select"
            value={account}
            onChange={(event) => setFilter("account", event.target.value)}
          >
            <option value="">All accounts</option>
            {ACCOUNT_KEYS.map((key) => (
              <option key={key} value={key}>
                {accountName(key)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="From">
          <input
            type="date"
            value={from}
            onChange={(event) => setFilter("from", event.target.value)}
          />
        </Field>
        <Field label="To">
          <input
            type="date"
            value={to}
            onChange={(event) => setFilter("to", event.target.value)}
          />
        </Field>
        <Field label="Search entries">
          <input
            type="search"
            value={q}
            onChange={(event) => setFilter("q", event.target.value)}
          />
        </Field>
      </div>

      {query.isError ? (
        <p className="form-error" role="alert">
          {query.error instanceof Error
            ? query.error.message
            : "Could not load entries."}
        </p>
      ) : query.isLoading ? (
        <p className="muted">Loading…</p>
      ) : (
        <EntryRows entries={entries} empty="No entries match." />
      )}

      {query.hasNextPage ? (
        <button
          type="button"
          className="btn"
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        >
          {query.isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </section>
  );
}
