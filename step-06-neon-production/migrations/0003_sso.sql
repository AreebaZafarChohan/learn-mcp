-- Better Auth SSO provider registration (@better-auth/sso 1.7.29).
-- Organization-linked providers are restricted in src/auth.ts. No production
-- migration has been applied. `organizationId` intentionally remains a plain
-- column in Better Auth 1.7.29 rather than adding an unapproved FK rewrite.
create table "ssoProvider" (
  "id" text not null primary key,
  "issuer" text not null,
  "oidcConfig" text,
  "samlConfig" text,
  "userId" text not null references "user" ("id") on delete cascade,
  "providerId" text not null unique,
  "organizationId" text,
  "domain" text not null,
  "domainVerified" integer
);
