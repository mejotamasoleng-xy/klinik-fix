/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

export interface KpiStripItem {
  id: string;
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  tone?: 'default' | 'teal' | 'amber' | 'rose' | 'indigo';
  icon?: React.ReactNode;
  onClick?: () => void;
  actionLabel?: string;
}

interface KpiStripProps {
  items: KpiStripItem[];
  columns?: 3 | 4 | 5;
  className?: string;
}

const VALUE_TONE_CLASS: Record<NonNullable<KpiStripItem['tone']>, string> = {
  default: 'text-slate-900 dark:text-white',
  teal: 'text-teal-700 dark:text-teal-400',
  amber: 'text-amber-700 dark:text-amber-400',
  rose: 'text-rose-600 dark:text-rose-400',
  indigo: 'text-indigo-700 dark:text-indigo-400',
};

const ACTION_TONE_CLASS: Record<NonNullable<KpiStripItem['tone']>, string> = {
  default: 'text-slate-600 dark:text-slate-400',
  teal: 'text-teal-700 dark:text-teal-400',
  amber: 'text-amber-700 dark:text-amber-400',
  rose: 'text-rose-600 dark:text-rose-400',
  indigo: 'text-indigo-700 dark:text-indigo-400',
};

export default function KpiStrip({ items, columns = 4, className = '' }: KpiStripProps) {
  const gridCols =
    columns === 5
      ? 'grid-cols-2 lg:grid-cols-5'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-2 lg:grid-cols-4';

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden ${className}`}
    >
      <div
        className={`grid ${gridCols} divide-y lg:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800`}
      >
        {items.map((item, idx) => {
          const tone = item.tone ?? 'default';
          const spanLastOn5 =
            columns === 5 && idx === items.length - 1 ? 'col-span-2 lg:col-span-1' : '';

          const inner = (
            <>
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="truncate">{item.label}</span>
                {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              </div>

              <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                <span className={`text-2xl font-bold font-mono tracking-tight ${VALUE_TONE_CLASS[tone]}`}>
                  {item.value}
                </span>
                {item.unit && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {item.unit}
                  </span>
                )}
              </div>

              {(item.hint || item.actionLabel) && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  {item.hint ? (
                    <span className="text-slate-500 dark:text-slate-400 truncate">{item.hint}</span>
                  ) : (
                    <span />
                  )}
                  {item.actionLabel && (
                    <span
                      className={`font-medium shrink-0 group-hover:underline ${ACTION_TONE_CLASS[tone]}`}
                    >
                      {item.actionLabel}
                    </span>
                  )}
                </div>
              )}
            </>
          );

          if (item.onClick) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`${spanLastOn5} p-4 sm:p-5 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600`}
              >
                {inner}
              </button>
            );
          }

          return (
            <div key={item.id} className={`${spanLastOn5} p-4 sm:p-5 text-left`}>
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}
