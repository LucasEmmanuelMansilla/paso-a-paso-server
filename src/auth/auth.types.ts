export type AuthUser = {
  id: string;
  email: string;
  accessToken: string;
};

export type AuthSessionResponse = {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
  };
};

export type AuthCredentials = {
  email?: string;
  password?: string;
};

export type AuthRefreshBody = {
  refreshToken?: string;
};
