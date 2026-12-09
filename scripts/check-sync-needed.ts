#!/usr/bin/env node

import { appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { x } from 'tinyexec'
import { name, publishConfig, version } from '../package.json' with { type: 'json' }

const PACKAGE_NAME = 'antdv-next'
const DATA_DIR = fileURLToPath(new URL('../data', import.meta.url))

async function getLatestStableVersion(): Promise<string> {
  const result = await x('npm', ['view', PACKAGE_NAME, 'version'], { throwOnError: true })
  return result.stdout.trim()
}

function setOutput(key: string, value: string | boolean): void {
  const line = `${key}=${value}`
  console.log(line)

  const githubOutput = process.env.GITHUB_OUTPUT
  if (githubOutput)
    appendFileSync(githubOutput, `${line}\n`, 'utf-8')
}

async function existsRemotely(url: URL, headers?: Record<string, string>): Promise<boolean> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
  await response.body?.cancel()

  if (response.status === 404)
    return false
  if (!response.ok)
    throw new Error(`Release check failed: ${url} returned HTTP ${response.status}`)

  return true
}

async function main() {
  const tag = `v${version}`
  const releaseRef = `refs/tags/${tag}`
  const remoteTag = await x('git', ['ls-remote', '--tags', 'origin', releaseRef], { throwOnError: true })

  if (remoteTag.stdout.trim()) {
    const githubApi = process.env.GITHUB_API_URL ?? 'https://api.github.com'
    const repository = process.env.GITHUB_REPOSITORY ?? 'antdv-next/cli'
    const token = process.env.GH_TOKEN
    const [npmPublished, githubReleased] = await Promise.all([
      existsRemotely(new URL(`/${encodeURIComponent(name)}/${version}`, publishConfig.registry)),
      existsRemotely(new URL(`/repos/${repository}/releases/tags/${tag}`, githubApi), token ? { Authorization: `Bearer ${token}` } : undefined),
    ])

    if (!npmPublished || !githubReleased) {
      setOutput('needs_sync', false)
      setOutput('release_ref', releaseRef)
      setOutput('needs_npm_publish', !npmPublished)
      setOutput('needs_github_release', !githubReleased)
      return
    }
  }

  const latestVersion = await getLatestStableVersion()
  const targetFile = join(DATA_DIR, `v${latestVersion}.json`)
  setOutput('needs_sync', !existsSync(targetFile))
  setOutput('version', latestVersion)
}

await main()
