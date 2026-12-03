/**
 * Cliente OIDC confidencial `sigap-web` con openid-client 6 (ADR 0011).
 *
 * Authorization code + PKCE S256, `state` y `nonce`. Los tokens nunca salen del servidor.
 */
import * as client from "openid-client";

import { getConfig } from "./config";
import { RefreshRejectedError } from "./refresh-error";

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  /** Instante de expiración del access token, en segundos desde la época. */
  accessExpiresAt: number;
}

export interface LoginTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  /** Expiración de la transacción, en segundos desde la época. */
  expiresAt: number;
}

const HTTP_TIMEOUT_SECONDS = 10;
const LOGIN_TTL_SECONDS = 600;

let discovered: Promise<client.Configuration> | undefined;

export function getOidcConfiguration(): Promise<client.Configuration> {
  if (!discovered) {
    const config = getConfig();
    const insecure = config.oidcIssuerUrl.protocol === "http:";
    discovered = client
      .discovery(
        config.oidcIssuerUrl,
        config.oidcClientId,
        config.oidcClientSecret,
        undefined,
        insecure ? { execute: [client.allowInsecureRequests], timeout: HTTP_TIMEOUT_SECONDS } : { timeout: HTTP_TIMEOUT_SECONDS },
      )
      .catch((error: unknown) => {
        discovered = undefined; // reintentar en la siguiente petición
        throw error;
      });
  }
  return discovered;
}

export function callbackUrl(): URL {
  return new URL("/auth/callback", getConfig().webBaseUrl);
}

export function postLogoutUrl(): URL {
  return new URL("/sesion-cerrada", getConfig().webBaseUrl);
}

/** Acepta solo rutas relativas internas: evita el redireccionamiento abierto tras el login. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || value.length > 512) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  if (value.startsWith("/auth/") || value.startsWith("/bff/")) return "/";
  return value;
}

export async function beginLogin(
  returnTo: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ url: URL; transaction: LoginTransaction }> {
  const configuration = await getOidcConfiguration();
  const codeVerifier = client.randomPKCECodeVerifier();
  const state = client.randomState();
  const nonce = client.randomNonce();
  const url = client.buildAuthorizationUrl(configuration, {
    redirect_uri: callbackUrl().toString(),
    scope: "openid profile email",
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: "S256",
    state,
    nonce,
  });
  return {
    url,
    transaction: {
      state,
      nonce,
      codeVerifier,
      returnTo: safeReturnTo(returnTo),
      expiresAt: nowSeconds + LOGIN_TTL_SECONDS,
    },
  };
}

export function tokensFromResponse(
  response: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers,
  previous?: StoredTokens,
): StoredTokens {
  const expiresIn = response.expires_in ?? 60;
  return {
    accessToken: response.access_token,
    // Rotación: el nuevo refresh token sustituye al anterior; si el servidor no devuelve uno, se conserva.
    refreshToken: response.refresh_token ?? previous?.refreshToken,
    idToken: response.id_token ?? previous?.idToken,
    accessExpiresAt: Math.floor(Date.now() / 1000) + expiresIn,
  };
}

export async function completeLogin(
  currentUrl: URL,
  transaction: LoginTransaction,
): Promise<{ sub: string; tokens: StoredTokens }> {
  const configuration = await getOidcConfiguration();
  const response = await client.authorizationCodeGrant(configuration, currentUrl, {
    pkceCodeVerifier: transaction.codeVerifier,
    expectedState: transaction.state,
    expectedNonce: transaction.nonce,
    idTokenExpected: true,
  });
  const claims = response.claims();
  if (!claims?.sub) throw new Error("El ID token no incluye sub");
  return { sub: claims.sub, tokens: tokensFromResponse(response) };
}

export async function refreshTokens(tokens: StoredTokens): Promise<StoredTokens> {
  if (!tokens.refreshToken) throw new RefreshRejectedError("La sesión no tiene refresh token");
  const configuration = await getOidcConfiguration();
  const response = await client.refreshTokenGrant(configuration, tokens.refreshToken);
  return tokensFromResponse(response, tokens);
}

export async function buildLogoutUrl(idToken: string | undefined): Promise<URL | null> {
  const configuration = await getOidcConfiguration();
  if (!configuration.serverMetadata().end_session_endpoint) return null;
  const parameters: Record<string, string> = {
    post_logout_redirect_uri: postLogoutUrl().toString(),
    client_id: getConfig().oidcClientId,
  };
  if (idToken) parameters.id_token_hint = idToken;
  return client.buildEndSessionUrl(configuration, parameters);
}
