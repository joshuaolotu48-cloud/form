const { getSchoolOptions, prepareSheet } = require("../../server");
const { getSheetsClient } = require("./sheets-client");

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

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  if (!process.env.GOOGLE_SHEETS_SPREADSHEET_ID) {
    console.error("GOOGLE_SHEETS_SPREADSHEET_ID is not configured in Netlify.");
    return jsonResponse(500, { error: "School list is not configured." });
  }

  try {
    const sheets = getSheetsClient();
    await prepareSheet(sheets);
    return jsonResponse(200, { schools: await getSchoolOptions(sheets) });
  } catch (error) {
    console.error("Could not load school options:", error.message);
    return jsonResponse(502, { error: "Could not load school options right now." });
  }
};
