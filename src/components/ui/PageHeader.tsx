/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  toolbar?: React.ReactNode;
}

export default function PageHeader({
  eyebrow,
  title,
  description,
  meta,
  actions,
  toolbar,
}: PageHeaderProps) {
  return (
    <section className="no-print print:hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 px-4 py-4 sm:px-6 sm:py-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 tracking-wide">
              {eyebrow}
            </div>
          )}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {title}
            </h1>
            {meta && (
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {meta}
              </div>
            )}
          </div>
          {description && (
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        )}
      </div>

      {toolbar && (
        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800/90">
          {toolbar}
        </div>
      )}
    </section>
  );
}
