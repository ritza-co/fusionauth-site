# Cognito Guide Work Notes

## Session goal
Update `astro/src/content/docs/migrate/provider-specific/cognito.mdx`.
Step 1 done: Oxford comma, Title Case headings (4+ letter rule: From/With upper), simple present tense, no will/shall. No commits.

## Bridge feedback (f0cbd6fc, checked 25 Nov 2026)
Source: https://bridge.ritza.co/share/f0cbd6fc-3130-45e7-9ddb-ae55303757cc/
Page importance 0.74, accuracy 0.50. Both migration paths stop partway.

1. Bulk API key wrong permission: guide says POST `/api/user/import` + `/api/user/change-password`, but reset script calls `/api/user/forgot-password` -> 401. Fix to `/api/user/forgot-password` like azureadb2c.mdx. Screenshot `migration-api-key-permissions-change-password` also wrong. Lines ~505-510.
2. Scripts swallow status code: `curl -s -w "%{http_code}"` puts body+code in RES, e.g. `{"changePasswordId":"..."}200`, breaks `[ "$RES" -ne "200" ]`. Fix: add `-o /dev/null` so RES holds only code. Two places (import + reset scripts). Same pattern in 2 other guides.
3. Slow migration Lambda runtime dead: guide says node 14, warns against node 18+. AWS blocks new Node 14 since Jan 2024. Lambda uses aws-sdk v2 (not bundled in Node 18+). Fix: port to SDK v3 `@aws-sdk/client-cognito-identity-provider` on current Node (20/22), update wording + caution.
4. Sample Cognito JSON wrong key: guide shows `"Attributes"`, but GetUser returns `UserAttributes` (which Lambda reads as `json.UserAttributes`). Fix sample at ~line 225 + lines 531/568 (list-users output also uses Attributes? verify: ListUsers uses Attributes, GetUser uses UserAttributes - samples may mix APIs).

## Files to edit (docs repo only, external repo syncs automatically)
- `astro/src/content/docs/migrate/provider-specific/cognito.mdx`: problems 1,2,4 + runtime wording
- `astro/extractedcode/example-cdk-cognito-migration/resources/index.js`: v2 -> v3 port
- `astro/extractedcode/example-cdk-cognito-migration/cloudformation/cloudformation.yaml:60`: Runtime nodejs14.x -> current
- `astro/extractedcode/example-cdk-cognito-migration/src/main/java/io/fusionauth/aws/cdk/connector/CognitoMigrationStack.java:31`: Runtime.NODEJS_14_X -> current
- `tests/test.sh` is todo stub, manual test needed against real pool
- Screenshot pipeline regenerates API key screenshot after fix
- prod-publish-artifact-repos workflow copies example dir to FusionAuth/fusionauth-example-cdk-cognito-migration on push to main

## AWS test setup needed
- User Pool + App Client (no secret, USER_PASSWORD_AUTH) + test user
- Lambda (Node 22, SDK v3) + HTTP API Gateway
- aws cli v2 configured
- Local FusionAuth for end-to-end: bulk import + reset, slow login via Connector

## Accompanying repo: example-cdk-cognito-migration
Location: `astro/extractedcode/example-cdk-cognito-migration/`
Mirrors to: `github.com/FusionAuth/fusionauth-example-cdk-cognito-migration.git` (see `repositoryUrl.txt`, overwritten by `prod-publish-artifact-repos` workflow, edit here not there).

Contents:
- `resources/index.js`: full Lambda, ESM. `import { CognitoIdentityProviderClient, InitiateAuthCommand, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider"`, `initiateAuth USER_PASSWORD_AUTH` + `GetUser` then `processUserJSON` reads `json.UserAttributes` + `json.Username`. Accepts 1.0 proxy and 2.0 Function URL shapes, case-insensitive auth header, base64 bodies. No `package.json` in `resources/` (repo root already sets module type).
- `cloudformation/cloudformation.yaml`: API Gateway RestApi + POST method + Deployment + Lambda Function (inline minified `ZipFile`, `Runtime: nodejs14.x`, Timeout 10, 128MB) + Invoke permission + IAM role (logs only) + LogGroup. Output: invoke URL.
- `src/main/java/io/fusionauth/aws/cdk/connector/CognitoMigrationStack.java`: CDK equivalent, `Runtime.NODEJS_14_X`, `Code.fromAsset("resources")`, POST /. `CognitoMigrationApp.java` is standard CDK entrypoint. `cdk.json` runs via `mvn exec:java`.
- `tests/test.sh`: stub (`echo todo`), no CI coverage.
- `pom.xml` / `.gitignore` / `README.md` (generated-repo warning).

CDK repo: gateway removed everywhere. `CognitoMigrationStack.java` rewritten to Function URL via `CfnResource` (`AWS::Lambda::Url` AuthType NONE + `AWS::Lambda::Permission` InvokeFunctionUrl). Runtime is `new Runtime("nodejs26.x", RuntimeFamily.NODEJS)`; the 2-arg constructor was verified public in the real v1.204.0 jar, since CDK v1 statics stop at `NODEJS_16_X`. `cloudformation.yaml` rewritten to Lambda + Url + outputs `functionUrl`; inline code unchanged (2436 chars). Verified `index.js` with `node --check` and gate/mapping tests inside `node:26` (`--network none`).

## Style rules applied
- AGENTS.md: imperative, active, short sentences, Oxford comma, Title Case (capitalize 4+ letter words, so From/With upper, for/the/to/or/in lower)
- No will/shall, prefer present


## full explanation summary we might want to add to the guide at the end

A slow migration keeps Cognito as the password authority while FusionAuth takes over user by user. A user types Cognito credentials into the FusionAuth login page, FusionAuth forwards the credentials to a translator Lambda in AWS, the Lambda logs in to Cognito on the user's behalf, and FusionAuth creates the user locally on success. The next login happens directly against FusionAuth.

The five pieces and why each one exists:

1. The Cognito User Pool. This is where the existing users and passwords live. Users belong to the Pool. Nothing in testing changes the Pool itself.
2. The migration App Client. An App Client is not your application. It is a set of login settings for accessing the Pool. The production app keeps its Traditional web app client with its secret. The migration uses a second, secret-less client with `ALLOW_USER_PASSWORD_AUTH` enabled. Delete the migration client after the migration.
3. The Lambda function. This is `resources/index.js` (Node 26, v3 SDK, ESM). It receives the credentials, calls Cognito `InitiateAuth` with `USER_PASSWORD_AUTH`, then `GetUser` with the access token, maps the attributes, and guards every call with the shared `Authorization` header value. It accepts the 1.0 proxy and 2.0 Function URL event shapes.
4. The Function URL. It exposes the Lambda over HTTPS with authentication set to none, because the header check is the gate. The Connector calls this URL.
5. The FusionAuth Connector. A Generic Connector holds the Function URL and the header value, and a tenant Connector policy routes unknown users through it on first login. Connectors require a licensed instance, activated once through the Reactor API.

The order to do it in:

1. Create the Web Function from the console template on `nodejs26.x`, paste the sample code with your client ID, region, application ID, and header value, and keep the template default of `"type": "module"`.
2. Test the function in the console with the proxy event, then test the Function URL with curl and a real test user.
3. Create the Connector and the tenant policy last, and confirm the migration by logging in as the test user through the hosted login page.
