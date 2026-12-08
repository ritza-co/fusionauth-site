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
- `resources/index.js` (138 lines): full Lambda. `require('aws-sdk')` v2, `new AWS.CognitoIdentityServiceProvider(region)` — note: region passed as string, v2 expects `{region}` object, another latent bug. `initiateAuth(USER_PASSWORD_AUTH)` + `getUser(AccessToken)` then `processUserJSON` reads `json.UserAttributes` + `json.Username`. Returns Connector JSON with user.data.migratedFrom, website, email, id=sub fallback Username, first/lastName, verified, active, registrations[0].applicationId. Auth via `Authorization` header, 401/400/404 paths. This is what `<ExtractedCode src="example-cdk-cognito-migration/resources/index.js">` pulls into guide.
- `cloudformation/cloudformation.yaml`: API Gateway RestApi + POST method + Deployment + Lambda Function (inline minified `ZipFile`, `Runtime: nodejs14.x`, Timeout 10, 128MB) + Invoke permission + IAM role (logs only) + LogGroup. Output: invoke URL.
- `src/main/java/io/fusionauth/aws/cdk/connector/CognitoMigrationStack.java`: CDK equivalent, `Runtime.NODEJS_14_X`, `Code.fromAsset("resources")`, POST /. `CognitoMigrationApp.java` is standard CDK entrypoint. `cdk.json` runs via `mvn exec:java`.
- `tests/test.sh`: stub (`echo todo`), no CI coverage.
- `pom.xml` / `.gitignore` / `README.md` (generated-repo warning).

Upgrade: Lambda ported to SDK v3 on Node 26 (guide + `resources/index.js` + CloudFormation `nodejs26.x`). CDK stack left at `NODEJS_14_X`: the app is CDK v1 (`software.amazon.awscdk`, 1.x), whose `Runtime` enum tops out at `NODEJS_16_X`, so no modern runtime compiles there. The CDK app needs a v1 to v2 migration before it can target Node 26. Kept `require` (CJS) so the single source still works for console paste and inline ZipFile; ESM would need a package.json the ZipFile path cannot carry.

## Style rules applied
- AGENTS.md: imperative, active, short sentences, Oxford comma, Title Case (capitalize 4+ letter words, so From/With upper, for/the/to/or/in lower)
- No will/shall, prefer present
