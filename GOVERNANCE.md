# Governance and Release Model

Corpbook CLI is maintained by Cordillera Labs Ltd. Apache-2.0 applies to the
files of its public repository. It grants no rights in the hosted Corpbook
service, the API implementation, infrastructure, or any other Cordillera Labs
Ltd. material.

The CLI is developed next to the Corpbook API, in a private repository, so that
one change can update both and the tests hold them together. The public
repository is a one-way copy of the CLI and of the API contracts it uses. It
gets a commit for each release, without the private repository's history.

A release publishes source, an npm package, a `.deb`, checksums and build
provenance, all from the public repository's own workflow. Each version
has a tag (`v1.2.3`) and a branch (`releases/v1.2.3`), so an older version can
still get a security fix. `releases/latest` moves to the newest version.

API access remains governed by the Corpbook service terms and scoped API keys;
the open-source licence does not grant access to the hosted service.
