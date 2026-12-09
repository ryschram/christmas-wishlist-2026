/**
 * Ryan's Christmas Wishlist 2026 — Gift Claim Sync Backend (Google Apps Script)
 *
 * Stores claimed item IDs in a "Claims" tab of the bound Google Sheet.
 * - GET  returns { ok: true, claimedIds: [...] } (never exposes tokens or buyer info)
 * - POST { action: "claim", itemId, itemTitle, claimToken } marks an item as claimed
 * - POST { action: "unclaim", itemId, claimToken } undoes a claim if the browser token matches
 *
 * Tip: Deploy as a Web App (Execute as: Me, Who has access: Anyone).
 * See claim-backend/SETUP.md for step-by-step instructions.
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

function getClaimedIds_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  const seen = {};
  const ids = [];
  for (var i = 0; i < values.length; i++) {
    const id = String(values[i][0] || '').trim();
    if (id && !seen[id]) {
      seen[id] = true;
      ids.push(id);
    }
  }
  return ids;
}

function findRowByItemId_(sheet, itemId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === itemId) {
      return {
        rowNumber: i + 2,
        tokenHash: String(rows[i][3] || '').trim()
      };
    }
  }
  return null;
}

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try {
    const sheet = getOrCreateSheet_();
    return jsonOutput_({
      ok: true,
      claimedIds: getClaimedIds_(sheet)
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

    if (!itemId) {
      return jsonOutput_({ ok: false, error: 'missing_item_id' });
    }

    const sheet = getOrCreateSheet_();

    if (action === 'claim') {
      if (!claimToken) {
        return jsonOutput_({ ok: false, error: 'missing_token' });
      }

      const existing = findRowByItemId_(sheet, itemId);
      if (existing) {
        return jsonOutput_({
          ok: false,
          error: 'already_claimed',
          claimedIds: getClaimedIds_(sheet)
        });
      }

      sheet.appendRow([
        itemId,
        itemTitle,
        new Date().toISOString(),
        hashToken_(claimToken)
      ]);
      SpreadsheetApp.flush();

      return jsonOutput_({
        ok: true,
        claimedIds: getClaimedIds_(sheet)
      });
    }

    if (action === 'unclaim') {
      if (!claimToken) {
        return jsonOutput_({ ok: false, error: 'missing_token' });
      }

      const existing = findRowByItemId_(sheet, itemId);
      if (!existing) {
        return jsonOutput_({
          ok: true,
          claimedIds: getClaimedIds_(sheet)
        });
      }

      if (existing.tokenHash && existing.tokenHash !== hashToken_(claimToken)) {
        return jsonOutput_({
          ok: false,
          error: 'token_mismatch',
          claimedIds: getClaimedIds_(sheet)
        });
      }

      sheet.deleteRow(existing.rowNumber);
      SpreadsheetApp.flush();

      return jsonOutput_({
        ok: true,
        claimedIds: getClaimedIds_(sheet)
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
