import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

export function AlertBanner({ error, successMsg }) {
  if (!error && !successMsg) return null;

  return (
    <div className="px-6 pt-3 shrink-0 space-y-2">
      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2 font-medium">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{successMsg}</span>
        </div>
      )}
    </div>
  );
}
