# Runbook

What to do when something has to be done by hand. Normal changes need none of it: every push to `main` deploys by itself, in the order given in [section 2.9 of the plan](../PLAN.md#29-hosting-and-delivery).

The commands are for PowerShell, and `az login` comes first. The name of the SQL server is not in this repository, because strangers who know it could keep the free database awake until the month is used up. This line finds it:

```powershell
$server = az sql server list --resource-group longhall --query "[0].name" --output tsv
```

## Go back to an earlier version

GitHub can start every deploy again for 30 days. It then puts the page and the API of that commit online together. Measured on 17 December 2026: the previous version was live after 1 minute and 53 seconds.

1. Open the [list of deploys](https://github.com/canlaschristian/car-showcase/actions/workflows/deploy.yml) and choose the last good one.
2. On the left under **Jobs**, choose the arrows next to **deploy**, then **Re-run jobs**. Do not start all jobs again, because then the tests run first.
3. Wait until the foot of the [Credits page](https://longhall.dev/credits) names the old commit.

The same in a terminal:

```powershell
gh run list --workflow deploy.yml --branch main
$run = 0 # the number of the last good one, from the column ID
gh run rerun --job ((gh run view $run --json jobs | ConvertFrom-Json).jobs | Where-Object name -eq 'deploy').databaseId
```

`main` still holds the bad version, and the next push would deploy it again. So correct the fault first, or take the change back with `git revert -m 1` and the number of the merge commit. Take it back too if the last good deploy is older than 30 days.

Going back also brings back the cars, options and prices of that version, because its deploy loads its own seed files. Tables and columns that a newer version added stay. Only the versions up to the tag `m1` have no seed files, and leave all rows as they are.

Neither way works once a visitor has saved an option, a view or a car that only the newer version has. The older seed files would delete it, the database refuses that because a saved build uses it ([ADR 18](adr/0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md)), and the deploy stops at *Bring the database up to date*. Nothing has changed online then, so the bad version is still there. In that case take back everything of it but its `Data` folder:

```powershell
$merge = git log --merges --format=%H -1 # the merge to take back, when it is the last one
git revert --no-commit -m 1 $merge
git restore --source HEAD --staged --worktree api/src/Showroom.Api/Data
git commit -m "Take the last version back, but keep its rows"
git push
```

The deploy finds the migrations and the seed files unchanged and leaves the database alone. The older page and API show the new rows as well. Only an option with a kind of effect that the older page does not know needs more: keep its code in `web/src/showroom/effects/` too. Tried in a copy of the repository on 22 December 2026: all tests of the API pass on such a mix of an older version and a newer `Data` folder. Keeping only its `Migrations` and `Seed` is not enough when the newer version also changed tables, because EF Core misses their classes and the tests stop the deploy.

## When the weekly check writes an e-mail

Every Monday GitHub looks for what breaks while nobody changes anything ([weekly.yml](../.github/workflows/weekly.yml)). It opens the live hall, a car and the pages to read in Chromium and in Safari's engine. It asks the page and the API which version they run. And it asks every page of others that a visitor can reach from the README, the case study, the About page, the credits and the figures. None of that wakes the database. The [list of runs](https://github.com/canlaschristian/car-showcase/actions/workflows/weekly.yml) says what failed:

- **Live site:** the report among the files of the run shows what the browser saw. `npx playwright test --config live.config.ts --project chromium` in `e2e/` does the same here.
- **Live site, *on a slow line*:** the hall needs longer than 16 s for the files of its first picture on a line of 1.6 Mbit/s. So they have grown by about a third since 25 December 2026 ([numbers](performance.md#files)). When the picture is worth that, raise the limit in `e2e/live.ts` and write the new numbers there too.
- **API and links, the version:** the last deploy failed, or Azure or Cloudflare is down. A deploy that is still running is no reason: the check waits 20 minutes for it.
- **API and links, a page that is *gone*:** the line names the file with the link. A figure needs another source, and that is a change of a seed file. A model whose page is gone keeps its licence, but look whether its author says why: [when in doubt, take the car down](../PLAN.md#6-risks). *Unclear* is no failure: that site refuses programs, or was down three times in a row.

GitHub [stops such runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) after 60 days without a change in the repository. It writes to the person who last changed their schedule, or who switched them on again:

```powershell
gh workflow enable weekly.yml
```

```powershell
gh workflow run weekly.yml
```

The second line starts a run at once, which is also a good last step after a change at Cloudflare.

## When Dependabot opens pull requests

Once a month Dependabot looks for newer versions of the npm packages, the NuGet packages and GitHub's actions, and opens at most four pull requests ([dependabot.yml](../.github/dependabot.yml)). GitHub runs every test on each of them, and merging one deploys it, like every change. But no test sees the picture: a new Three.js, which comes together with `postprocessing`, needs pictures from before and after ([section 2.1 of the plan](../PLAN.md#21-the-whole-system)).

## Look into the database online

1. Open the firewall for your computer:

   ```powershell
   $address = (Invoke-RestMethod https://api.ipify.org)
   az sql server firewall-rule create --resource-group longhall --server $server --name at-home --start-ip-address $address --end-ip-address $address
   ```

2. Connect with SQL Server Management Studio or Visual Studio to `<server>.database.windows.net`, database `longhall`, with the sign-in type *Microsoft Entra MFA*. If the database was asleep, the first try fails. Try again after a minute.
3. Close every query window, because an open one keeps the database awake. Then close the firewall:

   ```powershell
   az sql server firewall-rule delete --resource-group longhall --server $server --name at-home
   ```

## Rehearse a change of the database

Do this before a merge that changes a file in `Data/Migrations` or `Data/Seed` of the API, because that merge changes the database online. The rehearsal runs on your machine, on a copy that starts like the database online: made by the version on `main`.

1. Make the copy, then let the branch change it, twice:

   ```powershell
   $live = Join-Path $env:TEMP 'longhall-live'
   git fetch origin
   git worktree add --detach $live origin/main
   sqlcmd -S localhost -E -C -Q "CREATE DATABASE Longhall_Rehearsal"
   $env:ConnectionStrings__Showroom = 'Server=localhost;Database=Longhall_Rehearsal;Integrated Security=true;TrustServerCertificate=true;Encrypt=false'
   dotnet run --project $live/api/src/Showroom.Api --no-launch-profile -- --migrate
   dotnet run --project api/src/Showroom.Api --no-launch-profile -- --migrate
   dotnet run --project api/src/Showroom.Api --no-launch-profile -- --migrate
   ```

   Without a launch profile the API runs as it does online, where it never creates a database. So the empty one comes first. The first `dotnet run` fills it like the version on `main`, the second is the change, and the third must find nothing to do: "No migrations were applied".

2. Look at what changed, for example at the cars:

   ```powershell
   sqlcmd -S localhost -E -C -d Longhall_Rehearsal -Q "SELECT Slug, IsPublished, AssetFolder, BasePrice FROM Cars"
   ```

   A new migration shows its SQL like this, with the names of the last migration online and of the new one: `dotnet ef migrations script AddCatalogue TheNewOne --project api/src/Showroom.Api`.

3. Delete the copy:

   ```powershell
   sqlcmd -S localhost -E -C -Q "ALTER DATABASE Longhall_Rehearsal SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE Longhall_Rehearsal"
   git worktree remove --force $live
   Remove-Item Env:ConnectionStrings__Showroom
   ```

On your machine you may do everything. The deploy may only read, write and change tables (`db_datareader`, `db_datawriter`, `db_ddladmin`), so a migration that needs more passes here and fails online. Rehearse a new migration with the deploy's rights too, before you remove `$live`, in a second copy that only the version on `main` has filled:

```powershell
$rights = Join-Path $env:TEMP 'longhall-rights'
New-Item -ItemType Directory -Force $rights | Out-Null
@'
CREATE USER deploy_like WITHOUT LOGIN;
ALTER ROLE db_datareader ADD MEMBER deploy_like;
ALTER ROLE db_datawriter ADD MEMBER deploy_like;
ALTER ROLE db_ddladmin ADD MEMBER deploy_like;
EXECUTE AS USER = 'deploy_like';
GO
'@ | Out-File -Encoding utf8 $rights/1-as-the-deploy.sql
dotnet ef migrations script AddCatalogue TheNewOne --project api/src/Showroom.Api --output $rights/2-the-migration.sql
(Get-Content -Raw $rights/2-the-migration.sql) -replace ';\r?\n\r?\n', ";`r`nGO`r`n" | Out-File -Encoding utf8 $rights/2-the-migration.sql
sqlcmd -S localhost -E -C -Q "CREATE DATABASE Longhall_Rights"
$env:ConnectionStrings__Showroom = 'Server=localhost;Database=Longhall_Rights;Integrated Security=true;TrustServerCertificate=true;Encrypt=false'
dotnet run --project $live/api/src/Showroom.Api --no-launch-profile -- --migrate
sqlcmd -S localhost -E -C -d Longhall_Rights -b -I -i "$rights/1-as-the-deploy.sql,$rights/2-the-migration.sql"
```

The last line names each right that is missing, for example "CREATE TABLE permission denied". Without such a line the rights are enough. The line with `GO` lets the script send one statement after the other, as the deploy does. `dotnet ef` sends them all at once, and then SQL Server refuses, for example, a check on a column that the same script only adds. Then delete the copy `Longhall_Rights` as in step 3, and the folder `$rights`.

## Compare two versions of the picture

Before a change of the light, a model or Three.js goes online, look at what it does to the picture. With the page of the new version on port 4200 (`npm start --prefix web`):

```powershell
node e2e/compare-pictures.mjs $env:TEMP\longhall
```

It takes ten pictures from the live site and from the new version, on High and on Low, in about a minute, and puts each pair side by side with its difference. The table that it prints names the largest differences first: the same version twice gives 0.00 everywhere. A second and a third address behind the folder compare two other versions. It needs a graphics card, so GitHub does not run it.

## Change the secret between Worker and API

Only GitHub stores it. Make a new one with the lines for `WORKER_SECRET` [below](#4-secrets-on-github). Then start a deploy with an empty commit on `main`:

```powershell
git commit --allow-empty -m "Change the secret between Worker and API"
git push
```

During this deploy the API refuses all calls for a short time, because it gets the new secret before the Worker does.

## Renew the Cloudflare token

It expires after a year, and the first one was made in December 2026. Without a valid token every deploy stops at "Deploy the web app". The site stays online, but it no longer gets new versions.

Make a new token as described [below](#4-secrets-on-github), save it on GitHub under the same name, and run the failed job again. Then delete the old token at Cloudflare. Do the same at once if somebody else may have seen it.

## Set everything up again

This is what the deploy expects to find. Each part exists once and no deploy changes it.

### 1. Azure

```powershell
$region = 'eastasia'
$server = 'longhall-' + (-join ((97..122) + (48..57) | Get-Random -Count 8 | ForEach-Object { [char]$_ }))

'Microsoft.Sql', 'Microsoft.App', 'Microsoft.ManagedIdentity' | ForEach-Object { az provider register --namespace $_ --wait }
az group create --name longhall --location $region

# You are the only administrator. SQL passwords are switched off.
$me = az ad signed-in-user show --query "{id:id, name:userPrincipalName}" | ConvertFrom-Json
az sql server create --resource-group longhall --name $server --location $region --minimal-tls-version 1.2 --enable-ad-only-auth --external-admin-principal-type User --external-admin-name $me.name --external-admin-sid $me.id

# The API has no fixed address, so the firewall lets Azure services in. The sign-in protects the database.
az sql server firewall-rule create --resource-group longhall --server $server --name AllowAllWindowsAzureIps --start-ip-address 0.0.0.0 --end-ip-address 0.0.0.0

# The free offer. At the monthly limit the database stops instead of costing money.
# Azure shows a pause after 60 minutes and accepts no other value, but the database sleeps after 15 (measured on 17 December 2026).
az sql db create --resource-group longhall --server $server --name longhall --edition GeneralPurpose --family Gen5 --capacity 2 --compute-model Serverless --use-free-limit true --free-limit-exhaustion-behavior AutoPause --backup-storage-redundancy Local

# The place for the API, without log storage, because that would cost money.
az containerapp env create --resource-group longhall --name longhall --location $region --logs-destination none
```

If Azure accepts no new SQL servers in a region, take another one. The region of the first free database counts for all later ones of the subscription.

### 2. Two identities

The API signs in to the database as `longhall-api`. The deploy works as `longhall-deploy`, and GitHub gets that identity only for `main` of this repository.

```powershell
'longhall-api', 'longhall-deploy' | ForEach-Object { az identity create --resource-group longhall --name $_ }

$group = az group show --name longhall --query id --output tsv
$deploy = az identity show --resource-group longhall --name longhall-deploy --query principalId --output tsv
az role assignment create --assignee-object-id $deploy --assignee-principal-type ServicePrincipal --role Contributor --scope $group

$repo = gh api repos/canlaschristian/car-showcase | ConvertFrom-Json
$subject = "repo:$($repo.owner.login)@$($repo.owner.id)/$($repo.name)@$($repo.id):ref:refs/heads/main"
az identity federated-credential create --resource-group longhall --identity-name longhall-deploy --name github-main --issuer https://token.actions.githubusercontent.com --subject $subject --audiences api://AzureADTokenExchange
```

### 3. Their rights in the database

Run this in the database `longhall`, [connected as yourself](#look-into-the-database-online):

```sql
CREATE USER [longhall-api] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [longhall-api];
ALTER ROLE db_datawriter ADD MEMBER [longhall-api];

CREATE USER [longhall-deploy] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [longhall-deploy];
ALTER ROLE db_datawriter ADD MEMBER [longhall-deploy];
ALTER ROLE db_ddladmin ADD MEMBER [longhall-deploy];
```

### 4. Secrets on GitHub

Two of them come from the Cloudflare dashboard: `CLOUDFLARE_API_TOKEN`, made from the template *Edit Cloudflare Workers* and valid for one year, and `CLOUDFLARE_ACCOUNT_ID`. These lines set the others, without showing them:

```powershell
gh secret set AZURE_CLIENT_ID --body (az identity show --resource-group longhall --name longhall-deploy --query clientId --output tsv)
gh secret set AZURE_TENANT_ID --body (az account show --query tenantId --output tsv)
gh secret set AZURE_SUBSCRIPTION_ID --body (az account show --query id --output tsv)
gh secret set SQL_SERVER --body $server

$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
gh secret set WORKER_SECRET --body (-join ($bytes | ForEach-Object { $_.ToString('x2') }))
```

Do not pipe a value into `gh`: Windows PowerShell can put an invisible character in front of it. On the website, delete empty lines after a pasted value, because GitHub saves them too. The first deploy failed for that reason.

GitHub can also search the repository and its history for secrets, and refuse a push that contains one. Both are free for public repositories, but they were off. This line switches them on:

```powershell
gh api --method PATCH repos/canlaschristian/car-showcase --silent -f "security_and_analysis[secret_scanning][status]=enabled" -f "security_and_analysis[secret_scanning_push_protection][status]=enabled"
```

### 5. The first deploy

It creates the API from [api/azure.bicep](../api/azure.bicep) and the tables in the database. Afterwards the database at Azure has a tag named `commit`. Later deploys compare with it and leave the database asleep when no migration and no seed file has changed.

### 6. Two alerts

Azure writes an e-mail when less than a tenth of the free database time of the month is left, and when a month has cost 10 cents and 1 dollar.

```powershell
az provider register --namespace Microsoft.Insights --wait
$mail = az account show --query user.name --output tsv
$database = az sql db show --resource-group longhall --server $server --name longhall --query id --output tsv

az monitor action-group create --resource-group longhall --name longhall-mail --short-name longhall --action email me $mail
az monitor metrics alert create --resource-group longhall --name free-database-nearly-used-up --scopes $database --condition "min free_amount_remaining < 10000" --window-size 1h --evaluation-frequency 1h --severity 2 --action longhall-mail --description "Less than a tenth of the free database time of this month is left. At zero the database stops until the next month."

$budget = New-TemporaryFile
@{
  properties = @{
    category = 'Cost'; amount = 1; timeGrain = 'Monthly'
    timePeriod = @{ startDate = (Get-Date -Format 'yyyy-MM-01') + 'T00:00:00Z' }
    notifications = @{
      at10Cents = @{ enabled = $true; operator = 'GreaterThan'; threshold = 10; contactEmails = @($mail) }
      at1Dollar = @{ enabled = $true; operator = 'GreaterThan'; threshold = 100; contactEmails = @($mail) }
    }
  }
} | ConvertTo-Json -Depth 5 | Set-Content $budget -Encoding ascii
az rest --method put --uri "https://management.azure.com/subscriptions/$(az account show --query id --output tsv)/providers/Microsoft.Consumption/budgets/longhall?api-version=2023-05-01" --body "@$budget"
Remove-Item $budget
```

Azure then sends a one-time code to the address. Enter it within 30 minutes in the [Azure portal](https://portal.azure.com), in the action group `longhall-mail`. Until that is done, no alert for the database arrives.

Azure's own test message does not work in a free account. To try the e-mails, create the database alert a second time, under another name and with the limit 100000. It writes within minutes, if the database was awake in the last hour. Then delete it.

### 7. The domain

`longhall.dev` is registered at Cloudflare, in the account of the Worker, since 22 December 2026. Cloudflare charges the registry's price and renews the domain by itself 30 days before it runs out, from the account's payment method, without refunds. When a renewal fails, it tries three more times, and after that the domain must be renewed by hand: under **Domains**, on the page *Manage domains*, **Manage** at `longhall.dev`, then **Registration** and **Renew/Extend Domain**.

To connect the domain to the Worker, open **Workers & Pages**, then `longhall` and its tab **Domains**, and choose **Add Domain** and `longhall.dev`. Leave the subdomain empty, keep **Production** and choose **Add domain**. Cloudflare makes the DNS records and a certificate, and renews the certificate by itself. On 22 December 2026 the site answered at the new address within two minutes.

No deploy changes this. `web/wrangler.jsonc` names no routes and no domains, and `wrangler deploy` touches them only when its file names some, and then replaces all of them. The deploy ends by checking both addresses, the Worker's own and `longhall.dev`. Browsers open a `.dev` address only over HTTPS, because the whole ending is on their HSTS preload list, so the domain needs no redirect from `http`. There is no `www.longhall.dev`: it would be a second domain of the same kind.

**Cloudflare's own script.** Cloudflare adds a script to every page of a new domain on its way to the visitor: *Web Analytics*, which counts the visits. It has been off since 24 December 2026, because the page loads nothing from other companies: the rules in `web/public/_headers` refuse the script, and each refusal is an error in the browser's console, which costs the page 8 of 100 points for best practices in Lighthouse. To switch it off, or to see that it is off, open **Observability**, **Analytics** and **Web analytics** in the dashboard, then the three dots beside `longhall.dev`, **Manage site**, **Disable** and **Update**. The script leaves the pages within a few minutes. No test on this computer sees it, so after a change at Cloudflare look at the page itself, which must print 0:

```powershell
(curl.exe -s -A "Mozilla/5.0" -H "Accept: text/html" https://longhall.dev/ | Select-String cloudflareinsights | Measure-Object).Count
```

Whoever wants the statistics back lets `script-src` in `_headers` name `https://static.cloudflareinsights.com` first, and looks in the browser's console for whatever else is refused.
