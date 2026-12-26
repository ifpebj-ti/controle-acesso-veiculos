import { Icon } from "../../../components/ui/Icon";
import {
  formatOrganizerPhone,
  legacyOrganizerContact,
  organizerMailto,
} from "../model/organizerContact";
import type { EventAuthorization } from "../types";

const linkClass =
  "inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-md font-semibold text-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** Anyone on duty can reach the organizer, without asking a colleague. */
export function EventOrganizerContact({
  event,
}: {
  event: EventAuthorization;
}) {
  const { responsibleEmail: email, responsiblePhone: phone } = event;

  if (!email && !phone) {
    return (
      <p className="flex items-start gap-2.5">
        <Icon className="mt-0.5 shrink-0" name="mail" size={18} />
        <span className="min-w-0 break-words">
          {legacyOrganizerContact(event) ?? "Contato não informado"}
        </span>
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-x-6">
      {phone && (
        <a
          aria-label={`Ligar para ${formatOrganizerPhone(phone)}`}
          className={linkClass}
          href={`tel:${phone}`}
        >
          <Icon className="shrink-0" name="phone" size={18} />
          <span>{formatOrganizerPhone(phone)}</span>
        </a>
      )}
      {email && (
        <a
          aria-label={`Escrever para ${email}`}
          className={linkClass}
          href={organizerMailto(email)}
        >
          <Icon className="shrink-0" name="mail" size={18} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{email}</span>
        </a>
      )}
    </div>
  );
}
