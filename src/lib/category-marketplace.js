export const CATEGORY_FILTERS = {
  "Real Estate": [
    { name: "listingType", label: "Offer type", options: ["For sale", "For rent"] },
    { name: "rentalPeriod", label: "Rental period", options: ["Daily", "Monthly", "Yearly"] },
    { name: "propertyType", label: "Property type", options: ["Apartment", "House", "Land", "Commercial", "Office", "Hotel"] },
    { name: "bedrooms", label: "Bedrooms", options: ["Studio", "1", "2", "3", "4+"] },
    { name: "bathrooms", label: "Bathrooms", options: ["1", "2", "3", "4+"] },
    { name: "furnishing", label: "Furnishing", options: ["Furnished", "Unfurnished", "Partly furnished"] },
    { name: "minArea", label: "Min area (m²)", type: "number" },
    { name: "maxArea", label: "Max area (m²)", type: "number" },
    { name: "district", label: "District", type: "text" }
  ],
  Vehicles: [
    { name: "vehicleType", label: "Vehicle type", options: ["Car", "SUV", "Motorcycle", "Truck", "Van", "Bus", "Special machinery"] },
    { name: "make", label: "Make / brand", type: "text" },
    { name: "minYear", label: "Min year", type: "number" },
    { name: "maxYear", label: "Max year", type: "number" },
    { name: "fuelType", label: "Fuel type", options: ["Petrol", "Diesel", "Hybrid", "Electric", "LPG", "CNG"] },
    { name: "transmission", label: "Transmission", options: ["Automatic", "Manual", "CVT", "Semi-automatic"] },
    { name: "customsStatus", label: "Customs status", options: ["Cleared", "Not cleared", "In transit"] },
    { name: "steeringWheel", label: "Steering wheel", options: ["Left", "Right"] }
  ],
  Jobs: [
    { name: "employmentType", label: "Employment type", options: ["Full-time", "Part-time", "Contract", "Internship", "Temporary"] },
    { name: "workMode", label: "Work arrangement", options: ["On-site", "Remote", "Hybrid"] },
    { name: "experience", label: "Experience", options: ["No experience", "1–3 years", "3–5 years", "5+ years"] },
    { name: "workSchedule", label: "Schedule", options: ["Day shift", "Night shift", "Flexible", "Rotating shifts"] },
    { name: "salaryCurrency", label: "Salary currency", options: ["GEL", "USD"] },
    { name: "salaryPeriod", label: "Salary period", options: ["Hourly", "Daily", "Weekly", "Monthly", "Yearly", "Negotiable"] },
    { name: "minSalary", label: "Min salary", type: "number" },
    { name: "maxSalary", label: "Max salary", type: "number" }
  ]
};

const text = (value) => String(value ?? "").trim().toLocaleLowerCase();
function numberOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
const isSelected = (filters, key) => filters[key] !== "" && filters[key] !== "All"
  && filters[key] !== undefined && filters[key] !== null;

export function matchesCategoryFilters(item, filters = {}, category = item?.category) {
  const details = item?.details || {};
  if (category === "Real Estate") {
    if (isSelected(filters, "listingType") && details.listingType !== filters.listingType) return false;
    if (isSelected(filters, "rentalPeriod") && (details.listingType !== "For rent" || getRentalPeriod(details) !== filters.rentalPeriod)) return false;
    if (isSelected(filters, "propertyType") && details.propertyType !== filters.propertyType) return false;
    if (isSelected(filters, "bedrooms")) {
      const bedrooms = String(details.bedrooms || "");
      if (filters.bedrooms === "4+") {
        if (bedrooms !== "4+" && !(Number(bedrooms) >= 4)) return false;
      } else if (bedrooms !== String(filters.bedrooms)) return false;
    }
    const area = numberOrNull(details.areaSqm);
    const minArea = numberOrNull(filters.minArea);
    const maxArea = numberOrNull(filters.maxArea);
    if (minArea !== null && minArea < 0) return false;
    if (maxArea !== null && maxArea < 0) return false;
    if (minArea !== null && maxArea !== null && minArea > maxArea) return false;
    if (minArea !== null && (area === null || area < minArea)) return false;
    if (maxArea !== null && (area === null || area > maxArea)) return false;
    const bathroomValue = String(details.bathrooms || "");
    const bathrooms = numberOrNull(bathroomValue);
    if (isSelected(filters, "bathrooms")) {
      if (filters.bathrooms === "4+") {
        if (bathroomValue !== "4+" && (bathrooms === null || bathrooms < 4)) return false;
      } else if (bathrooms !== Number(filters.bathrooms)) return false;
    }
    if (isSelected(filters, "furnishing") && details.furnishing !== filters.furnishing) return false;
    if (isSelected(filters, "district") && !text(details.district).includes(text(filters.district))) return false;
  }
  if (category === "Vehicles") {
    const vehicleType = details.vehicleType || details.subcategory;
    if (isSelected(filters, "vehicleType") && vehicleType !== filters.vehicleType) return false;
    if (isSelected(filters, "make") && !text(details.make).includes(text(filters.make))) return false;
    const year = numberOrNull(details.year);
    const minYear = numberOrNull(filters.minYear);
    const maxYear = numberOrNull(filters.maxYear);
    if (minYear !== null && (year === null || year < minYear)) return false;
    if (maxYear !== null && (year === null || year > maxYear)) return false;
    for (const key of ["fuelType", "transmission", "customsStatus", "steeringWheel"]) {
      if (isSelected(filters, key) && details[key] !== filters[key]) return false;
    }
  }
  if (category === "Jobs") {
    for (const key of ["employmentType", "workMode", "experience", "workSchedule", "salaryPeriod"]) {
      if (isSelected(filters, key) && details[key] !== filters[key]) return false;
    }
    if (isSelected(filters, "salaryCurrency") && (details.salaryCurrency || item.currency || "GEL") !== filters.salaryCurrency) return false;
    const salaryMin = numberOrNull(details.salaryMin);
    const salaryMax = numberOrNull(details.salaryMax);
    const requestedMin = numberOrNull(filters.minSalary);
    const requestedMax = numberOrNull(filters.maxSalary);
    if (requestedMin !== null && requestedMin < 0) return false;
    if (requestedMax !== null && requestedMax < 0) return false;
    if ((requestedMin !== null || requestedMax !== null) && salaryMin === null && salaryMax === null) return false;
    // Treat an omitted listing bound as open-ended and match overlapping ranges.
    if (requestedMin !== null && salaryMax !== null && salaryMax < requestedMin) return false;
    if (requestedMax !== null && salaryMin !== null && salaryMin > requestedMax) return false;
    if (requestedMin !== null && requestedMax !== null && requestedMax < requestedMin) return false;
  }
  return true;
}

export function formatJobSalary(details = {}, ui = (value) => value, language = "EN") {
  const currency = details.salaryCurrency === "USD" ? "USD" : "GEL";
  const locale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-GE" : language === "EN" ? "en-US" : language;
  const min = numberOrNull(details.salaryMin);
  const max = numberOrNull(details.salaryMax);
  const period = details.salaryPeriod ? ui(details.salaryPeriod) : ui("Monthly");
  const money = (value) => new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
  if (min === null && max === null) return ui("Salary negotiable");
  if (min !== null && max !== null) return `${money(min)}–${money(max)} / ${period}`;
  if (min !== null) return `${ui("From")} ${money(min)} / ${period}`;
  return `${ui("Up to")} ${money(max)} / ${period}`;
}

export function validateCategoryDetails(category, details = {}, currentYear = new Date().getFullYear()) {
  if (category === "Vehicles") {
    if (!String(details.make || "").trim() || !String(details.model || "").trim()) return "Enter the vehicle make and model.";
    const year = numberOrNull(details.year);
    if (year === null || !Number.isInteger(year) || year < 1886 || year > currentYear + 1) return "Enter a valid vehicle year.";
    const mileage = numberOrNull(details.mileage);
    if (mileage !== null && mileage < 0) return "Mileage cannot be negative.";
    const engine = numberOrNull(details.engine);
    if (engine !== null && engine < 0) return "Engine size cannot be negative.";
  }
  if (category === "Real Estate") {
    if (!details.listingType || !details.propertyType) return "Choose an offer type and property type.";
    for (const key of ["areaSqm", "bathrooms", "floor", "totalFloors"]) {
      const value = numberOrNull(details[key]);
      if (value !== null && value < 0) return "Property measurements cannot be negative.";
    }
    const area = numberOrNull(details.areaSqm);
    if (area === 0) return "Property area must be greater than zero.";
    const floor = numberOrNull(details.floor);
    const totalFloors = numberOrNull(details.totalFloors);
    if (floor !== null && totalFloors !== null && floor > totalFloors) return "Floor cannot exceed the total floors in the building.";
  }
  if (category === "Jobs") {
    if (!String(details.companyName || "").trim() || details.employerConfirmed !== "yes") return "Confirm that you are authorized to publish this vacancy.";
    if (String(details.companyName).trim().length > 120) return "Company name must be 120 characters or fewer.";
    const min = numberOrNull(details.salaryMin);
    const max = numberOrNull(details.salaryMax);
    if ((min !== null && min < 0) || (max !== null && max < 0)) return "Salary cannot be negative.";
    if (details.salaryPeriod && !["Hourly", "Daily", "Weekly", "Monthly", "Yearly", "Negotiable"].includes(details.salaryPeriod)) return "Choose a valid salary period.";
    if (details.workSchedule && !["Day shift", "Night shift", "Flexible", "Rotating shifts"].includes(details.workSchedule)) return "Choose a valid work schedule.";
    if (min !== null && max !== null && max < min) return "Maximum salary must be at least the minimum salary.";
  }
  return null;
}

export function getVehicleDetailFields(details = {}) {
  return [["customsStatus", "Customs status"], ["steeringWheel", "Steering wheel"]].filter(([key]) => details[key]);
}

export function getComparableListingPrice(item = {}) {
  if (item.category === "Jobs") {
    return numberOrNull(item.details?.salaryMin) ?? numberOrNull(item.details?.salaryMax) ?? 0;
  }
  return numberOrNull(item.price) ?? 0;
}


export function getRentalPeriod(details = {}) {
  if (details.listingType !== "For rent") return null;
  const period = String(details.rentalPeriod || "Monthly");
  return ["Daily", "Monthly", "Yearly"].includes(period) ? period : "Monthly";
}
