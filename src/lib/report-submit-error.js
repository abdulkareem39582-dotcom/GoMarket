export function getReportSubmissionError(error, t) {
  const message = String(error?.message || "");
  if (
    error?.code === "P0001" &&
    message.includes("You have reached the report limit for this hour")
  ) {
    return t("You've reached the report limit for this hour. Please try again later.");
  }

  return t("Could not submit your report. Please try again.");
}
