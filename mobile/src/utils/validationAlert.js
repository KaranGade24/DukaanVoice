import { showAlert } from "./dialog";

export function showValidationAlert(error, title = "Validation error") {
  if (error?.code !== "VALIDATION_ERROR") return false;

  showAlert(title, error.message || "Please check the highlighted fields.");
  return true;
}
