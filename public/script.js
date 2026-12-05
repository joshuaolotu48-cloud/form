const CURRENT_YEAR = 2026;

const form = document.querySelector("#registration-form");
const birthYearInput = document.querySelector("#birth-year");
const successMessage = document.querySelector("#success-message");
const submissionError = document.querySelector("#submission-error");
const submitButton = form.querySelector('button[type="submit"]');
const schoolSelect = form.elements.namedItem("school");
const otherSchoolInput = form.elements.namedItem("otherSchool");
const schoolLoading = document.querySelector("#school-loading");

const fieldErrorIds = {
  fullName: "full-name-error",
  phone: "phone-error",
  school: "school-error",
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
  document.querySelector("#gender-error").textContent = "";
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

  return { valid: true };
}

function addSchoolOption(name) {
  const normalizedName = name.trim();
  if (!normalizedName) {
    return;
  }

  const alreadyExists = Array.from(schoolSelect.options).some(
    (option) => option.value.toLocaleLowerCase() === normalizedName.toLocaleLowerCase(),
  );
  if (alreadyExists) {
    return;
  }

  const otherOption = schoolSelect.querySelector('option[value="__other__"]');
  schoolSelect.add(new Option(normalizedName, normalizedName), otherOption);
}

async function loadOtherSchools() {
  schoolLoading.hidden = false;
  try {
    const response = await fetch("/api/schools");
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.schools)) {
      throw new Error(result.error || "Could not load school options.");
    }

    result.schools.forEach(addSchoolOption);
  } catch {
    showSubmissionError("Other school names could not be loaded. You can still enter a new school.");
  } finally {
    schoolLoading.hidden = true;
  }
}

schoolSelect.addEventListener("change", () => {
  const isOther = schoolSelect.value === "__other__";
  otherSchoolInput.hidden = !isOther;
  otherSchoolInput.required = isOther;
  document.querySelector("#school-error").textContent = "";
  schoolSelect.removeAttribute("aria-invalid");

  if (isOther) {
    otherSchoolInput.focus();
  } else {
    otherSchoolInput.value = "";
    otherSchoolInput.removeAttribute("aria-invalid");
  }
});

otherSchoolInput.addEventListener("input", () => {
  document.querySelector("#school-error").textContent = "";
  otherSchoolInput.removeAttribute("aria-invalid");
});

loadOtherSchools();

birthYearInput.addEventListener("input", () => {
  successMessage.hidden = true;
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
  const phone = form.elements.namedItem("phone");
  const school = schoolSelect.value === "__other__" ? otherSchoolInput.value.trim() : schoolSelect.value;
  const isNonStudent = form.elements.namedItem("isNonStudent");
  const address = form.elements.namedItem("address");
  const email = form.elements.namedItem("email");
  const selectedGender = form.querySelector('input[name="gender"]:checked');

  if (!fullName.value.trim()) {
    setFieldError("fullName", "Please enter your full name.");
  }
  if (!selectedGender) {
    document.querySelector("#gender-error").textContent = "Please select a gender.";
  }
  if (!phone.value.trim()) {
    setFieldError("phone", "Please enter your phone number.");
  }
  if (schoolSelect.value === "__other__" && !school) {
    document.querySelector("#school-error").textContent = "Please enter your school name.";
    otherSchoolInput.setAttribute("aria-invalid", "true");
  }
  if (!address.value.trim()) {
    setFieldError("address", "Please enter your house address.");
  }
  if (email.value.trim() && !email.validity.valid) {
    setFieldError("email", "Please enter a valid email address.");
  }

  const birthYearStatus = getBirthYearStatus();
  if (!birthYearStatus.valid) {
    setFieldError("birthYear", birthYearStatus.message || "");
  }

  const hasFieldErrors = Object.values(fieldErrorIds).some(
    (errorId) => document.getElementById(errorId).textContent,
  );
  const hasGenderError = Boolean(document.querySelector("#gender-error").textContent);

  if (hasFieldErrors || hasGenderError) {
    const firstInvalidField = form.querySelector('[aria-invalid="true"]');
    firstInvalidField?.focus();
    return;
  }

  submitButton.disabled = true;
  submitButton.querySelector("span:first-child").textContent = "Sending registration…";

  try {
    const response = await fetch("/api/registrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.value.trim(),
        gender: selectedGender.value,
        phone: phone.value.trim(),
        school,
        isNonStudent: isNonStudent.checked,
        address: address.value.trim(),
        email: email.value.trim(),
        birthYear: Number(birthYearInput.value),
      }),
    });

    const responseText = await response.text();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(
        "The form server returned an invalid response. Start this project with npm.cmd start and open the localhost address shown in the terminal.",
      );
    }

    if (!response.ok) {
      throw new Error(result.error || "Registration could not be saved.");
    }

    successMessage.hidden = false;
    successMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    form.reset();
  } catch (error) {
    showSubmissionError(error.message || "We could not save your registration. Please try again.");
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
