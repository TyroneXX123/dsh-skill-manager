$ErrorActionPreference = 'Stop'
$baseUrl = 'https://www.skills.sh'
$expectedSource = 'vercel-labs/skills'
$expectedSlug = 'find-skills'

$searchUrl = "$baseUrl/api/search?q=$expectedSlug&limit=10"
$search = Invoke-RestMethod -Uri $searchUrl -TimeoutSec 15
$skill = $search.skills | Where-Object {
    $_.source -eq $expectedSource -and $_.id -eq "$expectedSource/$expectedSlug"
} | Select-Object -First 1

if (-not $skill -or -not $skill.name -or $null -eq $skill.installs) {
    throw 'Skills.sh search did not return the expected skill metadata.'
}

$downloadUrl = "$baseUrl/api/download/$expectedSource/$expectedSlug"
$snapshot = Invoke-RestMethod -Uri $downloadUrl -TimeoutSec 15
$definition = $snapshot.files | Where-Object { $_.path -ceq 'SKILL.md' } | Select-Object -First 1

if (-not $definition.contents -or -not $snapshot.hash) {
    throw 'Skills.sh download did not return SKILL.md and a content hash.'
}

[pscustomobject]@{
    Skill = $skill.id
    Name = $skill.name
    Installs = $skill.installs
    SearchIncludesDescription = $null -ne $skill.PSObject.Properties['description']
    FileCount = @($snapshot.files).Count
    ContentHash = $snapshot.hash
} | ConvertTo-Json
