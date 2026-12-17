# Runbook

What to do when something has to be done by hand. Normal changes need none of it: every push to `main` deploys by itself, in the order given in [section 2.9 of the plan](../PLAN.md#29-hosting-and-delivery).

The commands are for PowerShell, and `az login` comes first. The name of the SQL server is not in this repository, because strangers who know it could keep the free database awake until the month is used up. This line finds it:

```powershell
$server = az sql server list --resource-group longhall --query "[0].name" --output tsv
```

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

### 5. The first deploy

It creates the API from [api/azure.bicep](../api/azure.bicep) and the tables in the database. Afterwards the database at Azure has a tag named `commit`. Later deploys compare with it and leave the database asleep when no migration and no seed file has changed.
