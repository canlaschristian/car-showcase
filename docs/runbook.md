# Runbook

What to do when something has to be done by hand. Normal changes need none of it: every push to `main` deploys by itself, [in this order](hosting.md#a-push-to-main-deploys).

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

Neither way works once a visitor has saved an option, a view or a car that only the newer version has. The older seed files would delete it, the database refuses that because a saved build uses it ([ADR 18](adr/0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md)), and the deploy stops at *Bring the database up to date*. Nothing has changed online then, so the bad version is still there.

In that case let only the page go back. Cloudflare keeps the last 100 versions of it, each with all its files, and [puts one back](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) without GitHub and without the database:

1. Open **Workers & Pages** in Cloudflare's dashboard, then `longhall` and **Deployments**.
2. Choose the three dots next to the last good version, then **Rollback**.
3. Wait until the foot of the [Credits page](https://longhall.dev/credits) names the old commit.

The API and the rows stay new, and an older page shows them as well. Tried on 26 December 2026 with two cars, the page of the day before and the rows of the version after it: their fifth paint and their sixth view were there, and nothing failed. The rollback itself is not tried yet. An option with a kind of effect that the older page does not know would do nothing on the car.

Then correct the fault on `main`, because the next push puts the newer page online again. A fault in the API has no other way back by then. Do not take back everything but the `Data` folder: the tests of an older version speak of the rows and the tables of their time, and stop the deploy.

## Take a car down

A maker or an artist objects, or nobody can say any more whether a model was its author's to give away. Take the car down first, on the same day, and ask later.

1. In its seed file `cars/<slug>.json`, set `isPublished` to `false`. Its bay then stays empty, the page counts only the cars that are there, and its short links say that it is gone.
2. That hides the car, but its files could still be downloaded. So delete its folder in `web/public/models/`, its pictures in `web/public/stills/` and `web/public/preview/`, and each rim that came from it ([rims.json](../assets/pipeline/rims.json) lists them). Give the options that used such a rim another one.
3. Change the number of cars in the words on the street (`web/src/app/features/entrance/entrance.ts`). `site.spec.ts` fails until it is right. Look whether the car is in the picture of the whole site, `web/public/preview/hall-….jpg`, or in the moving picture of the README.
4. [Rehearse it](#rehearse-a-change-of-the-database), because a seed file has changed, and deploy.
5. The repository is public, so its history still holds the files. Remove them there too.

## When the weekly check writes an e-mail

Every Monday GitHub looks for what breaks while nobody changes anything ([weekly.yml](../.github/workflows/weekly.yml)). It opens the live hall, a car and the pages to read in Chromium and in Safari's engine. It asks the page and the API which version they run. And it asks every page of others that a visitor can reach from the README, the case study, the page *How it works*, the credits and the figures. None of that wakes the database. The [list of runs](https://github.com/canlaschristian/car-showcase/actions/workflows/weekly.yml) says what failed:

- **Live site:** the report among the files of the run shows what the browser saw. `npx playwright test --config live.config.ts --project chromium` in `e2e/` does the same here.
- **Live site, *on a slow line*:** the hall needs longer than 16 s for the files of its first picture on a line of 1.6 Mbit/s. So they have grown by about a third since 25 December 2026 ([numbers](performance.md#files)). When the picture is worth that, raise the limit in `e2e/live.ts` and write the new numbers there too.
- **API and links, the version:** the last deploy failed, or Azure or Cloudflare is down. A deploy that is still running is no reason: the check waits 25 minutes for it.
- **API and links, a page that is *gone*:** the line names the file with the link. A figure needs another source, and that is a change of a seed file. A model whose page is gone keeps its licence, but look whether its author says why: when in doubt, [take the car down](#take-a-car-down). *Unclear* is no failure: that site refuses programs, or was down three times in a row.

GitHub [stops such runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) after 60 days without a change in the repository. It writes to the person who last changed their schedule, or who switched them on again:

```powershell
gh workflow enable weekly.yml
```

```powershell
gh workflow run weekly.yml
```

The second line starts a run at once, which is also a good last step after a change at Cloudflare.

## How visits go, and what fails

The page tells the Worker in short notes how a visit goes, and the Worker writes each as one line into its log at Cloudflare. Neither the API nor the database hears of it. [ADR 22](adr/0022-the-page-tells-its-own-worker-how-a-visit-goes.md) says what is in a line, and why nothing about the visitor is.

**In the dashboard:** open **Workers & Pages**, `longhall` and **Observability**. A new line is there after 15 to 60 seconds. Choose what to show under **Visualization**, and add a filter and a group:

| Question | Filter | Group By | Visualization |
|---|---|---|---|
| How many visits saw the hall, and where they began | `kind` equals `shown` | `place` | Count |
| How far they went | `kind` does not equal `failed` | `kind` | Count |
| How long they waited | `kind` equals `shown` | `system` or `browser` | Median and P90 of `shownAfter` |
| What failed | `kind` equals `failed` | `failure` | Count. The causes are under **Events** |

**Save Query** keeps a question for the next time.

**In a terminal**, in `web/`, each line shows up while the visitor is there, and nothing is stored:

```powershell
npx wrangler tail longhall --format pretty --search kind
```

The first time it opens the browser to sign in to Cloudflare. Do not take `--format json`: it prints the headers of each call, with the visitor's address.

**What the words mean**

- `place`: the page where the visit began, so `street`, `hall`, `car`, `configure`, `link` for a short link, or `page` for About, Credits and unknown addresses. Whoever has been in the hall before starts there, so on the street most are new.
- `before`: this browser has been in the hall on an earlier visit.
- `filesAfter` and `shownAfter`: the seconds from the address to the last file of the first picture, and to the picture itself. They are missing when the visit began on a page without the hall, or in a tab that nobody was looking at.
- `chosen`: the first option that was changed by hand. What a link brings does not count.
- `failure`: `engine`, the 3D program did not come, did not start or broke off. When a graphics card had given up before in the same tab, the page may start none, and the words say so. `webgl`, the browser has no WebGL 2. `model`, a file of the hall or of a car did not come or could not be unpacked. `part`, a model lacks a part that an option changes. `flaw`, something small is missing in the picture. `card-lost`, the graphics card dropped the picture, and `card-gone`, it did not come back. `catalogue`, the cars did not come. `page`, a mistake in the page itself, with its place in the program.

**What the numbers leave out:** visits that end before the first picture, unless something failed. Whoever asks not to be tracked, which Brave does for everybody. Robots that say so, and our own tests and tours. Brave calls itself Chrome or Safari, an iPad mostly calls itself a Mac, and a browser with a name of its own, such as Opera, is `other`. And anybody can send made-up notes, so take the numbers as hints.

**No line has the visitor's address.** Cloudflare adds a few fields to each note: the name and version of the Worker, the method and address of the call, and numbers of the call and its time. Its documentation names the visitor's address only in the automatic line of a call, which is off, but does not say in so many words that no other line has it. So two stored lines were read field by field on 26 December 2026, and neither has it. The traces and the issues, which Cloudflare offers beside the lines, are off too. After a change under `observability` in `web/wrangler.jsonc`, look at one line under **Events** again. If it has the address, switch the counting off.

**The settings and the limits**, as Cloudflare's documentation gave them on 25 December 2026. Under `observability.logs` in `web/wrangler.jsonc`, `enabled` stores the lines that the Worker writes, and `invocation_logs` would add one with the headers of each call, so it is `false`. Lines stay for [seven days](https://developers.cloudflare.com/workers/observability/logs/workers-logs/). The free plan takes [0.5 GB a day](https://developers.cloudflare.com/observability/pricing/) for all Workers together. After that it stores nothing until 00:00 UTC, and costs nothing. It counts [about 5 KB a line](https://developers.cloudflare.com/observability/logs/datasets/), so that is about 100,000 lines. The Worker answers [100,000 calls a day](https://developers.cloudflare.com/workers/platform/limits/#daily-requests), and each note is one of them. Files are [free and without a limit](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). Whoever wants to compare months writes the numbers down.

**Cloudflare also counts by itself** what the domain gets: calls, bytes and visitors, robots among them. That stands under **Analytics** at `longhall.dev`, for [the last 30 days at least](https://developers.cloudflare.com/analytics/account-and-zone-analytics/zone-analytics/).

**When somebody floods the address**, or the day's calls are used up in another way, Cloudflare answers every call of the Worker with its error 1027 until 00:00 UTC. The start page and every file still come, because they need no Worker, and a page that is open does not notice that its notes are lost. *Save*, short links and the prices of today do not work until then. Neither does opening or reloading any other address than the start page, such as `/hall`. That was so before there were notes, because every address that is no file asks the Worker. One [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) is free and stands before the Worker, so what it blocks does not count: under **Security** at `longhall.dev`, for the path `/note`, with 20 calls in 10 seconds from one address.

**To switch the counting off**, write `"enabled": false` for the `logs` in `web/wrangler.jsonc` and deploy. Cloudflare then stores no line. The page still sends its notes, and they are gone with the answer. To silence the page as well, take the line with `Notes` out of `web/src/main.ts`, with its imports and with `e2e/notes.spec.ts`. Either way the part *What is counted* leaves the About page.

## When Dependabot opens pull requests

Once a month Dependabot looks for newer versions of the npm packages, the NuGet packages and GitHub's actions, and opens at most four pull requests ([dependabot.yml](../.github/dependabot.yml)). GitHub runs every test on each of them, and merging one deploys it, like every change. Two things no test sees:

- **The picture.** A new `postprocessing` or Three.js needs [pictures from before and after](#compare-two-versions-of-the-picture).
- **What only the deploy uses:** `azure/login` and `actions/download-artifact`. If a new one fails, the deploy stops there, before anything online changes.

Of the packages only small steps come: the first number of the version stays, and for TypeScript and Three.js the second one too. A larger step mostly has to wait until another package takes it, and in one pull request with the others it would stop them as well. So look for the larger ones by hand a few times a year, with the first line also for `e2e` and `assets/pipeline`:

```powershell
npm outdated --prefix web
dotnet package list --project api/Showroom.slnx --outdated
```

| What waits | When and how it goes up |
|---|---|
| Angular | With `npx ng update @angular/core @angular/cli` in `web/`, which also changes the code where it has to. TypeScript takes the version that Angular names, and `angular-eslint` has the same first number as Angular |
| Three.js | When `postprocessing` takes it, which `npm view postprocessing peerDependencies` tells. `three`, `@types/three` and `postprocessing` then go up in one change, with pictures |
| The packages that begin with `Microsoft.`, and `dotnet-ef` | With .NET itself: the SDK in `global.json` and `net10.0` in `api/Directory.Build.props` |
| All others | One at a time, after a look at what has changed in it |

A fix for a security hole is not held back, however large its step is. GitHub brings such fixes only while **Dependabot security updates** is on in the **Settings** of the repository, under **Advanced Security**.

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

   New migrations show their SQL like this. The first line finds the last one that is online:

   ```powershell
   $online = (git ls-tree --name-only origin/main api/src/Showroom.Api/Data/Migrations/ | Select-String '\d+_(\w+)\.cs$').Matches[-1].Groups[1].Value
   dotnet ef migrations script $online --project api/src/Showroom.Api
   ```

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
dotnet ef migrations script $online --project api/src/Showroom.Api --output $rights/2-the-migration.sql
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

No deploy changes this. `web/wrangler.jsonc` names no routes and no domains, and `wrangler deploy` touches them only when its file names some, and then replaces all of them. The deploy ends by checking both addresses, the Worker's own and `longhall.dev`. Browsers open a `.dev` address only over HTTPS, because the whole ending is on their HSTS preload list. Robots and tools that test a site can still ask over `http`, and since 26 December 2026 Cloudflare leads them on to `https`, with the status 301. The switch is [**Always Use HTTPS**](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/): open `longhall.dev` in the dashboard, then **SSL/TLS** and **Edge Certificates**.

**`www.longhall.dev` leads to `longhall.dev`** since 26 December 2026, because some people type it out of habit. Two entries in the dashboard do that. Nothing else depends on them, and no deploy touches them. To make them again:

1. Under **DNS**, **Records**, choose **Add record**: type `AAAA`, name `www`, content `100::`, proxied. This is [Cloudflare's placeholder](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/) for a name that has no server of its own.
2. Under **Rules**, **Overview**, find the template [**Redirect from WWW to root**](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/) and choose **Create from template**, then **Deploy**. It sends `https://www.*` on to `https://${1}`, with the status 301. The `*` also holds whatever stands behind the `?`, so **Preserve query string** can stay off. When Cloudflare asks whether `www` is proxied, keep **Ignore and deploy rule anyway**: the record from step 1 is. The free plan allows ten such rules.

This must print `301 https://longhall.dev/hall?quality=low`:

```powershell
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}" "https://www.longhall.dev/hall?quality=low"
```

**`longhall.dev` sends no e-mail**, and three text records say so since 26 December 2026. Mail servers that check them refuse e-mail with a forged sender of this domain. They are [the ones that Cloudflare names](https://blog.cloudflare.com/tackling-email-spoofing/) for a domain without e-mail, and stand under **DNS**, **Records**, with the type `TXT`:

| Name | Content | What it says |
|---|---|---|
| `@` | `v=spf1 -all` | No server may send e-mail for this domain |
| `*._domainkey` | `v=DKIM1; p=` | No signature of this domain is valid |
| `_dmarc` | `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s;` | Refuse what fails these checks, also from the names below this domain |

Whoever wants to send e-mail from `longhall.dev` changes them first. This must print the three contents:

```powershell
'longhall.dev', 'x._domainkey.longhall.dev', '_dmarc.longhall.dev' | ForEach-Object { (Resolve-DnsName $_ -Type TXT).Strings }
```

**Cloudflare's own script.** Cloudflare adds a script to every page of a new domain on its way to the visitor: *Web Analytics*, which counts the visits. It has been off since 24 December 2026, because the page loads nothing from other companies: the rules in `web/public/_headers` refuse the script, and each refusal is an error in the browser's console, which costs the page 8 of 100 points for best practices in Lighthouse. To switch it off, or to see that it is off, open **Observability**, **Analytics** and **Web analytics** in the dashboard, then the three dots beside `longhall.dev`, **Manage site**, **Disable** and **Update**. The script leaves the pages within a few minutes. No test on this computer sees it, so after a change at Cloudflare look at the page itself, which must print 0:

```powershell
(curl.exe -s -A "Mozilla/5.0" -H "Accept: text/html" https://longhall.dev/ | Select-String cloudflareinsights | Measure-Object).Count
```

The page counts its visits without that script ([how visits go](#how-visits-go-and-what-fails)). Whoever wants Cloudflare's statistics as well lets `script-src` in `_headers` name `https://static.cloudflareinsights.com` first, and looks in the browser's console for whatever else is refused.
