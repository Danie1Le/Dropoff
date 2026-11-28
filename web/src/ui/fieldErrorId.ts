/** The id of a field's error sentence (rendered by FieldError), for the field's `aria-describedby`. */
export function fieldErrorId(fieldId: string) {
  return `${fieldId}-error`;
}
