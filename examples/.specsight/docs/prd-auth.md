# PRD: Login

## Goals

Users can sign in with email and password, then land on the dashboard. Sessions stay alive for 30 days on a trusted device without asking for the password again.

## Users

| User | Need |
| --- | --- |
| Returning customer | Sign in quickly and stay signed in |
| Customer on a shared device | Sign out and know the session is gone |

## Flow

```embed
doc: flows/login.canvas.json
```

## Validation

```embed
doc: flows/login.canvas.json
node: valid
```

- [x] Email is required and must be a valid email address
- [x] Password is at least 8 characters
- [x] Limit to 5 failed attempts per 15 minutes

## Sign-in sequence

```embed
doc: sequences/auth.canvas.json
node: seq_login
```

Access tokens live for 15 minutes. When one expires, the web app refreshes it without bothering the user:

```embed
doc: sequences/auth.canvas.json
node: seq_refresh
```

## API

```embed
doc: api/auth.canvas.json
node: api_login
```

Other endpoints: [Refresh token](#/f/api/auth.canvas.json?node=api_refresh), [Logout](#/f/api/auth.canvas.json?node=api_logout), [Current user](#/f/api/auth.canvas.json?node=api_me).

## Data

```embed
doc: data/erd.canvas.json
node: tbl_users
```

```embed
doc: data/erd.canvas.json
node: tbl_refresh_tokens
```

> Only a SHA-256 hash of each refresh token is stored, so a database leak does not leak live sessions.

## Acceptance criteria

| Case | Result |
| --- | --- |
| Correct email & password | Signed in to the dashboard |
| Wrong password | <span style="color:#ef4444">Error</span> message that doesn't reveal which field was wrong |
| 6th failed attempt within 15 minutes | `429 TOO_MANY_ATTEMPTS` until the window ends |
| Access token expired, refresh token valid | Request succeeds after a silent refresh |
| Logout | Refresh token revoked; the next refresh returns `401` |

## Out of scope

- Social login (Google, Apple)
- Two-factor authentication
- Password reset by email
