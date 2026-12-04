// Synthetic Studio export for tests only (Table data / Chart data / Totals). Every id, title and number is invented.
// The SHAPE mirrors a public English sample (no licence: none of its rows are copied) and the documentation of an
// MIT-licensed third-party importer: Total row first, ids starting with '-' prefixed by a space (spreadsheet formula
// escape), «Mar 18, 2025» publish times, durations in seconds, '.' decimals, per-content daily rows equal to 0 before
// publication. Coherent on purpose: Totals adds up to the table's Total row and each content's days add up to its row.
export const STUDIO_TABLE = `Content,Video title,Video publish time,Duration,Views,Watch time (hours),Subscribers,Impressions,Impressions click-through rate (%)
Total,,,,1300,40.5,9,5000,6.5
 -AAAAAAAAAA,"Clip sintético, uno",Mar 18 2025,46,700,20.25,6,2000,9.1
BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,400,10.125,4,2500,5
`;
export const STUDIO_CHART = `Date,Content,Video title,Video publish time,Duration,Views
2025-03-17, -AAAAAAAAAA,"Clip sintético, uno","Mar 18, 2025",46,0
2025-03-17,BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,0
2025-03-18, -AAAAAAAAAA,"Clip sintético, uno","Mar 18, 2025",46,500
2025-03-18,BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,0
2025-03-19, -AAAAAAAAAA,"Clip sintético, uno","Mar 18, 2025",46,200
2025-03-19,BBBBBBBBBBB,Clip sintético dos,"Apr 5, 2025",19,400
`;
export const STUDIO_TOTALS = `Date,Views
2025-03-17,50
2025-03-18,650
2025-03-19,600
`;
