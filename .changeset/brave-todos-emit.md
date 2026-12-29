---
"@inversifyjs/create-http": minor
---

- Updated generated app to rely on Prisma 8 and `@inversifyjs/prisma@2`.
- Updated generated app with `prisma/contract.prisma` instead of `prisma/schema.prisma`.
- Updated generated `db:generate` and `db:migrate` scripts to rely on `prisma contract emit` and `prisma db migrate`.
- Updated generated `add-resource` skill with Prisma 8 conventions.
- Fixed generated app to install `reflect-metadata`, so apps installed with Yarn no longer crash at startup.
- Fixed generated app to install an `oxfmt` version supported by `@inversifyjs/foundation-oxfmt-config`, so `npm install` no longer fails.
