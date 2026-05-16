import { downloadCsv } from '../../lib/download.js';

export const FINANCE_SAMPLE =
  'date,description,category,type,amount,currency\n2026-01-10,Customer payment,Sales,income,12000.00,USD\n2026-01-15,Team,Payroll,expense,7000.00,USD\n2026-01-20,Hosting,Software,expense,500.00,USD\n2026-02-10,Customer payment,Sales,income,14000.00,USD\n2026-02-15,Team,Payroll,expense,8500.00,USD\n2026-02-20,Hosting,Software,expense,650.00,USD\n';

/** Backward compatibility alias for the shared download utility. */
export const downloadFinanceCsv = downloadCsv;
