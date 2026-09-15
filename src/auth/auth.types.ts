export type AuthUser = {
  id: string;
  email: string;
  accessToken: string;
};

export type AuthSessionResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  user: {
    id: string;
    email: string;
  };
};

export type AuthCodeResponse = {
  authorizationCode: string;
  expiresIn: number;
  tokenType: 'authorization_code';
};

export type AuthOkResponse = {
  ok: true;
};

export type AuthCredentials = {
  email?: string;
  password?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
};

export type AuthRefreshBody = {
  refreshToken?: string;
};

export type AuthTokenBody = {
  grantType?: string;
  code?: string;
  codeVerifier?: string;
  refreshToken?: string;
};

export type AuthLogoutBody = {
  refreshToken?: string;
};
