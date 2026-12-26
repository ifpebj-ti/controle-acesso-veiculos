export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p className="mt-1.5 text-sm text-danger-text" id={id}>
      {message}
    </p>
  ) : null;
}
