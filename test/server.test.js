const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");

process.env.GOOGLE_SHEETS_SPREADSHEET_ID = "test-spreadsheet";
const { createServer, prepareSheet, validateRegistration } = require("../server");
const { handler: netlifyHandler } = require("../netlify/functions/registrations");

const validRegistration = {
  fullName: "Test Attendee",
  gender: "Female",
  phone: "+234 801 234 5678",
  address: "38 Ogundana Street",
  email: "attendee@example.com",
  birthYear: 2014,
  school: "",
  isNonStudent: false,
};

const appendedRows = [];
let appendError = null;
let server;
let baseUrl;

const sheets = {
  spreadsheets: {
    values: {
      append: async (request) => {
        if (appendError) {
          throw appendError;
        }
        appendedRows.push(request.requestBody.values[0]);
      },
    },
  },
};

before(async () => {
  server = createServer(sheets);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("accepts a registrant who turns 12 in 2026", () => {
  assert.equal(validateRegistration(validRegistration).birthYear, 2014);
});

test("rejects a registrant under 12 in 2026", () => {
  assert.throws(
    () => validateRegistration({ ...validRegistration, birthYear: 2015 }),
    { code: "UNDERAGE" },
  );
});

test("appends valid registrations and rejects underage submissions", async () => {
  const acceptedResponse = await fetch(`${baseUrl}/api/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validRegistration),
  });
  assert.equal(acceptedResponse.status, 201);
  assert.deepEqual(await acceptedResponse.json(), { ok: true });
  assert.equal(appendedRows.length, 1);
  assert.deepEqual(appendedRows[0].slice(1), [
    "Test Attendee",
    "Female",
    "+234 801 234 5678",
    "38 Ogundana Street",
    "attendee@example.com",
    2014,
    "Student",
    "",
  ]);

  const rejectedResponse = await fetch(`${baseUrl}/api/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...validRegistration, birthYear: 2015 }),
  });
  assert.equal(rejectedResponse.status, 400);
  assert.equal((await rejectedResponse.json()).code, "UNDERAGE");
  assert.equal(appendedRows.length, 1);
});

test("accepts registration without an email address", () => {
  const registration = validateRegistration({ ...validRegistration, email: "" });
  assert.equal(registration.email, "");
});

test("records optional school and non-student category", () => {
  const registration = validateRegistration({
    ...validRegistration,
    school: "Ikeja Senior College",
    isNonStudent: true,
  });
  assert.equal(registration.school, "Ikeja Senior College");
  assert.equal(registration.attendeeType, "Non-student");
});

test("rejects invalid phone numbers", () => {
  assert.throws(
    () => validateRegistration({ ...validRegistration, phone: "123abc" }),
    /valid phone number/,
  );
});

test("does not serve server files or credential paths", async () => {
  const response = await fetch(`${baseUrl}/server.js`);
  assert.equal(response.status, 404);
});

test("migrates the existing sheet by inserting phone after gender", async () => {
  const batchUpdates = [];
  const valueUpdates = [];
  const sheetsWithLegacyHeaders = {
    spreadsheets: {
      get: async () => ({
        data: { sheets: [{ properties: { title: "Registrations", sheetId: 123 } }] },
      }),
      values: {
        get: async () => ({
          data: {
            values: [[
              "Submitted at",
              "Full name",
              "Gender",
              "House address",
              "Email",
              "Year of birth",
            ]],
          },
        }),
        update: async (request) => valueUpdates.push(request),
      },
      batchUpdate: async (request) => batchUpdates.push(request),
    },
  };

  await prepareSheet(sheetsWithLegacyHeaders);

  assert.deepEqual(batchUpdates[0].requestBody.requests[0].insertDimension.range, {
    sheetId: 123,
    dimension: "COLUMNS",
    startIndex: 3,
    endIndex: 4,
  });
  assert.equal(valueUpdates[0].range, "Registrations!A1:I1");
  assert.deepEqual(valueUpdates[0].requestBody.values[0], [
    "Submitted at",
    "Full name",
    "Gender",
    "Phone number",
    "House address",
    "Email",
    "Year of birth",
    "Attendee type",
    "School",
  ]);
});

test("adds school and attendee type headers to a phone-enabled sheet", async () => {
  const valueUpdates = [];
  const currentHeaders = [
    "Submitted at",
    "Full name",
    "Gender",
    "Phone number",
    "House address",
    "Email",
    "Year of birth",
  ];
  const currentSheet = {
    spreadsheets: {
      get: async () => ({
        data: { sheets: [{ properties: { title: "Registrations", sheetId: 123 } }] },
      }),
      values: {
        get: async () => ({ data: { values: [currentHeaders] } }),
        update: async (request) => valueUpdates.push(request),
      },
    },
  };

  await prepareSheet(currentSheet);

  assert.equal(valueUpdates[0].range, "Registrations!A1:I1");
  assert.deepEqual(valueUpdates[0].requestBody.values[0].slice(7), ["Attendee type", "School"]);
});

test("reports Google authentication failures without returning a false success", async () => {
  appendError = Object.assign(new Error("Google rejected the service account"), {
    response: {
      status: 401,
      data: { error: { status: "UNAUTHENTICATED" } },
    },
  });

  try {
    const response = await fetch(`${baseUrl}/api/registrations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validRegistration),
    });
    const result = await response.json();

    assert.equal(response.status, 502);
    assert.equal(result.code, "GOOGLE_SHEETS_ERROR");
    assert.equal(result.googleStatus, 401);
    assert.match(result.error, /service-account authentication/i);
  } finally {
    appendError = null;
  }
});

test("Netlify function validates method, JSON, and age before Google access", async () => {
  const methodResponse = await netlifyHandler({ httpMethod: "GET" });
  assert.equal(methodResponse.statusCode, 405);

  const jsonResponse = await netlifyHandler({
    httpMethod: "POST",
    body: "not-json",
  });
  assert.equal(jsonResponse.statusCode, 400);
  assert.match(JSON.parse(jsonResponse.body).error, /valid JSON/);

  const underageResponse = await netlifyHandler({
    httpMethod: "POST",
    body: JSON.stringify({ ...validRegistration, birthYear: 2015 }),
  });
  assert.equal(underageResponse.statusCode, 400);
  assert.equal(JSON.parse(underageResponse.body).code, "UNDERAGE");
});

test("local server serves only files from the Netlify publish folder", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Attendee registration/);

  const keyResponse = await fetch(`${baseUrl}/secrets/service-account.json`);
  assert.equal(keyResponse.status, 404);
});
