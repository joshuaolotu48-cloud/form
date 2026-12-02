const CURRENT_YEAR = 2026;
const MINIMUM_AGE = 12;
const SHEET_NAME = "Registrations";
const SPREADSHEET_ID = "PASTE_YOUR_SPREADSHEET_ID_HERE";

function authorizeSpreadsheet() {
  SpreadsheetApp.openById(SPREADSHEET_ID).getName();
}

function doPost(event) {
  try {
    const data = JSON.parse(event.postData.contents);
    const registration = validateRegistration(data);
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);

    try {
      if (SPREADSHEET_ID === "PASTE_YOUR_SPREADSHEET_ID_HERE") {
        throw new Error("Set SPREADSHEET_ID in the Apps Script project before deploying.");
      }

      const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
      const sheet =
        spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.insertSheet(SHEET_NAME);
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(["Submitted at", "Full name", "Gender", "House address", "Email", "Year of birth"]);
      }

      sheet.appendRow([
        new Date(),
        safeCellValue(registration.fullName),
        registration.gender,
        safeCellValue(registration.address),
        safeCellValue(registration.email),
        registration.birthYear,
      ]);
    } finally {
      lock.releaseLock();
    }

    return jsonResponse({ ok: true });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || "Registration could not be saved." });
  }
}

function validateRegistration(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid registration data.");
  }

  const fullName = boundedString(data.fullName, 1, 120, "Full name");
  const address = boundedString(data.address, 1, 240, "House address");
  const email = boundedString(data.email, 3, 254, "Email address");
  const gender = data.gender;
  const birthYear = Number(data.birthYear);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  if (gender !== "Female" && gender !== "Male") {
    throw new Error("Select a valid gender.");
  }
  if (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > CURRENT_YEAR) {
    throw new Error("Enter a valid year of birth.");
  }
  if (CURRENT_YEAR - birthYear < MINIMUM_AGE) {
    throw new Error("This online form is for people aged 12 and above in 2026.");
  }

  return { fullName, gender, address, email, birthYear };
}

function boundedString(value, minLength, maxLength, label) {
  if (typeof value !== "string") {
    throw new Error(label + " is required.");
  }

  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new Error(label + " must be between " + minLength + " and " + maxLength + " characters.");
  }
  return trimmed;
}

function safeCellValue(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
