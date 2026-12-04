# Release

Manually releasing all the packages of a monorepo can be as challenging as inappropriate. For such a reason we rely on changesets, GH actions and as less as possible manual steps.

## Requirements

- Privileges to trigger GH actions.
- Proper changesets to be deployed.
- npm 11.15.0 or later, to run the `npm trust` command below.

## Steps

### Publish npm packages

Run the `publish` GH action. This should generate a PR with version bumps and changelogs updates. After carefully reviewing the PR, merge it and run the `publish` action again. Publishing authenticates to npm with GitHub OIDC. The workflow has `id-token: write`, and each package trusts `inversify/monorepo` workflow `publish.yaml` in the `notaphplover` environment. This should trigger an attempt to publish npm packages and generate github releases.

`pnpm-workspace.yaml` sets `provenance: true`, so `pnpm publish` requests a provenance attestation. npm attaches that attestation to the release. The signature is produced from the GitHub-hosted runner. A local publish passes `--no-provenance`, which overrides the workspace setting for that command.

### Publishing a package for the first time

The `publish` workflow can release a package only after that package already exists on npm and already trusts `publish.yaml`. npm has no way to register a trusted publisher for a name that has never been published, and the action cannot create the package. Do these steps before the workflow runs for that package:

1. Build it: `pnpm run --filter "<name>" build`.
2. Log in with `npm login` and finish 2FA in that terminal.
3. From the repo root, publish that first version with provenance disabled for this command only:

   ```bash
   pnpm publish --filter "<name>" --no-git-checks --no-provenance
   ```

   `pnpm publish` rewrites `workspace:` dependencies to the versions that get uploaded. `publishConfig.provenance` stays `true` for later releases. A local publish cannot sign the attestation, so `--no-provenance` turns that off for this command. `publishConfig.access` is already `public`.
4. Register the trusted publisher in the same sitting:

   ```bash
   npm trust github <name> \
     --repo inversify/monorepo \
     --file publish.yaml \
     --environment notaphplover \
     --allow-publish \
     --yes
   ```

   `--allow-publish` is required so this publisher can run `npm publish`. `changeset publish` publishes directly. The workflow filename is `publish.yaml`, and the environment is `notaphplover`, because that is the environment the job runs in.
5. Run the `publish` workflow within 2 days of that `npm trust` command. The first publish from `publish.yaml` is what validates the publisher. A publisher that never publishes in those 2 days expires and cannot be edited. Delete the expired configuration with `npm trust list <name>` and `npm trust revoke <name> --id=<id>`, then create it again with the same `npm trust github` command.

Changesets skips a version that is already on npm. If the version you uploaded by hand is the only pending release, ship a follow-up version through the workflow inside that 2-day window so the publisher is validated.

Keep `repository.url` set to `git+https://github.com/inversify/monorepo.git`. npm checks that field against the repository that minted the OIDC token.
