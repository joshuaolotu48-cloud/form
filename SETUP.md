# Deploy the registration form on Netlify

The site publishes only the `public` folder. Netlify runs the Google Sheets integration as a serverless function; the service-account key is stored in Netlify environment variables and is not included in the website or Git repository.

## Before deploying

1. In Google Cloud, keep the Sheets API enabled and share the spreadsheet with the service account's email address as an **Editor**.
2. Copy the spreadsheet ID from the sheet URL (between `/d/` and `/edit`).
3. Check `.gitignore` includes `.env`, `secrets/`, and service-account JSON patterns. Never commit or upload the service-account JSON key.
4. Push the project to a GitHub repository. Include:
   - `public/`
   - `netlify/functions/`
   - `netlify.toml`
   - `package.json` and `package-lock.json`
   - `server.js` (shared validation and Sheets helpers used by the function)
5. Do **not** push `.env`, `secrets/`, `node_modules/`, or any service-account key JSON file. The QR image is generated later and is also ignored.

## Deploy on Netlify

1. Sign in to Netlify and choose **Add new site → Import an existing project**. Connect the GitHub repository.
2. Netlify should read `netlify.toml`: publish directory is `public`; functions directory is `netlify/functions`. No build command is required.
3. In the Netlify site settings, open **Environment variables** and add:
   - `GOOGLE_SHEETS_SPREADSHEET_ID` — the spreadsheet ID.
   - `GOOGLE_SERVICE_ACCOUNT_JSON` — the entire downloaded service-account JSON contents. Paste it as the value of this secret variable, not into a project file. If needed, use a one-line/minified JSON value.
   - `SHEET_NAME` — `Registrations` (optional; this is the default).
4. Make sure the service-account variable is available to **Functions**. Save the variables and trigger a deploy/redeploy so the function receives them.
5. Open the public `https://<your-site-name>.netlify.app` address, submit a test registration, and verify its row in the spreadsheet.

The `/api/registrations` route is rewritten to the Netlify function. The function validates the submission and appends it to the sheet. It creates or updates the expected headers as needed. The `/api/schools` function combines the six listed schools with school names already recorded in the spreadsheet, so a submitted "Other" school becomes available as an option for later visitors.

## Create the event QR code

After Netlify assigns the final public URL, run this from the project folder:

```powershell
npm.cmd run qr -- https://your-site-name.netlify.app
```

This creates `registration-qr.png` in the project folder. Scan it with a phone camera and confirm it opens your live form before printing or sharing it. If you later change the Netlify site URL, create a new QR code with the new URL.

## Local testing

For local development, keep using `.env` and the private key in `secrets/service-account.json`, then run `npm.cmd start` and open `http://localhost:3002`. Do not deploy the local key file.

## Data handling

- The form requires a phone number and birth year, allows email and school to be blank, and accepts attendees of any age.
- Students can choose one of the listed schools or enter a new name with **Other**. Submitted school names are added to the spreadsheet-backed options for later visitors.
- The optional **I am not a student** checkbox is recorded as attendee type; unchecked registrations are recorded as students.
- Keep the spreadsheet private to organizers, explain how attendee contact/address details will be used, and delete them when no longer needed.
