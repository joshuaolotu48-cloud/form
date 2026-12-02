# Google Sheets registration setup

The website sends valid registrations to a Google Apps Script web app. The Apps Script receiver writes them to a `Registrations` tab in the Google Sheet it is bound to.

## Set up the sheet and receiver

1. Create a Google Sheet for the retreat registrations.
2. In that sheet, open **Extensions → Apps Script**.
3. Copy the spreadsheet ID from its URL. It is the text between `/d/` and `/edit`.
4. Replace the editor contents with `google-apps-script.js`. In the first few lines, replace `PASTE_YOUR_SPREADSHEET_ID_HERE` with that ID, then save the project.
5. In the editor, select `authorizeSpreadsheet` and click **Run** once to grant access to the target sheet.
6. Choose **Deploy → New deployment**, select **Web app**, and set **Execute as** to your account.
7. Set access to **Anyone** so guests can register without signing in, then deploy.
8. Copy the deployed web-app URL ending in `/exec`.
9. Open `script.js` in this website and paste the URL between the quotes in `GOOGLE_APPS_SCRIPT_URL`.
10. Submit one valid test registration and confirm that it appears in the `Registrations` tab.

The script opens the sheet directly by ID rather than relying on an active editor spreadsheet, which may not exist when the deployment handles a form submission. It creates the `Registrations` tab and its column headings the first time a valid registration is received. It independently checks required fields and the minimum age before writing any row.

After changing the code or spreadsheet ID, update the existing web-app deployment to a **New version** so the `/exec` URL runs the latest code.

## Privacy and submission notes

- The deployed web-app URL is public. Do not put Google account passwords, API keys, or other credentials in this website.
- Keep access to the spreadsheet limited to the people responsible for registrations. Review and remove the test row before opening registration.
- This form contains contact and address details, so publish a short privacy notice and retain the sheet only as long as needed.
- The browser uses a cross-origin `no-cors` request for Apps Script. It cannot read Google's response to confirm the row was saved. Check **Apps Script → Executions** and the sheet during setup and monitor them after launch.
