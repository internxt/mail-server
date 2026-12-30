export const SESSION_TOKEN_TYPE = 'session';

export interface JwtTokenPayload {
  type?: string;
  jti?: string;
  sub?: string;
  payload: {
    uuid: string;
    email: string;
    name: string;
    lastname: string;
    username: string;
    sharedWorkspace: boolean;
    networkCredentials: {
      user: string;
    };
    workspaces: { owners: string[] };
    action?: string;
  };
  iat: number;
  exp: number;
}

export type UserPayload = JwtTokenPayload['payload'];
