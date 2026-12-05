const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { google } = require("googleapis");

const PORT = Number(process.env.PORT || 3002);
const HOST = process.env.HOST || "127.0.0.1";
const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
const SHEET_NAME = process.env.SHEET_NAME || "Registrations";
const CURRENT_YEAR = 2026;
const MAX_BODY_BYTES = 10_000;
const WEB_ROOT = path.join(__dirname, "public");
const KNOWN_SCHOOLS = [
  "Ikeja Senior High School",
  "State Senior High School",
  "Opebi Junior Grammar School",
  "Opebi Senior Grammar School",
  "Ikeja Junior High School",
  "Apostolic Faith Secondary School",
];
const HEADERS = [
  "Submitted at",
  "Full name",
  "Gender",
  "Phone number",
  "House address",
  "Email",
  "Year of birth",
  "Attendee type",
  "School",
];
const LEGACY_HEADERS = [
  "Submitted at",
  "Full name",
  "Gender",
  "House address",
  "Email",
  "Year of birth",
];
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
};

const publicFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/script.js", "script.js"],
  ["/styles.css", "styles.css"],
  ["/assets/december-retreat-banner.png", "assets/december-retreat-banner.png"],
]);

function validateConfiguration() {
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialsPath) {
    throw new Error("Set GOOGLE_APPLICATION_CREDENTIALS in .env to your service-account JSON file.");
  }
  if (!fs.existsSync(path.resolve(credentialsPath))) {
    throw new Error("The service-account JSON file was not found at GOOGLE_APPLICATION_CREDENTIALS.");
  }
  if (!SPREADSHEET_ID) {
    throw new Error("Set GOOGLE_SHEETS_SPREADSHEET_ID in .env to the spreadsheet ID.");
  }
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be a valid TCP port.");
  }
}

function validateRegistration(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw requestError("Please submit valid registration details.");
  }

  const fullName = boundedString(data.fullName, 1, 120, "Full name");
  const phone =
    data.phone === undefined ||
    data.phone === null ||
    (typeof data.phone === "string" && !data.phone.trim())
      ? ""
      : boundedString(data.phone, 1, 24, "Phone number");
  const school =
    data.school === undefined || data.school === null || (typeof data.school === "string" && !data.school.trim())
      ? ""
      : boundedString(data.school, 1, 120, "School");
  const isNonStudent = data.isNonStudent === true;
  const address = boundedString(data.address, 1, 240, "House address");
  const email =
    data.email === undefined ||
    data.email === null ||
    (typeof data.email === "string" && !data.email.trim())
      ? ""
      : boundedString(data.email, 3, 254, "Email address");
  const { gender } = data;
  const birthYear = Number(data.birthYear);

  const phoneDigits = phone.replace(/\D/g, "");
  if (
    phone &&
    (!/^[+()\d\s-]+$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15)
  ) {
    throw requestError("Enter a valid phone number with 7 to 15 digits.");
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw requestError("Please enter a valid email address.");
  }
  if (gender !== "Female" && gender !== "Male") {
    throw requestError("Please select a valid gender.");
  }
  if (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > CURRENT_YEAR) {
    throw requestError("Enter a valid four-digit year of birth.");
  }
  return {
    fullName,
    gender,
    phone,
    address,
    email,
    birthYear,
    attendeeType: isNonStudent ? "Non-student" : "Student",
    school,
  };
}

function boundedString(value, minLength, maxLength, label) {
  if (typeof value !== "string") {
    throw requestError(`${label} is required.`);
  }

  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw requestError(`${label} must be between ${minLength} and ${maxLength} characters.`);
  }
  return trimmed;
}

function requestError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

async function readJsonBody(request) {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    const error = new Error("Content-Type must be application/json.");
    error.statusCode = 415;
    throw error;
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Request is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must contain valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

async function prepareSheet(sheets) {
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
    fields: "sheets.properties.sheetId,sheets.properties.title",
  });
  const existingSheet = metadata.data.sheets?.find(
    (sheet) => sheet.properties.title === SHEET_NAME,
  );

  if (!existingSheet) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: {
        requests: [{ addSheet: { properties: { title: SHEET_NAME } } }],
      },
    });
    await writeHeaders(sheets);
    return;
  }

  const header = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1:I1`,
  });
  let existingHeaders = header.data.values?.[0] || [];
  if (!existingHeaders.length) {
    await writeHeaders(sheets);
  } else if (LEGACY_HEADERS.every((value, index) => existingHeaders[index] === value)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: {
        requests: [{
          insertDimension: {
            range: {
              sheetId: existingSheet.properties.sheetId,
              dimension: "COLUMNS",
              startIndex: 3,
              endIndex: 4,
            },
            inheritFromBefore: false,
          },
        }],
      },
    });
    existingHeaders = HEADERS.slice(0, 7);
    await writeHeaders(sheets);
  }

  if (existingHeaders.length) {
    const baseHeaders = HEADERS.slice(0, 7);
    const hasCurrentBaseHeaders = baseHeaders.every(
      (value, index) => existingHeaders[index] === value,
    );
    if (hasCurrentBaseHeaders && existingHeaders.length === 7) {
      await writeHeaders(sheets);
    } else if (!HEADERS.every((value, index) => existingHeaders[index] === value)) {
      throw new Error(
        `The "${SHEET_NAME}" tab has unexpected column headers. Update them to: ${HEADERS.join(", ")}.`,
      );
    }
  }
}

async function writeHeaders(sheets) {
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1:I1`,
    valueInputOption: "RAW",
    requestBody: { values: [HEADERS] },
  });
}

async function appendRegistration(sheets, registration) {
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A:I`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[
        new Date().toISOString(),
        registration.fullName,
        registration.gender,
        registration.phone,
        registration.address,
        registration.email,
        registration.birthYear,
        registration.attendeeType,
        registration.school,
      ]],
    },
  });
}

async function getSchoolOptions(sheets) {
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!I2:I`,
  });
  const schoolsByName = new Map(
    KNOWN_SCHOOLS.map((school) => [school.toLocaleLowerCase(), school]),
  );

  for (const [value] of result.data.values || []) {
    if (typeof value !== "string" || !value.trim()) {
      continue;
    }

    const school = value.trim();
    const normalizedSchool = school.toLocaleLowerCase();
    if (!schoolsByName.has(normalizedSchool)) {
      schoolsByName.set(normalizedSchool, school);
    }
  }

  return [...schoolsByName.values()];
}

function createServer(sheets) {
  return http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (requestUrl.pathname === "/api/schools") {
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      try {
        sendJson(response, 200, { schools: await getSchoolOptions(sheets) });
      } catch (error) {
        console.error("Could not load school options:", error.message);
        sendJson(response, 502, { error: "Could not load school options right now." });
      }
      return;
    }

    if (requestUrl.pathname === "/api/registrations") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      try {
        const registration = validateRegistration(await readJsonBody(request));
        await appendRegistration(sheets, registration);
        sendJson(response, 201, { ok: true });
      } catch (error) {
        const googleStatus = error.response?.status || (Number.isInteger(error.code) ? error.code : null);
        if (googleStatus) {
          const googleError = error.response?.data?.error;
          const reason =
            googleError?.errors?.[0]?.reason ||
            googleError?.details?.[0]?.reason ||
            googleError?.status ||
            "unknown";
          console.error("Google Sheets API request failed:", {
            status: googleStatus,
            reason,
            message: error.message,
          });

          const message =
            googleStatus === 401
              ? "Google rejected the service-account authentication. Check that the key is active and belongs to the service account shared with this spreadsheet."
              : googleStatus === 403
                ? "Google denied access to the spreadsheet. Enable the Sheets API and share the sheet with the service account as an Editor."
                : googleStatus === 404
                  ? "Google could not find the spreadsheet. Check the spreadsheet ID in .env and verify that it is shared with the service account."
                  : `Google Sheets returned an error (HTTP ${googleStatus}). Check the server terminal for details.`;

          sendJson(response, 502, {
            error: message,
            code: "GOOGLE_SHEETS_ERROR",
            googleStatus,
          });
          return;
        }

        const statusCode = error.statusCode || 500;
        if (statusCode >= 500) {
          console.error("Could not save registration:", error.message);
        }
        sendJson(response, statusCode, {
          error:
            statusCode >= 500
              ? "Could not save your registration right now. Please try again later."
              : error.message,
        });
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    const fileName = publicFiles.get(requestUrl.pathname);
    if (!fileName) {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    const filePath = path.join(WEB_ROOT, fileName);
    fs.readFile(filePath, (error, contents) => {
      if (error) {
        console.error(`Could not read public file ${fileName}:`, error.message);
        sendJson(response, 500, { error: "Could not load the website." });
        return;
      }

      response.writeHead(200, {
        "Cache-Control": "no-cache",
        "Content-Length": contents.length,
        "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(request.method === "HEAD" ? undefined : contents);
    });
  });
}

async function start() {
  validateConfiguration();

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(
      fs.readFileSync(path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS), "utf8"),
    );
  } catch {
    throw new Error("The service-account JSON file is not valid JSON.");
  }
  if (
    serviceAccount.type !== "service_account" ||
    typeof serviceAccount.client_email !== "string" ||
    typeof serviceAccount.private_key !== "string"
  ) {
    throw new Error("The credentials file must be a valid Google service-account JSON key.");
  }

  const auth = new google.auth.JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  await prepareSheet(sheets);

  const server = createServer(sheets);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, HOST, resolve);
  });
  console.log(`Retreat registration site ready at http://${HOST}:${PORT}`);
  console.log(`Saving registrations to the "${SHEET_NAME}" sheet.`);
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Could not start registration server:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  appendRegistration,
  createServer,
  getSchoolOptions,
  KNOWN_SCHOOLS,
  prepareSheet,
  validateRegistration,
};
