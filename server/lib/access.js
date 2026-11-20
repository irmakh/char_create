// Written by Irmak Hakman — 2026-11-20 13:53
// Campaign logins open or closed. The admin (char-sheet's super-admin) can close a campaign: then nobody but the
// admin can sign in to it in cc, and everyone else signed in to it is signed out at once.

export function createAccess(db) {
  const get = db.prepare('SELECT closed FROM campaign_access WHERE campaign_id = ?');
  const put = db.prepare(`INSERT INTO campaign_access (campaign_id, closed, changed_at) VALUES (?, ?, ?)
    ON CONFLICT(campaign_id) DO UPDATE SET closed = excluded.closed, changed_at = excluded.changed_at`);
  const all = db.prepare('SELECT campaign_id, closed, changed_at FROM campaign_access');
  return {
    isClosed: (campaignId) => !!(get.get(String(campaignId || '')) || {}).closed,
    set: (campaignId, closed) => put.run(String(campaignId), closed ? 1 : 0, new Date().toISOString()),
    // campaignId → { closed, changedAt }
    map: () => new Map(all.all().map((r) => [r.campaign_id, { closed: !!r.closed, changedAt: r.changed_at }])),
  };
}
