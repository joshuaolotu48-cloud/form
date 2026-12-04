const { google } = require("googleapis");
const {
  appendRegistration,
  prepareSheet,
  validateRegistration,
} = require("../../server");

let sheetsClient;
let prepareSheetPromise;

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  };
}

function getSheetsClient() {
  if (sheetsClient) {
    return sheetsClient;
  }

  const rawCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not configured in Netlify.");
  }

  let credentials;
  try {
    credentials = JSON.parse(rawCredentials);
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.");
  }

  if (
    credentials.type !== "service_account" ||
    typeof credentials.client_email !== "string" ||
    typeof credentials.private_key !== "string"
  ) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not a valid service-account key.");
  }

  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  sheetsClient = google.sheets({ version: "v4", auth });
  return sheetsClient;
}

async function ensureSheet(sheets) {
  if (!prepareSheetPromise) {
    prepareSheetPromise = prepareSheet(sheets).catch((error) => {
      prepareSheetPromise = undefined;
      throw error;
    });
  }
  await prepareSheetPromise;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  if (!process.env.GOOGLE_SHEETS_SPREADSHEET_ID) {
    console.error("GOOGLE_SHEETS_SPREADSHEET_ID is not configured in Netlify.");
    return jsonResponse(500, { error: "Registration service is not configured." });
  }

  const body = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : event.body || "";
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return jsonResponse(400, { error: "Request body must contain valid JSON." });
  }

  let registration;
  try {
    registration = validateRegistration(data);
  } catch (error) {
    if (error.code === "UNDERAGE" || error.statusCode === 400) {
      return jsonResponse(400, {
        error: error.message,
        ...(error.code === "UNDERAGE" ? { code: error.code } : {}),
      });
    }
    return jsonResponse(400, { error: "Please submit valid registration details." });
  }

  try {
    const sheets = getSheetsClient();
    await ensureSheet(sheets);
    await appendRegistration(sheets, registration);

    return jsonResponse(201, { ok: true });
  } catch (error) {
    const googleStatus = error.response?.status;
    console.error("Could not save registration:", {
      status: googleStatus || "configuration/runtime",
      message: error.message,
    });

    const message = googleStatus === 401
      ? "Google rejected the service-account authentication. Check the Netlify service-account setting."
      : googleStatus === 403
        ? "Google denied access. Enable the Sheets API and share the spreadsheet with the service account as an Editor."
        : googleStatus === 404
          ? "Google could not find the spreadsheet. Check the spreadsheet ID configured in Netlify."
          : "Could not save your registration right now. Please try again later.";

    return jsonResponse(502, {
      error: message,
      ...(googleStatus ? { code: "GOOGLE_SHEETS_ERROR", googleStatus } : {}),
    });
  }
};
