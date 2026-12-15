import React from "react";
import { CATEGORY_FILTERS } from "./lib/category-marketplace.js";

export default function CategoryFilterFields({ category, filters = {}, onChange, ui = (value) => value }) {
  const fields = CATEGORY_FILTERS[category];
  if (!fields) return null;
  const visibleFields = fields.filter((field) => field.name !== "rentalPeriod" || filters.listingType === "For rent");
  return React.createElement("div", {
    className: "category-filter-row",
    "data-testid": `category-filters-${category.toLowerCase().replace(/[^a-z]+/g, "-")}`
  },
    React.createElement("div", { className: "category-filter-heading" },
      ui("More filters"), React.createElement("span", null, ui(category))),
    React.createElement("div", { className: "category-filter-grid" },
      ...visibleFields.map((field) => React.createElement("label", { key: field.name },
        ui(field.label),
        field.options
          ? React.createElement("select", {
              name: field.name,
              value: filters[field.name] || "All",
              onChange: (event) => onChange(field.name, event.target.value)
            },
              React.createElement("option", { value: "All" }, ui("Any")),
              ...field.options.map((option) => React.createElement("option", { key: option, value: option }, ui(option)))
            )
          : React.createElement("input", {
              name: field.name,
              type: field.type || "text",
              min: field.type === "number" ? "0" : undefined,
              value: filters[field.name] || "",
              onChange: (event) => onChange(field.name, event.target.value),
              placeholder: ui("Any")
            })
      ))
    )
  );
}
