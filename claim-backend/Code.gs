/**
 * Ryan & Jill's Christmas Wishlist 2026 — Gift Claim Sync Backend (Google Apps Script)
 *
 * Stores claimed items in a "Claims" tab of the bound Google Sheet.
 * Supports both single-quantity items (default) and multi-quantity items (e.g., up to 3 pairs).
 *
 * - GET  returns { ok: true, claimedIds: [...], claimCounts: { [itemId]: count } }
 * - POST { action: "claim", itemId, itemTitle, claimToken, maxQuantity } adds a claim row
 * - POST { action: "unclaim", itemId, claimToken } deletes the matching browser's claim row
 *
 * Updating an existing deployment without changing your URL:
 *   Extensions -> Apps Script -> Save -> Deploy -> Manage deployments -> Edit (pencil)
 *   -> Version: "New version" -> Deploy.
 */

const SHEET_NAME = 'Claims';
const HEADERS = ['Item ID', 'Item Title', 'Claimed At (UTC)', 'Token Hash'];

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function hashToken_(token) {
  const raw = String(token || '').trim();
  if (!raw) return '';
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return digest
    .map(function (b) {
      const hex = (b < 0 ? b + 256 : b).toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    })
    .join('');
}

function getClaimSummary_(sheet) {
  const lastRow = sheet.getLastRow();
  const counts = {};
  const ids = [];
  if (lastRow < 2) {
    return { claimedIds: ids, claimCounts: counts };
  }
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    const id = String(values[i][0] || '').trim();
    if (!id) continue;
    if (!counts[id]) {
      counts[id] = 1;
      ids.push(id);
    } else {
      counts[id] += 1;
    }
  }
  return { claimedIds: ids, claimCounts: counts };
}

function findMatchingRow_(sheet, itemId, tokenHash) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { hasAnyForItem: false, matchRowNumber: null };
  const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  var hasAnyForItem = false;
  var matchRowNumber = null;
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0] || '').trim() === itemId) {
      hasAnyForItem = true;
      var rowHash = String(rows[i][3] || '').trim();
      if (!rowHash || rowHash === tokenHash) {
        matchRowNumber = i + 2;
        break;
      }
    }
  }
  return { hasAnyForItem: hasAnyForItem, matchRowNumber: matchRowNumber };
}

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try {
    const sheet = getOrCreateSheet_();
    const summary = getClaimSummary_(sheet);
    return jsonOutput_({
      ok: true,
      claimedIds: summary.claimedIds,
      claimCounts: summary.claimCounts
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: 'server_error',
      message: String(err && err.message ? err.message : err)
    });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);
    const action = String(data.action || '').trim().toLowerCase();
    const itemId = String(data.itemId || '').trim();
    const itemTitle = String(data.itemTitle || '').trim().slice(0, 200);
    const claimToken = String(data.claimToken || '').trim();
    const parsedMax = parseInt(data.maxQuantity, 10);
    const maxQuantity = !isNaN(parsedMax) && parsedMax > 0 ? Math.min(parsedMax, 99) : 1;

    if (!itemId) {
      return jsonOutput_({ ok: false, error: 'missing_item_id' });
    }

    const sheet = getOrCreateSheet_();

    if (action === 'claim') {
      if (!claimToken) {
        return jsonOutput_({ ok: false, error: 'missing_token' });
      }

      const before = getClaimSummary_(sheet);
      const currentCount = before.claimCounts[itemId] || 0;
      if (currentCount >= maxQuantity) {
        return jsonOutput_({
          ok: false,
          error: 'already_claimed',
          claimedIds: before.claimedIds,
          claimCounts: before.claimCounts
        });
      }

      sheet.appendRow([
        itemId,
        itemTitle,
        new Date().toISOString(),
        hashToken_(claimToken)
      ]);
      SpreadsheetApp.flush();

      const after = getClaimSummary_(sheet);
      return jsonOutput_({
        ok: true,
        claimedIds: after.claimedIds,
        claimCounts: after.claimCounts
      });
    }

    if (action === 'unclaim') {
      if (!claimToken) {
        return jsonOutput_({ ok: false, error: 'missing_token' });
      }

      const lookup = findMatchingRow_(sheet, itemId, hashToken_(claimToken));
      if (!lookup.hasAnyForItem) {
        const current = getClaimSummary_(sheet);
        return jsonOutput_({
          ok: true,
          claimedIds: current.claimedIds,
          claimCounts: current.claimCounts
        });
      }

      if (!lookup.matchRowNumber) {
        const current = getClaimSummary_(sheet);
        return jsonOutput_({
          ok: false,
          error: 'token_mismatch',
          claimedIds: current.claimedIds,
          claimCounts: current.claimCounts
        });
      }

      sheet.deleteRow(lookup.matchRowNumber);
      SpreadsheetApp.flush();

      const after = getClaimSummary_(sheet);
      return jsonOutput_({
        ok: true,
        claimedIds: after.claimedIds,
        claimCounts: after.claimCounts
      });
    }

    return jsonOutput_({ ok: false, error: 'invalid_action' });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: 'server_error',
      message: String(err && err.message ? err.message : err)
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {
      // Ignore if lock was not acquired
    }
  }
}
