const CURRENT_YEAR = 2026;
const MINIMUM_AGE = 12;
const GOOGLE_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzhWl6YBao4DhSfaXkEiaeIRdpILkzc6sc_X-wWYHztII9Ahguv5BPuYaUMkmq_au1T/exec";

const form = document.querySelector("#registration-form");
const birthYearInput = document.querySelector("#birth-year");
const eligibilityMessage = document.querySelector("#eligibility-message");
const successMessage = document.querySelector("#success-message");
const submissionError = document.querySelector("#submission-error");
const submitButton = form.querySelector('button[type="submit"]');

const fieldErrorIds = {
  fullName: "full-name-error",
  address: "address-error",
  email: "email-error",
  birthYear: "age-error",
};

function clearErrors() {
  for (const [fieldName, errorId] of Object.entries(fieldErrorIds)) {
    const input = form.elements.namedItem(fieldName);
    document.getElementById(errorId).textContent = "";
    if (input instanceof HTMLElement) {
      input.removeAttribute("aria-invalid");
    }
  }

  document.querySelector("#gender-error").textContent = "";
  eligibilityMessage.hidden = true;
}

function setFieldError(fieldName, message) {
  const input = form.elements.namedItem(fieldName);
  const errorId = fieldErrorIds[fieldName];
  document.getElementById(errorId).textContent = message;
  if (input instanceof HTMLElement) {
    input.setAttribute("aria-invalid", "true");
  }
}

function getBirthYearStatus() {
  const rawYear = birthYearInput.value.trim();

  if (!/^\d{4}$/.test(rawYear)) {
    return { valid: false, message: "Enter a four-digit year, such as 2005." };
  }

  const year = Number(rawYear);
  if (year < 1900 || year > CURRENT_YEAR) {
    return { valid: false, message: "Enter a year between 1900 and 2026." };
  }

  if (CURRENT_YEAR - year < MINIMUM_AGE) {
    return { valid: false, underAge: true };
  }

  return { valid: true };
}

birthYearInput.addEventListener("input", () => {
  successMessage.hidden = true;
  eligibilityMessage.hidden = true;
  submissionError.hidden = true;
  document.querySelector("#age-error").textContent = "";
  birthYearInput.removeAttribute("aria-invalid");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearErrors();
  successMessage.hidden = true;
  submissionError.hidden = true;

  const fullName = form.elements.namedItem("fullName");
  const address = form.elements.namedItem("address");
  const email = form.elements.namedItem("email");
  const selectedGender = form.querySelector('input[name="gender"]:checked');

  if (!fullName.value.trim()) {
    setFieldError("fullName", "Please enter your full name.");
  }
  if (!selectedGender) {
    document.querySelector("#gender-error").textContent = "Please select a gender.";
  }
  if (!address.value.trim()) {
    setFieldError("address", "Please enter your house address.");
  }
  if (!email.validity.valid || !email.value.trim()) {
    setFieldError("email", "Please enter a valid email address.");
  }

  const birthYearStatus = getBirthYearStatus();
  if (!birthYearStatus.valid) {
    setFieldError("birthYear", birthYearStatus.message || "");
    if (birthYearStatus.underAge) {
      eligibilityMessage.hidden = false;
      eligibilityMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  const hasFieldErrors = Object.values(fieldErrorIds).some(
    (errorId) => document.getElementById(errorId).textContent,
  );
  const hasGenderError = Boolean(document.querySelector("#gender-error").textContent);

  if (hasFieldErrors || hasGenderError) {
    if (!birthYearStatus.underAge) {
      const firstInvalidField = form.querySelector('[aria-invalid="true"]');
      firstInvalidField?.focus();
    }
    return;
  }

  if (!GOOGLE_APPS_SCRIPT_URL) {
    showSubmissionError(
      "Google Sheets is not connected yet. Follow the setup steps in SETUP.md and add your deployed web-app URL to script.js.",
    );
    return;
  }

  submitButton.disabled = true;
  submitButton.querySelector("span:first-child").textContent = "Sending registration…";

  try {
    await fetch(GOOGLE_APPS_SCRIPT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        fullName: fullName.value.trim(),
        gender: selectedGender.value,
        address: address.value.trim(),
        email: email.value.trim(),
        birthYear: Number(birthYearInput.value),
      }),
    });

    successMessage.hidden = false;
    successMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    form.reset();
  } catch {
    showSubmissionError(
      "We could not send your registration. Please check your connection and try again.",
    );
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector("span:first-child").textContent = "Complete registration";
  }
});

function showSubmissionError(message) {
  submissionError.querySelector("p").textContent = message;
  submissionError.hidden = false;
  submissionError.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
