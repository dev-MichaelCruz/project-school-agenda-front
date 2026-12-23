import { Role, roleEnum } from '../types/role';

/** Ponto único de redirecionamento por perfil do usuário. */
const HOME_BY_ROLE: Readonly<Record<Role, string>> = {
  [roleEnum.DIRECTOR]: '/cadastrar-familia',
  [roleEnum.TEACHER]: '/adicionar-anotacoes',
  [roleEnum.RESPONSIBLE]: '/responsavel/adicionar-anotacoes',
};

export function homeRouteForRole(role: Role): string {
  return HOME_BY_ROLE[role];
}