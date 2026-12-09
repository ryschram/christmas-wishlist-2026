# Gift Claim Sync Setup (Google Sheets + Apps Script)

This optional 2-minute setup lets gift-givers mark highlighted items as **Claimed** so nobody buys a duplicate — while keeping your wishlist 100% free and spoiler-free for you.

## Step 1: Create a Google Sheet
1. Go to https://sheets.new to create a blank Google Sheet.
2. Name it something like **Christmas Wishlist 2026 Claims** (and resist peeking at the `Claims` tab so your gifts stay a surprise!).

## Step 2: Add the Apps Script
1. In the Google Sheet menu, click **Extensions → Apps Script**.
2. Delete any starter code in `Code.gs`.
3. Copy the entire contents of `claim-backend/Code.gs` and paste it into the Apps Script editor.
4. Click the **Save** icon (or `Cmd + S`).

## Step 3: Deploy as a Web App
1. Click **Deploy → New deployment** (top right).
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Configure:
   - **Description:** `Wishlist Claim Sync`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
4. Click **Deploy**.
5. If prompted to authorize access:
   - Click **Authorize access** → choose your Google account.
   - If Google shows an *"unverified app"* warning (normal for your own personal scripts), click **Advanced → Go to [Project Name] (unsafe) → Allow**.
6. Copy the **Web app URL** (it ends in `/exec`).

## Step 4: Connect It to Your Wishlist
1. Paste your `/exec` Web app URL into the `"claimApiUrl"` field inside `<script id="wishlist-data">` in `index.html` (or paste the URL in chat and I'll add it for you).
2. Commit and push in GitHub Desktop.
3. On your own browser/phone, click **Spoiler-Free Mode** at the top right of the page once (or open the site with `?spoiler-free`) so your browser remembers to hide claimed gift statuses from you.

## Managing Edge Cases
- **Accidental claim on another device:** If a family member claims something on their phone and later wants it reset from a different device, you (or a trusted helper) can simply delete that item's row in the `Claims` tab of the Google Sheet.
- **Testing the shopper view yourself:** Toggle **Spoiler-Free Mode** off in the footer whenever you want to preview what gift-givers see, then toggle it back on before sharing the link.
