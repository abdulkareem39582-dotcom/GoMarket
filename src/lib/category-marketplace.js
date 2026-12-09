export const CATEGORY_FILTERS = {
  "Real Estate": [
    { name: "listingType", label: "Offer type", options: ["For sale", "For rent"] },
    { name: "propertyType", label: "Property type", options: ["Apartment", "House", "Land", "Commercial", "Office", "Hotel"] },
    { name: "bedrooms", label: "Bedrooms", options: ["Studio", "1", "2", "3", "4+"] },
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
    { name: "salaryCurrency", label: "Salary currency", options: ["GEL", "USD"] },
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

export function matchesCategoryFilters(item, filters = {}, category = item?.category) {
  const details = item?.details || {};
  const selected = (key) => filters[key] !== "" && filters[key] !== "All" && filters[key] !== undefined && filters[key] !== null;
  if (category === "Real Estate") {
    if (selected("listingType") && details.listingType !== filters.listingType) return false;
    if (selected("propertyType") && details.propertyType !== filters.propertyType) return false;
    if (selected("bedrooms")) {
      const bedrooms = String(details.bedrooms || "");
      if (filters.bedrooms === "4+") {
        if (bedrooms !== "4+" && !(Number(bedrooms) >= 4)) return false;
      } else if (bedrooms !== String(filters.bedrooms)) return false;
    }
    const area = numberOrNull(details.areaSqm);
    const minArea = numberOrNull(filters.minArea);
    const maxArea = numberOrNull(filters.maxArea);
    if (minArea !== null && (area === null || area < minArea)) return false;
    if (maxArea !== null && (area === null || area > maxArea)) return false;
    if (selected("district") && !text(details.district).includes(text(filters.district))) return false;
  }
  if (category === "Vehicles") {
    const vehicleType = details.vehicleType || details.subcategory;
    if (selected("vehicleType") && vehicleType !== filters.vehicleType) return false;
    if (selected("make") && !text(details.make).includes(text(filters.make))) return false;
    const year = numberOrNull(details.year);
    const minYear = numberOrNull(filters.minYear);
    const maxYear = numberOrNull(filters.maxYear);
    if (minYear !== null && (year === null || year < minYear)) return false;
    if (maxYear !== null && (year === null || year > maxYear)) return false;
    if (selected("fuelType") && details.fuelType !== filters.fuelType) return false;
    if (selected("transmission") && details.transmission !== filters.transmission) return false;
    if (selected("customsStatus") && details.customsStatus !== filters.customsStatus) return false;
    if (selected("steeringWheel") && details.steeringWheel !== filters.steeringWheel) return false;
  }
  if (category === "Jobs") {
    if (selected("employmentType") && details.employmentType !== filters.employmentType) return false;
    if (selected("workMode") && details.workMode !== filters.workMode) return false;
    if (selected("experience") && details.experience !== filters.experience) return false;
    const salaryMin = numberOrNull(details.salaryMin);
    const salaryMax = numberOrNull(details.salaryMax);
    const requestedMin = numberOrNull(filters.minSalary);
    const requestedMax = numberOrNull(filters.maxSalary);
    if (selected("salaryCurrency") && (details.salaryCurrency || "GEL") !== filters.salaryCurrency) return false;
    if (requestedMin !== null && (salaryMax ?? salaryMin) !== null && (salaryMax ?? salaryMin) < requestedMin) return false;
    if (requestedMin !== null && salaryMin === null && salaryMax === null) return false;
    if (requestedMax !== null && (salaryMin ?? salaryMax) !== null && (salaryMin ?? salaryMax) > requestedMax) return false;
    if (requestedMax !== null && salaryMin === null && salaryMax === null) return false;
  }
  return true;
}

export function formatJobSalary(details = {}, ui = (value) => value) {
  const currency = details.salaryCurrency === "USD" ? "USD" : "GEL";
  const symbol = currency === "USD" ? "$" : "₾";
  const min = numberOrNull(details.salaryMin);
  const max = numberOrNull(details.salaryMax);
  const period = details.salaryPeriod ? ui(details.salaryPeriod) : ui("Monthly");
  if (min === null && max === null) return ui("Salary negotiable");
  const money = (value) => `${symbol}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)}`;
  if (min !== null && max !== null) return `${money(min)}–${money(max)} / ${period}`;
  if (min !== null) return `${ui("From")} ${money(min)} / ${period}`;
  return `${ui("Up to")} ${money(max)} / ${period}`;
}

export function validateCategoryDetails(category, details = {}, currentYear = new Date().getFullYear()) {
  if (category === "Vehicles") {
    if (!String(details.make || "").trim() || !String(details.model || "").trim()) return "Enter the vehicle make and model.";
    const year = numberOrNull(details.year);
    if (year === null || year < 1886 || year > currentYear + 1) return "Enter a valid vehicle year.";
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
  }
  if (category === "Jobs") {
    if (!String(details.companyName || "").trim() || details.employerConfirmed !== "yes") return "Confirm that you are authorized to publish this vacancy.";
    const min = numberOrNull(details.salaryMin);
    const max = numberOrNull(details.salaryMax);
    if ((min !== null && min < 0) || (max !== null && max < 0)) return "Salary cannot be negative.";
    if (min !== null && max !== null && max < min) return "Maximum salary must be at least the minimum salary.";
  }
  return null;
}

export function getVehicleDetailFields(details = {}) {
  return [["customsStatus", "Customs status"], ["steeringWheel", "Steering wheel"]]
    .filter(([key]) => details[key]);
}

/**
 * Comparable numeric value used by the shared price filter and sort controls.
 * Job listings store compensation in details; use the stated lower bound,
 * or the upper bound when the employer supplied only a maximum.
 */
export function getComparableListingPrice(item = {}) {
  if (item.category === "Jobs") {
    const minimum = numberOrNull(item.details?.salaryMin);
    const maximum = numberOrNull(item.details?.salaryMax);
    return minimum ?? maximum ?? 0;
  }
  return numberOrNull(item.price) ?? 0;
}
