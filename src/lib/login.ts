export const SENHA_INICIAL = "123456";
export const DOMINIO_LOGIN = "castor.local";

/** "joao.silva" -> "joao.silva@castor.local"; e-mails completos são mantidos. */
export function loginParaEmail(login: string): string | null {
  const l = login.trim().toLowerCase();
  if (!l) return null;
  if (l.includes("@")) return /^\S+@\S+\.\S+$/.test(l) ? l : null;
  return /^[a-z0-9._-]+$/.test(l) ? `${l}@${DOMINIO_LOGIN}` : null;
}

export function emailParaLogin(email: string): string {
  return email.endsWith(`@${DOMINIO_LOGIN}`) ? email.slice(0, -DOMINIO_LOGIN.length - 1) : email;
}

const CHAVE_DIA = "conferencia-login-dia";
export const hojeStr = () => new Date().toLocaleDateString("pt-BR");
export function marcarLoginHoje() { localStorage.setItem(CHAVE_DIA, hojeStr()); }
export function loginEhDeHoje() { return localStorage.getItem(CHAVE_DIA) === hojeStr(); }

/** Divide uma lista em blocos (evita pedidos grandes demais ao servidor). */
export function emBlocos<T>(lista: T[], tamanho: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) out.push(lista.slice(i, i + tamanho));
  return out;
}

export const LIMITE_LOTE = 500;
