'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../../lib/auth-context';

export interface CustomerOption {
  id: string;
  name: string;
  phone_e164: string;
}

const EMPTY_CUSTOMERS: CustomerOption[] = [];

export function CustomerCombobox({
  id,
  value,
  onChange,
  initialCustomers = EMPTY_CUSTOMERS,
  required = false,
}: {
  id?: string;
  value: string;
  onChange: (customerId: string) => void;
  initialCustomers?: CustomerOption[];
  required?: boolean;
}) {
  const { authedFetch } = useAuth();
  const listId = useId();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<CustomerOption[]>(initialCustomers);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!search.trim()) {
      setOptions(initialCustomers);
    }
  }, [initialCustomers, search]);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      return;
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await authedFetch<{ items: CustomerOption[] }>(
          `/api/v1/customers?q=${encodeURIComponent(trimmed)}&limit=20`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setOptions(res.items);
        }
      } catch (err: unknown) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          // keep existing options on transient error
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [search, authedFetch]);

  const selected =
    options.find((c) => c.id === value) ?? initialCustomers.find((c) => c.id === value) ?? null;

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder={selected ? `${selected.name} (${selected.phone_e164})` : 'Search customer by name or phone...'}
        value={search}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
        className="min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3.5 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
      />
      {required ? (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => undefined}
          className="sr-only"
        />
      ) : null}
      {selected && !search ? (
        <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
          Selected: {selected.name} ({selected.phone_e164})
        </p>
      ) : null}
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="mt-1.5 max-h-52 overflow-y-auto rounded-[var(--cd-radius-md)] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-1 shadow-[var(--cd-shadow-card)]"
        >
          {loading ? (
            <li className="px-3 py-2 text-xs text-[var(--cd-text-muted)]">Searching...</li>
          ) : options.length === 0 ? (
            <li className="px-3 py-2 text-xs text-[var(--cd-text-muted)]">No matching customers</li>
          ) : (
            options.map((c) => (
              <li key={c.id} role="option" aria-selected={c.id === value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(c.id);
                    setSearch('');
                    setOpen(false);
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-between px-3 text-left text-sm hover:bg-[var(--cd-surface-muted)] ${
                    c.id === value ? 'bg-[var(--cd-accent-subtle)] font-medium' : ''
                  }`}
                >
                  <span>{c.name}</span>
                  <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                    {c.phone_e164}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
