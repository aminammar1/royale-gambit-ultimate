# Security policy

## Supported versions

Only the newest release gets security fixes. Update before reporting: Settings → About shows your version, and [the releases page](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest) has the newest.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Write to **[ammar.mohamdamine@gmail.com](mailto:ammar.mohamdamine@gmail.com)** with "Security" in the subject, and say:

- what the problem is and what someone could do with it,
- the steps or a small proof of concept to reproduce it,
- the version of the app, your system, and whether it concerns the desktop app or a server service.

You will get an answer within a week. Once the problem is confirmed, a fix is worked on privately and released as soon as it is ready, and you are credited in the release notes unless you prefer not to be.

## Scope

In scope: the desktop app (`apps/desktop`), the services under `services/`, the gateway, and the test server they run on.

Out of scope: problems in Lichess, Chess.com, FIDE's lists or other sites the app reads from (report those to them), denial of service by flooding the test server, and findings that need an already compromised computer.

## Known limits

The installers are not signed yet, so Windows warns on first launch. Lichess sign-in tokens are stored unencrypted on the server. Both are to be fixed before a public release (`docs/RELEASE.md`, ADR-21).
