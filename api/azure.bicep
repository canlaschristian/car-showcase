// The API as it runs at Azure. Every deploy applies this file, so a change made by hand in the portal does not last.
// What exists only once (database server, environment, identities) is listed in docs/runbook.md.

@description('The image to run. Its tag is the commit.')
param image string

@description('A name that no version had before, for example 3e4b6ae-12-1. Without a new version, Azure would not hand a changed secret to the API.')
param version string

@description('The name of the SQL server, without the domain.')
param sqlServer string

@secure()
@description('Proves to the API that a call came through the Cloudflare Worker.')
param workerSecret string

resource containerEnvironment 'Microsoft.App/managedEnvironments@2026-01-01' existing = {
  name: 'longhall'
}

// The database knows this identity. It may read and write rows, but not change tables.
resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' existing = {
  name: 'longhall-api'
}

resource api 'Microsoft.App/containerApps@2026-01-01' = {
  name: 'longhall-api'
  location: resourceGroup().location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    environmentId: containerEnvironment.id
    configuration: {
      // A new version gets the traffic once it is ready. Until then, and if it never is, the old one stays.
      activeRevisionsMode: 'Single'
      ingress: { external: true, targetPort: 8080 }
      secrets: [{ name: 'worker-secret', value: workerSecret }]
    }
    template: {
      revisionSuffix: version
      containers: [
        {
          name: 'api'
          image: image
          resources: { cpu: json('0.25'), memory: '0.5Gi' }
          env: [
            {
              name: 'ConnectionStrings__Showroom'
              value: 'Server=tcp:${sqlServer}${environment().suffixes.sqlServerHostname},1433;Database=longhall;Encrypt=True;Authentication=Active Directory Managed Identity;User Id=${identity.properties.clientId}'
            }
            { name: 'Worker__Secret', secretRef: 'worker-secret' }
          ]
          // This address never touches the database, so that the database can sleep.
          // The API listens after 0.3 seconds. A check without the delay comes too early, and the first visitor waits for the next one.
          probes: [
            { type: 'Startup', httpGet: { path: '/health/live', port: 8080 }, initialDelaySeconds: 1, periodSeconds: 1, failureThreshold: 30 }
            { type: 'Liveness', httpGet: { path: '/health/live', port: 8080 }, periodSeconds: 60 }
          ]
        }
      ]
      // Nobody there: nothing runs, and nothing costs. One instance is also the upper limit.
      scale: { minReplicas: 0, maxReplicas: 1 }
    }
  }
}

output address string = 'https://${api.properties.configuration.ingress.fqdn}'
