import { Navigate, useNavigate } from "react-router-dom";

import { PageHeader } from "../components/ui/PageHeader";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import {
  canShowPasswordChange,
  PasswordChangeForm,
  useAuthenticatedSession,
} from "../features/authentication";

export function PasswordChangePage() {
  const navigate = useNavigate();
  const { completePasswordChange, user } = useAuthenticatedSession();
  const isMandatory = user.requiresPasswordChange;

  function handleSuccess() {
    completePasswordChange();
    navigate("/login", { replace: true });
  }

  if (!canShowPasswordChange(user)) {
    return <Navigate replace to="/visao-geral" />;
  }

  return (
    <div className="min-w-0 pb-8">
      <PageHeader
        icon="lock"
        description={
          isMandatory
            ? "Substitua a credencial temporária por uma senha permanente antes de acessar o sistema."
            : "Confirme sua senha atual e escolha uma nova senha para proteger sua conta."
        }
        title={isMandatory ? "Crie sua senha permanente" : "Alterar senha"}
      />

      <div className="mt-6 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.75fr)]">
        <Card aria-labelledby="password-change-form-title" role="region">
          <div className="flex items-start gap-3 border-b border-line pb-5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary">
                Proteção da conta
              </p>
              <h2
                className="mt-1 text-xl font-semibold text-text"
                id="password-change-form-title"
              >
                Defina sua nova senha
              </h2>
              <p className="mt-2 text-sm leading-6 text-text-muted">
                {isMandatory
                  ? "Digite novamente a credencial temporária usada para entrar e escolha uma senha somente sua."
                  : "Confirme sua senha atual e escolha uma nova combinação que atenda às regras de segurança."}
              </p>
            </div>
          </div>
          <div className="mt-6 max-w-2xl">
            <PasswordChangeForm onSuccess={handleSuccess} />
          </div>
        </Card>

        <aside className="min-w-0 self-start overflow-hidden rounded-xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div>
              <p className="text-sm font-semibold text-primary">
                Depois da alteração
              </p>
              <h2 className="mt-1 text-xl font-semibold text-text">
                Entre novamente
              </h2>
            </div>
          </div>
          <div className="mt-5 border-t border-line pt-5">
            <p className="text-sm leading-6 text-text-muted">
              Por segurança, todas as sessões anteriores serão encerradas. Você
              voltará à tela de entrada para acessar o sistema com a nova senha.
            </p>
            <div className="mt-4 flex items-start gap-2.5 text-sm leading-6 text-text-muted">
              <Icon
                aria-hidden="true"
                className="mt-1 shrink-0 text-primary"
                name="lock"
                size={16}
              />
              <p>
                Não compartilhe sua senha nem a registre em mensagens, anotações
                do sistema ou solicitações de suporte.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
