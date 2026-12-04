// Decision tracking: finding → decision → prepared content → publication → review.

export const DECISION_STATUSES = ['decidida', 'en preparación', 'publicada', 'revisada'];
export const VERDICTS = ['confirmada', 'refutada', 'no concluyente'];

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Decisions whose review date has arrived and that have not been reviewed yet. */
export function dueReviews(decisions, today) {
  return decisions.filter(d => d.reviewDate && d.reviewDate <= today && !d.outcome?.reviewedAt)
    .sort((a, b) => a.reviewDate.localeCompare(b.reviewDate));
}

/** Finds a published video in the user's own analytics reports (CSV imports or API snapshots). */
export function findVideoInReports(reports, videoId) {
  const found = [];
  for (const r of reports) {
    const row = (r.videos || []).find(v => v.videoId === videoId);
    if (row) found.push({ reportId: r.id, title: r.title, periodStart: r.periodStart, periodEnd: r.periodEnd, source: r.source || 'studio-csv', metrics: row.metrics });
  }
  return found;
}

export function decisionFromResearch(research, summaryText, now = new Date().toISOString()) {
  return {
    id: crypto.randomUUID(), type: 'decision', status: 'decidida',
    title: (research.proposal?.title || research.title || '').slice(0, 200),
    finding: summaryText.slice(0, 2000),
    hypothesis: (research.opportunity || '').slice(0, 2000),
    expected: '',
    researchId: research.id,
    evidenceRefs: [
      ...(research.evidence || []).map(e => ({ kind: 'evidencia', label: `${e.stance}: ${e.text}`.slice(0, 300), ref: (e.ref || '').slice(0, 300) })),
      ...(research.examples || []).map(e => ({ kind: 'video', label: e.note || 'Ejemplo público', ref: e.videoId }))
    ].slice(0, 100),
    workItemId: '', publishedVideoId: '', reviewDate: '', outcome: null, createdAt: now
  };
}
