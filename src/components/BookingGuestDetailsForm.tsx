"use client";

import { useId, useState } from "react";
import { motion } from "framer-motion";
import {
  getCountries,
  getCountryCallingCode,
  isValidPhoneNumber,
  parsePhoneNumberFromString,
} from "libphonenumber-js";
import { Language, t, getLanguageConfig } from "@/utils/i18n";
import {
  validatePhone,
  formatPhoneForStorage,
  isStoredPhone,
  splitStoredPhone,
} from "@/utils/phone";
import { WidgetFormId } from "@/types/message-types";

interface BookingGuestDetailsFormProps {
  lang: Language;
  onSubmit: (formData: Record<string, string | boolean>) => void;
  disabled?: boolean;
  /** Optional prefill data from the backend (firstName, lastName, email, phone in stored format) */
  formData?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
}

// Same pattern as zod `.email()` (zod 3.25)
const EMAIL_REGEX = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;
const NAME_MAX_LENGTH = 60;
const EMAIL_MAX_LENGTH = 254;

// The PMS request check (class-validator isEmail) also caps the local part at 64 characters
// and each domain label at 63, with no label starting or ending in "-"
function isValidEmail(value: string): boolean {
  if (!EMAIL_REGEX.test(value)) return false;
  const [local, domain] = value.split("@");
  return (
    local.length <= 64 &&
    domain
      .split(".")
      .every((label) => label.length <= 63 && !label.startsWith("-") && !label.endsWith("-"))
  );
}

const PREFERRED_COUNTRY_CODES = ["972", "1", "44", "49", "33", "39", "34"];

// Preferred codes first, then every other calling code, numerically
const COUNTRY_CODES = [
  ...PREFERRED_COUNTRY_CODES,
  ...[...new Set(getCountries().map((country) => getCountryCallingCode(country)))]
    .filter((code) => !PREFERRED_COUNTRY_CODES.includes(code))
    .sort((a, b) => Number(a) - Number(b)),
].map((code) => ({ code, label: `+${code}` }));

export default function BookingGuestDetailsForm({
  lang,
  onSubmit,
  disabled = false,
  formData,
}: BookingGuestDetailsFormProps) {
  const langConfig = getLanguageConfig(lang);
  const idPrefix = useId();
  const firstNameId = `${idPrefix}-first-name`;
  const lastNameId = `${idPrefix}-last-name`;
  const emailId = `${idPrefix}-email`;
  const phoneId = `${idPrefix}-phone`;
  const firstNameErrorId = `${firstNameId}-error`;
  const lastNameErrorId = `${lastNameId}-error`;
  const emailErrorId = `${emailId}-error`;
  const phoneErrorId = `${phoneId}-error`;

  const [initialPhone] = useState(() => splitStoredPhone(formData?.phone ?? ""));
  const countryOptions = COUNTRY_CODES.some((cc) => cc.code === initialPhone.countryCode)
    ? COUNTRY_CODES
    : [
        ...COUNTRY_CODES,
        { code: initialPhone.countryCode, label: `+${initialPhone.countryCode}` },
      ];

  const [firstName, setFirstName] = useState(formData?.firstName ?? "");
  const [lastName, setLastName] = useState(formData?.lastName ?? "");
  const [email, setEmail] = useState(formData?.email ?? "");
  const [phone, setPhone] = useState(initialPhone.national);
  const [countryCode, setCountryCode] = useState(initialPhone.countryCode);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || submitted) return;

    const newErrors: Record<string, string> = {};

    if (!firstName.trim()) {
      newErrors.firstName = t(lang, "guestDetailsInvalidFirstName");
    } else if (firstName.trim().length > NAME_MAX_LENGTH) {
      newErrors.firstName = t(lang, "guestDetailsTooLong", { max: NAME_MAX_LENGTH });
    }

    if (!lastName.trim()) {
      newErrors.lastName = t(lang, "guestDetailsInvalidLastName");
    } else if (lastName.trim().length > NAME_MAX_LENGTH) {
      newErrors.lastName = t(lang, "guestDetailsTooLong", { max: NAME_MAX_LENGTH });
    }

    if (!email.trim()) {
      newErrors.email = t(lang, "guestDetailsInvalidEmail");
    } else if (email.trim().length > EMAIL_MAX_LENGTH) {
      newErrors.email = t(lang, "guestDetailsTooLong", { max: EMAIL_MAX_LENGTH });
    } else if (!isValidEmail(email.trim())) {
      newErrors.email = t(lang, "guestDetailsInvalidEmail");
    }

    // Valid, and round-trips like a prefill: refuses a doubled dial code (e.g. +44 typed again under +44).
    // +972 uses libphonenumber only (landlines too), not the mobile-only validatePhone.
    // The input parsed under the selected code must give exactly the stored digits.
    const storedPhone = formatPhoneForStorage(phone, countryCode);
    const parsedInput = parsePhoneNumberFromString(phone, { defaultCallingCode: countryCode });
    if (
      !phone.trim() ||
      (countryCode !== "972" && !validatePhone(phone, countryCode)) ||
      !isStoredPhone(storedPhone) ||
      !isValidPhoneNumber(`+${storedPhone}`) ||
      !splitStoredPhone(storedPhone).national ||
      !parsedInput ||
      `${parsedInput.countryCallingCode}${parsedInput.nationalNumber}` !== storedPhone
    ) {
      newErrors.phone = t(lang, "guestDetailsInvalidPhone");
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setErrors({});
    setSubmitted(true);

    onSubmit({
      formType: WidgetFormId.GUEST_DETAILS,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phone: storedPhone,
    });
  };

  if (submitted) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-2"
      dir={langConfig.dir}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white rounded-xl border border-primary/10 shadow-sm p-4 space-y-3"
      >
        {/* First Name */}
        <div>
          <label
            htmlFor={firstNameId}
            className="block text-xs font-medium text-primary/70 mb-1"
          >
            {t(lang, "guestDetailsFirstName")}
          </label>
          <input
            id={firstNameId}
            aria-required="true"
            aria-invalid={!!errors.firstName}
            aria-describedby={errors.firstName ? firstNameErrorId : undefined}
            type="text"
            autoComplete="given-name"
            maxLength={NAME_MAX_LENGTH}
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              setErrors((prev) => ({ ...prev, firstName: "" }));
            }}
            disabled={disabled}
            className="w-full px-3 py-2 border-2 border-primary/20 rounded-lg
                     bg-white text-primary text-sm focus:outline-none focus:border-accent
                     placeholder:text-primary/40 disabled:opacity-50"
            placeholder={t(lang, "guestDetailsFirstNamePlaceholder")}
          />
          {errors.firstName && (
            <p id={firstNameErrorId} role="alert" className="text-red-500 text-xs mt-1">
              {errors.firstName}
            </p>
          )}
        </div>

        {/* Last Name */}
        <div>
          <label
            htmlFor={lastNameId}
            className="block text-xs font-medium text-primary/70 mb-1"
          >
            {t(lang, "guestDetailsLastName")}
          </label>
          <input
            id={lastNameId}
            aria-required="true"
            aria-invalid={!!errors.lastName}
            aria-describedby={errors.lastName ? lastNameErrorId : undefined}
            type="text"
            autoComplete="family-name"
            maxLength={NAME_MAX_LENGTH}
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              setErrors((prev) => ({ ...prev, lastName: "" }));
            }}
            disabled={disabled}
            className="w-full px-3 py-2 border-2 border-primary/20 rounded-lg
                     bg-white text-primary text-sm focus:outline-none focus:border-accent
                     placeholder:text-primary/40 disabled:opacity-50"
            placeholder={t(lang, "guestDetailsLastNamePlaceholder")}
          />
          {errors.lastName && (
            <p id={lastNameErrorId} role="alert" className="text-red-500 text-xs mt-1">
              {errors.lastName}
            </p>
          )}
        </div>

        {/* Email */}
        <div>
          <label
            htmlFor={emailId}
            className="block text-xs font-medium text-primary/70 mb-1"
          >
            {t(lang, "guestDetailsEmail")}
          </label>
          <input
            id={emailId}
            aria-required="true"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? emailErrorId : undefined}
            type="email"
            autoComplete="email"
            maxLength={EMAIL_MAX_LENGTH}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((prev) => ({ ...prev, email: "" }));
            }}
            disabled={disabled}
            dir="ltr"
            className="w-full px-3 py-2 border-2 border-primary/20 rounded-lg
                     bg-white text-primary text-sm focus:outline-none focus:border-accent
                     placeholder:text-primary/40 disabled:opacity-50"
            placeholder={t(lang, "guestDetailsEmailPlaceholder")}
          />
          {errors.email && (
            <p id={emailErrorId} role="alert" className="text-red-500 text-xs mt-1">
              {errors.email}
            </p>
          )}
        </div>

        {/* Phone (required) */}
        <div>
          <label
            htmlFor={phoneId}
            className="block text-xs font-medium text-primary/70 mb-1"
          >
            {t(lang, "guestDetailsPhone")}
          </label>
          <div className="flex gap-2" dir="ltr">
            <select
              value={countryCode}
              onChange={(e) => {
                setCountryCode(e.target.value);
                setErrors((prev) => ({ ...prev, phone: "" }));
              }}
              disabled={disabled}
              aria-label={t(lang, "guestDetailsCountryCode")}
              className="px-2 py-2 bg-primary/5 border-2 border-primary/20 rounded-lg
                       text-primary text-sm focus:outline-none focus:border-accent
                       cursor-pointer"
            >
              {countryOptions.map((cc) => (
                <option key={cc.code} value={cc.code}>
                  {cc.label}
                </option>
              ))}
            </select>
            <input
              id={phoneId}
              aria-required="true"
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? phoneErrorId : undefined}
              type="tel"
              autoComplete="tel-national"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setErrors((prev) => ({ ...prev, phone: "" }));
              }}
              disabled={disabled}
              className="flex-1 px-3 py-2 border-2 border-primary/20 rounded-lg
                       bg-white text-primary text-sm focus:outline-none focus:border-accent
                       placeholder:text-primary/40 disabled:opacity-50"
              placeholder={t(lang, "guestDetailsPhonePlaceholder")}
            />
          </div>
          {errors.phone && (
            <p id={phoneErrorId} role="alert" className="text-red-500 text-xs mt-1">
              {errors.phone}
            </p>
          )}
        </div>

        {/* Submit button */}
        <motion.button
          type="submit"
          disabled={disabled || submitted}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="w-full bg-accent hover:bg-accent/90 text-white font-semibold py-2.5 px-4
                   rounded-lg transition-colors shadow-sm text-sm
                   disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {t(lang, "guestDetailsSubmit")}
        </motion.button>
      </form>
    </motion.div>
  );
}
