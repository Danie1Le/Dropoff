import { fieldErrorId } from './fieldErrorId';

/**
 * A field's error sentence, under the field in the danger colour (docs/web/DESIGN.md, Fields); nothing when there is
 * none.
 */
export function FieldError({ fieldId, error }: { fieldId: string; error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={fieldErrorId(fieldId)} className="text-danger">
      {error}
    </p>
  );
}
