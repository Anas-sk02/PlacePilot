import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserAttribute,
  CognitoUserPool,
} from 'amazon-cognito-identity-js';

function getUserPool() {
  const UserPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID;
  const ClientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
  if (!UserPoolId || !ClientId) {
    throw new Error('Cognito environment variables are not configured.');
  }
  return new CognitoUserPool({ UserPoolId, ClientId });
}

export function parseJwtClaims(token) {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format.');
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  return JSON.parse(atob(padded));
}

function sessionToUser(session) {
  const idToken = session.getIdToken().getJwtToken();
  const claims = parseJwtClaims(idToken);
  const rawGroups = claims['cognito:groups'];
  const groups = Array.isArray(rawGroups)
    ? rawGroups
    : typeof rawGroups === 'string'
      ? rawGroups.split(/[\s,]+/).filter(Boolean)
      : [];

  return {
    sub: claims.sub,
    email: claims.email || '',
    name: claims.name || '',
    groups,
    idToken,
  };
}

export function signIn(email, password) {
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });
  const authDetails = new AuthenticationDetails({
    Username: email.trim().toLowerCase(),
    Password: password,
  });

  return new Promise((resolve, reject) => {
    user.authenticateUser(authDetails, {
      onSuccess: (session) => resolve(sessionToUser(session)),
      onFailure: (err) => reject(err),
    });
  });
}

export function signUpStudent({ name, email, password }) {
  const pool = getUserPool();
  const attributes = [
    new CognitoUserAttribute({ Name: 'email', Value: email.trim().toLowerCase() }),
    new CognitoUserAttribute({ Name: 'name', Value: name.trim() }),
  ];

  return new Promise((resolve, reject) => {
    pool.signUp(email.trim().toLowerCase(), password, attributes, null, (err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result);
    });
  });
}

export function confirmSignUp(email, code) {
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });

  return new Promise((resolve, reject) => {
    user.confirmRegistration(code.trim(), true, (err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result);
    });
  });
}

export function resendConfirmationCode(email) {
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });

  return new Promise((resolve, reject) => {
    user.resendConfirmationCode((err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result);
    });
  });
}

export function requestPasswordReset(email) {
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });

  return new Promise((resolve, reject) => {
    user.forgotPassword({
      onSuccess: (data) => resolve(data),
      onFailure: (err) => reject(err),
    });
  });
}

export function confirmPasswordReset(email, code, newPassword) {
  const pool = getUserPool();
  const user = new CognitoUser({ Username: email.trim().toLowerCase(), Pool: pool });

  return new Promise((resolve, reject) => {
    user.confirmPassword(code.trim(), newPassword, {
      onSuccess: () => resolve(true),
      onFailure: (err) => reject(err),
    });
  });
}

export function getCurrentSessionUser() {
  let pool;
  try {
    pool = getUserPool();
  } catch {
    return Promise.resolve(null);
  }

  const currentUser = pool.getCurrentUser();
  if (!currentUser) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    currentUser.getSession((err, session) => {
      if (err || !session || !session.isValid()) {
        resolve(null);
        return;
      }
      resolve(sessionToUser(session));
    });
  });
}

export function signOutCurrentUser() {
  try {
    const pool = getUserPool();
    const currentUser = pool.getCurrentUser();
    if (currentUser) {
      currentUser.signOut();
    }
  } catch {
    // Ignore when env variables are unset in unit tests
  }
}
